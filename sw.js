/* Deja la app usable sin señal.

   Estrategia, en las dos: PRIMERO LA RED, con el cache como red de seguridad.
   - Los DATOS se piden siempre a la red y se guarda una copia por si no hay conexion.
   - El CODIGO se pide a la red con un limite de 2,5 segundos. Si contesta, esa es la
     buena; si tarda o no hay señal, sale lo guardado al instante.

   Las dos versiones anteriores fallaban de la misma forma en distinto grado: solo-cache
   dejaba una version vieja pegada para siempre, y servir-del-cache-y-refrescar-atras
   hacia que la PRIMERA apertura despues de cada cambio mostrara lo viejo.

   La otra mitad del arreglo esta en app.js (`cuidarLaVersion`): busca la version nueva al
   abrir y al volver a la app, y recarga sola cuando el service worker nuevo toma el
   mando. Entre las dos, abrir y cerrar la app alcanza para actualizarse. */

const CACHE = "como-venimos-v188";

const ARMAZON = [
  "./",
  "./index.html",
  "./app.css",
  "./app.js",
  "./manifest.webmanifest",
  "./gasto.html",
  "./gasto.js",
  "./gasto.webmanifest",
  "./iconos/gasto-192.png",
  "./iconos/gasto-512.png",
  "./iconos/icono-192.png",
  "./iconos/icono-512.png",
  "./tipografia/bricolage.woff2",
  "./lib/formato.js",
  "./lib/salud.js",
  "./lib/motor.js",
  "./lib/pendientes.js",
  "./lib/github.js",
  "./lib/guardado.js",
  "./lib/cartera.js",
  "./lib/nacen-solos.js",
  "./lib/colegas.js",
  "./lib/enlace-remax.js",
  "./lib/inventario.js",
  "./lib/fotos.js",
  "./lib/drive.js",
  "./lib/google-id.js",
  "./lib/inventario-pdf.js",
  "./lib/inventario-word.js",
  "./lib/zip.js",
  "./lib/inventario-guardado.js",
  "./vistas/inventario.js",
  "./lib/catalogos.js",
  "./lib/cruce.js",
  "./lib/planilla.js",
  "./lib/contactos.js",
  "./lib/renta.js",
  "./lib/cambio.js",
  "./lib/recomendaciones.js",
  "./lib/reporte.js",
  "./lib/ficha-imagen.js",
  "./lib/indicadores.js",
  "./lib/preferencias.js",
  "./lib/graficos.js",
  "./lib/tema.js",
  "./imagenes/remax-globo.png",
  "./vistas/salud.js",
  "./vistas/guardar-cambios.js",
  "./vistas/hoy.js",
  "./vistas/negocios.js",
  "./vistas/ficha.js",
  "./vistas/cartera.js",
  "./vistas/propiedad.js",
  "./vistas/renta.js",
  "./vistas/herramientas.js",
  "./lib/homogeneizacion.js",
  "./lib/costos-cierre.js",
  "./lib/personal.js",
  "./lib/contacto-propio.js",
  "./lib/sms-banco.js",
  "./lib/respaldo.js",
  "./vistas/homogeneizacion.js",
  "./vistas/costos-cierre.js",
  "./vistas/personal-resumen.js",
  "./vistas/personal-fijos.js",
  "./vistas/personal-variables.js",
  "./vistas/comisiones.js",
  "./vistas/reajuste.js",
  "./lib/comisiones.js",
  "./lib/reajuste.js",
  "./lib/niveles.js",
  "./lib/cuentas.js",
  "./lib/seguridad.js",
  "./vistas/indicador.js",
  "./vistas/indicadores.js",
  "./vistas/ajustes.js",
  "./firmar.html",
  "./lib/carta-oferta.js",
  "./lib/carta-enlace.js",
  "./lib/carta-guardado.js",
  "./lib/navegador.js",
  "./lib/carta-transito.js",
  "./lib/carta-pdf.js",
  "./lib/membrete.js",
  "./lib/compartir.js",
  "./lib/padrones.js",
  "./vistas/padron.js",
  "./datos/padrones/calles.json",
  "./imagenes/membrete-arriba.jpg",
  "./imagenes/membrete-abajo.jpg",
  "./lib/numero-a-letras.js",
  "./lib/firma.js",
  "./lib/firma-foto.js",
  "./lib/firma-dibujo.js",
  "./lib/pdf.js",
  "./vistas/carta-oferta.js",
  "./vistas/firma-panel.js",
  "./vistas/ventana.js",
  "./vistas/carta-mirada.js",
  "./vistas/carta-acciones.js",
  "./vistas/firmar.js",
];

