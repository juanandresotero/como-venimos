"""Lo unico que habla con RE/MAX.

La API es publica: no hay claves ni secretos. Se piden las propiedades del asociado de a
paginas; si algun dia son mas de las que entran, el codigo revienta a proposito en vez de
grabar una cartera incompleta (ver traer_listings).
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request

ASOCIADO = "385bebaf-55e1-4fcb-85e6-10f6619d635e"   # Juan Andres Otero

# De a cuantas se piden. 24 es el maximo que entrega la entrada nueva de RE/MAX (ver
# navegador.py): si se pide mas, igual manda 24. Por eso se pide de a paginas.
PAGINA = 24
# Tope de paginas: 10 x 24 = 240 propiedades. Si algun dia la cartera es mas grande, el
# robot revienta a proposito (ver traer_listings) en vez de grabar una cartera a medias.
MAX_PAGINAS = 10

CABECERAS = {
    "User-Agent": "Mozilla/5.0 (como-venimos-robot)",
    "Accept": "application/json",
}


def _pedir(url: str):
    # Con la variable puesta el pedido pasa por Chrome: RE/MAX bloquea a todo lo demas.
    if os.environ.get("COMO_VENIMOS_NAVEGADOR") == "1":
        from robot import navegador
        return navegador.pedir(url)
    pedido = urllib.request.Request(url, headers=CABECERAS)
    with urllib.request.urlopen(pedido, timeout=60) as respuesta:
        return json.loads(respuesta.read().decode("utf-8"))


def bajar(url: str, intentos: int = 3, espera: int = 5):
    """Pide el JSON con reintentos. Un corte de red no puede tumbar la corrida del dia."""
    ultimo_error = None
    for intento in range(1, intentos + 1):
        try:
            return _pedir(url)
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            ultimo_error = error
            if intento < intentos:
                time.sleep(espera * intento)
    raise RuntimeError(
        f"No se pudo bajar la cartera despues de {intentos} intentos: {ultimo_error}"
    )


def url_de(asociado: str, pagina: int = 0) -> str:
    """La cartera de CUALQUIER agente, no solo la de Juan.

    Es la misma llamada publica, cambiando el id. Sirve para seguir las propiedades que Juan
    refirio a un colega: el no se entera de como viene la cosa si el otro no le cuenta.

    UN SOLO `eq`. Desde el 2026-12-21 RE/MAX entrega los datos por otra entrada, que se
    queda solo con el ULTIMO `eq`: con `eq=associateId:...&eq=entrepreneurship:false`
    perdia el filtro del agente y devolvia las 3.513 propiedades del pais. Los
    emprendimientos se sacan despues, en traer_listings.
    """
    return (
        "https://api-ar.redremax.com/remaxweb-uy/api/listings/findAllWithEntrepreneurships"
        f"?page={pagina}&pageSize={PAGINA}"
        f"&eq=associateId:{asociado}"
    )


POR_SLUG = "https://api-ar.redremax.com/remaxweb-uy/api/listings/findBySlug/"


def traer_por_slug(slug: str, bajar=None):
    """Una propiedad sola, por el slug de su link. Devuelve None si no esta.

    Sirve para seguir una propiedad que Juan le refirio a un colega SIN tener que adivinar
    cual es por la direccion: si el pega el link, es esa y punto.

    OJO: cuando el slug no existe la API contesta 200 con data en null, no 404. Mirar solo el
    codigo de respuesta daria por buena una propiedad que no existe.
    """
    if not slug:
        return None
    crudo = (bajar or bajar_json)(POR_SLUG + slug)
    return (crudo or {}).get("data") or None


def bajar_json(url: str):
    """Como `bajar`, pero un fallo devuelve None en vez de tumbar la corrida. Se usa para
    cosas sueltas —una propiedad de un colega— donde no encontrarla no es un desastre."""
    try:
        return bajar(url)
    except RuntimeError:
        return None


def _de_quien(listing) -> str | None:
    asociado = listing.get("associate")
    return asociado.get("id") if isinstance(asociado, dict) else None


def traer_listings(asociado: str = ASOCIADO) -> list:
    """Todas las propiedades publicadas del agente, de a paginas.

    Dos protecciones, las dos para no grabar una cartera equivocada:
    - si al final hay menos de las que RE/MAX dice que hay, revienta (una cartera a medias
      daria de baja propiedades que siguen vivas);
    - si aparece una propiedad de OTRO agente, revienta: quiere decir que RE/MAX ignoro el
      filtro y esta mandando las de todo el pais (paso el 2026-12-21).
    """
    listings: list = []
    total = None
    for pagina in range(MAX_PAGINAS):
        datos = (bajar(url_de(asociado, pagina)) or {}).get("data") or {}
        tanda = datos.get("data") or []
        total = datos.get("totalItems")
        listings.extend(tanda)
        if not tanda or total is None or len(listings) >= total:
            break
    if total is not None and len(listings) < total:
        raise RuntimeError(
            f"La API dice que hay {total} propiedades pero devolvio {len(listings)}. "
            f"Hay que subir MAX_PAGINAS en robot/api.py."
        )
    ajenas = [l for l in listings if _de_quien(l) not in (None, asociado)]
    if ajenas:
        raise RuntimeError(
            f"RE/MAX mando {len(ajenas)} propiedades de otros agentes: ignoro el filtro. "
            "No se toco nada."
        )
    return [l for l in listings if not l.get("entrepreneurship")]
