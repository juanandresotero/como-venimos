import unittest
from unittest import mock

from robot import api


def respuesta(listings, total=None):
    return {"data": {"data": listings, "totalItems": total if total is not None else len(listings)}}


def respuesta_http(cuerpo: bytes):
    """Imita lo que devuelve urlopen: un context manager con .read()."""
    contexto = mock.MagicMock()
    contexto.__enter__.return_value.read.return_value = cuerpo
    contexto.__exit__.return_value = False
    return contexto


class TestTraerListings(unittest.TestCase):
    def test_devuelve_la_lista_de_propiedades(self):
        with mock.patch.object(api, "bajar", return_value=respuesta([{"id": 1}, {"id": 2}])):
            self.assertEqual(api.traer_listings(), [{"id": 1}, {"id": 2}])

    def test_cartera_vacia_no_revienta(self):
        with mock.patch.object(api, "bajar", return_value=respuesta([])):
            self.assertEqual(api.traer_listings(), [])

    def test_respuesta_rara_devuelve_lista_vacia(self):
        with mock.patch.object(api, "bajar", return_value={}):
            self.assertEqual(api.traer_listings(), [])

    def test_falla_si_la_api_dice_que_hay_mas_de_las_que_mando(self):
        # Proteccion contra paginado silencioso: preferimos que reviente antes que grabar
        # una cartera incompleta y dar de baja propiedades que en realidad estan vivas.
        with mock.patch.object(api, "bajar", return_value=respuesta([{"id": 1}], total=250)):
            with self.assertRaises(RuntimeError) as caso:
                api.traer_listings()
        self.assertIn("250", str(caso.exception))

    def test_junta_todas_las_paginas(self):
        # La entrada nueva de RE/MAX manda de a 24 como mucho.
        primera = [{"id": i} for i in range(24)]
        segunda = [{"id": i} for i in range(24, 30)]
        tandas = [respuesta(primera, total=30), respuesta(segunda, total=30)]
        with mock.patch.object(api, "bajar", side_effect=tandas) as pedido:
            self.assertEqual(len(api.traer_listings()), 30)
        self.assertIn("page=1", pedido.call_args_list[1].args[0])

    def test_pide_con_un_solo_filtro(self):
        # Con dos `eq` la entrada nueva se queda con el ultimo y pierde el del agente.
        url = api.url_de(api.ASOCIADO)
        self.assertEqual(url.count("eq="), 1)
        self.assertIn(f"eq=associateId:{api.ASOCIADO}", url)

    def test_si_llegan_propiedades_de_otro_agente_revienta(self):
        # Paso el 2026-12-21: RE/MAX ignoro el filtro y mando las 3.513 del pais. Grabar eso
        # como la cartera de Juan seria un desastre.
        ajena = {"id": 9, "associate": {"id": "otro-agente"}}
        mia = {"id": 1, "associate": {"id": api.ASOCIADO}}
        with mock.patch.object(api, "bajar", return_value=respuesta([mia, ajena])):
            with self.assertRaises(RuntimeError) as caso:
                api.traer_listings()
        self.assertIn("otros agentes", str(caso.exception))

    def test_los_emprendimientos_quedan_afuera(self):
        lista = [{"id": 1, "entrepreneurship": False}, {"id": 2, "entrepreneurship": True}]
        with mock.patch.object(api, "bajar", return_value=respuesta(lista)):
            self.assertEqual(api.traer_listings(), [lista[0]])


class TestBajar(unittest.TestCase):
    def test_reintenta_y_termina_bien(self):
        intentos = []

        def falla_la_primera(pedido, timeout=None):
            intentos.append(1)
            if len(intentos) == 1:
                raise TimeoutError("se colgo")
            return respuesta_http(b'{"ok": true}')

        with mock.patch("urllib.request.urlopen", side_effect=falla_la_primera), \
             mock.patch("time.sleep"):
            self.assertEqual(api.bajar("https://x", intentos=3, espera=0), {"ok": True})
        self.assertEqual(len(intentos), 2)

    def test_json_roto_tambien_reintenta(self):
        # Un JSON cortado a la mitad tiene que reintentarse igual que un corte de red.
        respuestas = [respuesta_http(b'{"ok": tru'), respuesta_http(b'{"ok": true}')]
        with mock.patch("urllib.request.urlopen", side_effect=respuestas), \
             mock.patch("time.sleep"):
            self.assertEqual(api.bajar("https://x", intentos=3, espera=0), {"ok": True})

    def test_si_falla_siempre_avisa_con_un_error_claro(self):
        with mock.patch("urllib.request.urlopen", side_effect=TimeoutError("se colgo")), \
             mock.patch("time.sleep"):
            with self.assertRaises(RuntimeError) as caso:
                api.bajar("https://x", intentos=2, espera=0)
        self.assertIn("2 intentos", str(caso.exception))


class TestPorLaWeb(unittest.TestCase):
    def test_la_api_vieja_se_pide_por_el_sitio_de_remax(self):
        from robot import navegador
        self.assertEqual(
            navegador.por_la_web(api.url_de("x")),
            "https://www.remax.com.uy/api/listings/findAllWithEntrepreneurships"
            "?page=0&pageSize=24&eq=associateId:x")

    def test_otra_direccion_queda_igual(self):
        from robot import navegador
        self.assertEqual(navegador.por_la_web("https://x/y"), "https://x/y")


class TestConNavegador(unittest.TestCase):
    """Desde 2026-11-14 RE/MAX le da 403 a todo lo que no es un navegador. Con la variable
    COMO_VENIMOS_NAVEGADOR=1 el pedido pasa por Chrome y no por urllib."""

    def test_con_la_variable_pide_por_el_navegador_y_no_por_urllib(self):
        with mock.patch.dict("os.environ", {"COMO_VENIMOS_NAVEGADOR": "1"}), \
             mock.patch("robot.navegador.pedir", return_value={"ok": True}) as por_chrome, \
             mock.patch("urllib.request.urlopen") as por_urllib:
            self.assertEqual(api.bajar("https://x", intentos=1), {"ok": True})
        por_chrome.assert_called_once_with("https://x")
        por_urllib.assert_not_called()

    def test_sin_la_variable_sigue_usando_urllib(self):
        with mock.patch.dict("os.environ", {}, clear=False) as entorno:
            entorno.pop("COMO_VENIMOS_NAVEGADOR", None)
            with mock.patch("urllib.request.urlopen", return_value=respuesta_http(b'{"ok": 1}')):
                self.assertEqual(api.bajar("https://x", intentos=1), {"ok": 1})

    def test_un_error_del_navegador_se_reintenta_como_cualquier_otro(self):
        with mock.patch.dict("os.environ", {"COMO_VENIMOS_NAVEGADOR": "1"}), \
             mock.patch("robot.navegador.pedir", side_effect=[ValueError("HTTP 403"), {"ok": True}]), \
             mock.patch("time.sleep"):
            self.assertEqual(api.bajar("https://x", intentos=2, espera=0), {"ok": True})


if __name__ == "__main__":
    unittest.main()