/* La instalacion NO puede fallar por un archivo.

   `cache.addAll()` es todo o nada: si UNO solo de la lista da 404, la instalacion entera
   revienta, la version nueva nunca se activa y el telefono se queda con la vieja para
   siempre. Justo lo que hay que evitar. Se guarda de a uno, ignorando los que fallen: al
   que falte lo va a buscar a la red cuando haga falta. */
self.addEventListener("install", (evento) => {
  self.skipWaiting();
  evento.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(ARMAZON.map((archivo) => cache.add(archivo).catch(() => {})))
    ).catch(() => {})
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;

  /* SOLO LO NUESTRO. Lo de afuera (GitHub, el Drive, Google, el tipo de cambio) va directo a
     la red. Antes la API de GitHub entraba por la regla de los datos —su direccion tambien
     lleva "/datos/"— y quedaba guardada: sin señal la app podia leer un negocios.json viejo
     con su sha viejo. Y las busquedas en el Drive caian en la carrera de 2,5 segundos: con
     señal lenta salia la respuesta de ayer (auditoria 2026-10-27). Cada uno de esos ya se
     cuida solo cuando no hay red. */
  if (new URL(pedido.url).origin !== self.location.origin) return;

  // Los datos: primero la red, y si no hay, lo ultimo que se guardo.
  if (pedido.url.includes("/datos/")) {
    evento.respondWith(
      fetch(pedido)
        .then((respuesta) => {
          guardarCopia(pedido, respuesta);
          return respuesta;
        })
        .catch(() => leerCopia(pedido))
    );
    return;
  }

  /* El armazon: primero la red, pero sin esperarla eternamente.

     Antes se respondia del cache y se refrescaba por atras. Eso hacia que despues de cada
     cambio la PRIMERA apertura mostrara la version vieja, y solo la segunda la nueva. Con
     el usuario probando en vivo, eso significaba mirar codigo de hace media hora y creer
     que los arreglos no estaban.

     Ahora se pide a la red con un limite de tiempo corto: si contesta, esa es la buena; si
     tarda o no hay señal, sale lo guardado al instante. La app sigue abriendo en el
     subsuelo, pero nunca mas se queda pegada en una version vieja teniendo internet. */
  evento.respondWith(responderArmazon(pedido));
});

const ESPERA_MAXIMA = 2500;

/* El cache puede fallar: en un telefono con poco espacio el navegador lo cierra sin
   avisar. Si eso reventara acá, la app dejaria de cargar. Se ignora y se sigue de largo:
   sin cache anda igual mientras haya señal. */
function guardarCopia(pedido, respuesta) {
  if (!respuesta || !respuesta.ok) return;
  const copia = respuesta.clone();
  caches.open(CACHE).then((c) => c.put(pedido, copia)).catch(() => {});
}

const leerCopia = (pedido) => caches.match(pedido).catch(() => undefined);

async function responderArmazon(pedido) {
  const guardado = await leerCopia(pedido);

  const deLaRed = fetch(pedido).then((respuesta) => {
    guardarCopia(pedido, respuesta);
    return respuesta;
  });

  if (!guardado) return deLaRed;

  // Se corre a la red contra el reloj. El que llegue primero gana.
  const reloj = new Promise((listo) => setTimeout(() => listo(null), ESPERA_MAXIMA));
  try {
    const respuesta = await Promise.race([deLaRed, reloj]);
    return respuesta && respuesta.ok ? respuesta : guardado;
  } catch {
    return guardado;
  }
}
