/* SUBIR LAS FOTOS DE UN INVENTARIO AL DRIVE.

   Juan sube los inventarios a mano: crea una carpeta con la direccion adentro de INVENTARIOS,
   adentro una subcarpeta por ambiente con sus fotos, y al final el PDF terminado. Esto hace
   exactamente eso, con una diferencia: las carpetas quedan todas con el mismo nombre. Hoy
   tiene "Humaita 2750", "Humaita 2750 - 2025" y "Leyenda patria 2914 /1001 - Fecha 1/6/2025",
   que son tres formas distintas de escribir lo mismo.

   POR QUE ESTE CAMINO. La app es una pagina estatica en GitHub Pages: no hay servidor donde
   guardar una llave. Asi que se usa el flujo del NAVEGADOR (Google Identity Services), que da
   un permiso que dura una hora y no necesita guardar ningun secreto en ningun lado.

   ESO ES A PROPOSITO Y ES LO IMPORTANTE: una llave permanente adentro de este repositorio
   —que es publico— seria el Drive de Juan a la vista de cualquiera. El permiso de una hora se
   pide cuando hace falta y se va solo.

   EL PERMISO QUE SE PIDE ES EL MAS CHICO QUE EXISTE: `drive.file` deja ver y tocar SOLO los
   archivos que esta app crea. No puede leer el resto de su Drive, ni los contratos, ni las
   carpetas de otros clientes. */

/* El permiso. `drive.file` es el unico que Google considera NO sensible: no pide verificacion
   ni pantalla de "esta app no esta verificada". */
export const PERMISO = "https://www.googleapis.com/auth/drive.file";

const CARPETA = "application/vnd.google-apps.folder";
const API = "https://www.googleapis.com/drive/v3";
const SUBIDA = "https://www.googleapis.com/upload/drive/v3/files";

/* QUE HACER CUANDO GOOGLE DICE QUE NO.

   Los errores de Google vienen en ingles y con nombre de codigo: "idpiframe_initialization_
   failed", "403", "access_denied". A alguien que no programa eso no le dice nada, y lo unico
   que puede hacer es volver a tocar el boton.

   Cada uno de estos tiene UNA causa concreta y UNA cosa que hacer. */
const QUE_PASO = [
  {
    cuando: /origin|redirect_uri_mismatch|idpiframe/i,
    decir: "Google no reconoce este sitio. Falta agregar "
      + "https://juanandresotero.github.io en «Orígenes autorizados de JavaScript», "
      + "en el mismo lugar donde sacaste el ID de cliente.",
  },
  {
    cuando: /access_denied|consent|popup_closed/i,
    decir: "No diste el permiso. Tocá de nuevo y elegí «Permitir».",
  },
  {
    cuando: /admin|policy|blocked|disallowed/i,
    decir: "El administrador de RE/MAX está bloqueando las apps de terceros. Hay que pedirle "
      + "que habilite esta, o usar una cuenta de Gmail personal.",
  },
  {
    cuando: /invalid_client|unauthorized_client|401/i,
    decir: "Ese ID de cliente no sirve. Fijate que sea el que termina en "
      + ".apps.googleusercontent.com y no el secreto.",
  },
  {
    cuando: /403/,
    decir: "Google no deja escribir en el Drive. Suele faltar habilitar la «Google Drive API» "
      + "en el proyecto.",
  },
  {
    cuando: /Failed to fetch|NetworkError|network/i,
    decir: "Se cortó internet en el medio. Tocá de nuevo: sigue de donde quedó.",
  },
  {
    cuando: /storage|quota/i,
    decir: "No hay lugar en tu Drive.",
  },
];

/* Traduce el error de Google a algo que se pueda hacer. */
export function comoSeExplica(error) {
  const texto = String((error && error.message) || error || "");
  const conocido = QUE_PASO.find((x) => x.cuando.test(texto));
  return conocido ? conocido.decir : `Google contestó: ${texto.slice(0, 140)}`;
}

/* ---------- El permiso ---------- */

let permiso = null;   // { token, vence }

export const hayPermiso = () => Boolean(permiso && permiso.vence > Date.now());
export const olvidarPermiso = () => { permiso = null; };

/* Pide el permiso a Google. Abre la ventanita de "elegí tu cuenta" la primera vez.

   `clienteId` sale de Ajustes, no del codigo: es el numero del proyecto de Google de Juan y no
   tiene por que vivir en un repositorio publico, aunque no sea un secreto. */
export function pedirPermiso(clienteId, { forzar = false } = {}) {
  return new Promise((listo, falla) => {
    if (!clienteId) { falla(new Error("falta el ID de cliente de Google")); return; }
    if (!forzar && hayPermiso()) { listo(permiso.token); return; }
    const google = globalThis.google;
    if (!google || !google.accounts || !google.accounts.oauth2) {
      falla(new Error("no cargó la librería de Google"));
      return;
    }
    google.accounts.oauth2.initTokenClient({
      client_id: clienteId,
      scope: PERMISO,
      callback: (respuesta) => {
        if (!respuesta || !respuesta.access_token) {
          falla(new Error(respuesta && respuesta.error ? respuesta.error : "no dio el permiso"));
          return;
        }
        /* Google da el permiso por una hora. Se guarda con un minuto de descuento para que no
           venza justo en el medio de una subida de cien fotos. */
        permiso = {
          token: respuesta.access_token,
          vence: Date.now() + (Number(respuesta.expires_in || 3600) - 60) * 1000,
        };
        listo(permiso.token);
      },
    }).requestAccessToken({ prompt: hayPermiso() ? "" : "consent" });
  });
}

/* La libreria de Google se baja cuando hace falta, no al abrir la app: son 80 KB que no le
   sirven de nada a alguien que nunca va a tocar el Drive. */
export function cargarGoogle() {
  if (globalThis.google && globalThis.google.accounts) return Promise.resolve(true);
  return new Promise((listo, falla) => {
    const guion = document.createElement("script");
    guion.src = "https://accounts.google.com/gsi/client";
    guion.async = true;
    guion.onload = () => listo(true);
    guion.onerror = () => falla(new Error("no se pudo bajar la librería de Google"));
    document.head.append(guion);
  });
}

/* ---------- Hablar con el Drive ---------- */

async function pedir(token, url, opciones = {}) {
  const respuesta = await fetch(url, {
    ...opciones,
    headers: { Authorization: `Bearer ${token}`, ...(opciones.headers || {}) },
  });
  if (!respuesta.ok) {
    const texto = await respuesta.text().catch(() => "");
    throw new Error(`Drive contestó ${respuesta.status}${texto ? `: ${texto.slice(0, 120)}` : ""}`);
  }
  return respuesta.json();
}

const escapado = (nombre) => String(nombre).replace(/'/g, "\\'");

/* Busca una carpeta por nombre adentro de otra. Devuelve el id o null.

   OJO CON `trashed=false`: sin eso, una carpeta que se mando a la papelera sigue apareciendo y
   las fotos van a parar a la basura sin que nadie se entere. */
export async function buscarCarpeta(token, nombre, dentroDe) {
  const consulta = [
    `name='${escapado(nombre)}'`,
    `mimeType='${CARPETA}'`,
    "trashed=false",
    dentroDe ? `'${escapado(dentroDe)}' in parents` : null,
  ].filter(Boolean).join(" and ");
  const url = `${API}/files?q=${encodeURIComponent(consulta)}&fields=files(id,name)&pageSize=1`;
  const datos = await pedir(token, url);
  return (datos.files || [])[0] ? datos.files[0].id : null;
}

export async function crearCarpeta(token, nombre, dentroDe) {
  const cuerpo = { name: nombre, mimeType: CARPETA };
  if (dentroDe) cuerpo.parents = [dentroDe];
  const datos = await pedir(token, `${API}/files?fields=id`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return datos.id;
}

/* La carpeta, exista o no. Es lo que deja correr esto dos veces sin duplicar nada.

   DEVUELVE TAMBIEN SI LA TUVO QUE CREAR, y eso importa mucho mas de lo que parece: si la
   carpeta no estaba, adentro no hay NADA, por mas que la app tenga anotado que ya subio esas
   fotos. Sin esto, borrar la carpeta del Drive y volver a subir dejaba una carpeta vacia y la
   app diciendo "ya estaba todo subido". Lo encontro Juan preguntando si podia borrarla. */
export async function laCarpeta(token, nombre, dentroDe) {
  const habia = await buscarCarpeta(token, nombre, dentroDe);
  if (habia) return { id: habia, recienCreada: false };
  return { id: await crearCarpeta(token, nombre, dentroDe), recienCreada: true };
}

/* Sube un archivo. `bytes` es lo que ya tenemos achicado, sin volver a tocarlo. */
export async function subirArchivo(token, { nombre, bytes, tipo = "image/jpeg", dentroDe }) {
  const limite = "-----comovenimos-----";
  const cabecera = JSON.stringify({ name: nombre, parents: dentroDe ? [dentroDe] : undefined });
  const partes = new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${cabecera}\r\n`,
    `--${limite}\r\nContent-Type: ${tipo}\r\n\r\n`,
    bytes,
    `\r\n--${limite}--\r\n`,
  ]);
  const datos = await pedir(token, `${SUBIDA}?uploadType=multipart&fields=id,webViewLink`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${limite}` },
    body: partes,
  });
  return datos;
}

/* BUSCA UN ARCHIVO POR NOMBRE adentro de una carpeta, y es lo que deja REEMPLAZAR el PDF en
   vez de dejar dos. El Drive acepta dos archivos con el mismo nombre en la misma carpeta: si
   se subiera de nuevo, el inquilino se encontraria con dos inventarios y sin saber cual vale.

   `mimeType!=` carpeta para no confundirse con una subcarpeta que se llame igual. */
export async function buscarArchivo(token, nombre, dentroDe) {
  const consulta = [
    `name='${escapado(nombre)}'`,
    `mimeType!='${CARPETA}'`,
    "trashed=false",
    dentroDe ? `'${escapado(dentroDe)}' in parents` : null,
  ].filter(Boolean).join(" and ");
  const url = `${API}/files?q=${encodeURIComponent(consulta)}&fields=files(id,name)&pageSize=1`;
  const datos = await pedir(token, url);
  return (datos.files || [])[0] ? datos.files[0].id : null;
}

/* LOS NOMBRES DE LO QUE YA HAY ADENTRO DE UNA CARPETA. Es lo que dice qué fotos ya están
   subidas: el Drive, no lo que la app tiene anotado (ver `subirInventario`). */
export async function nombresEn(token, carpeta) {
  const consulta = `'${escapado(carpeta)}' in parents and mimeType!='${CARPETA}' and trashed=false`;
  const url = `${API}/files?q=${encodeURIComponent(consulta)}&fields=files(name)&pageSize=1000`;
  const datos = await pedir(token, url);
  return new Set((datos.files || []).map((f) => f.name));
}

/* Le cambia el CONTENIDO a un archivo que ya existe. El id y el link no se mueven: quien ya
   tenga el link del PDF viejo abre el nuevo, que es justamente la gracia. */
export async function reemplazarArchivo(token, id, { bytes, tipo = "application/pdf" }) {
  return pedir(token, `${SUBIDA}/${id}?uploadType=media&fields=id`, {
    method: "PATCH",
    headers: { "Content-Type": tipo },
    body: bytes,
  });
}

/* Ponerlo: si no esta se sube, y si ya esta se le cambia el contenido. */
export async function ponerArchivo(token, { nombre, bytes, tipo, dentroDe }) {
  const estaba = await buscarArchivo(token, nombre, dentroDe);
  if (!estaba) {
    const nuevo = await subirArchivo(token, { nombre, bytes, tipo, dentroDe });
    return { id: nuevo.id, reemplazado: false };
  }
  await reemplazarArchivo(token, estaba, { bytes, tipo });
  return { id: estaba, reemplazado: true };
}

/* Deja la carpeta abierta para cualquiera que tenga el link. Es lo que Juan ya hace a mano:
   el link va adentro del inventario, y el inquilino tiene que poder abrirlo sin pedir permiso.

   NO ES UN DESCUIDO, ES EL PUNTO 6 DE SUS CLAUSULAS: "tendrá acceso todas las personas que
   pueda encontrar este enlace". */
export async function abrirALosQueTenganElLink(token, carpeta) {
  await pedir(token, `${API}/files/${carpeta}/permissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
  });
  return `https://drive.google.com/drive/folders/${carpeta}`;
}

/* ---------- Cómo se llaman las carpetas ---------- */

/* LA DIRECCION PRIMERO Y LA FECHA CORTA ATRAS: "Gregorio Camino 828 (28.8.2026)".

   Empezo con la fecha adelante, Juan la saco —"google drive ya guarda ese dato"— y despues se
   dio cuenta solo del problema: sin fecha, el mismo apartamento alquilado dos veces cae en la
   misma carpeta y las fotos se mezclan. Asi que vuelve, pero atras y corta.

   La direccion adelante es lo que se busca con el ojo en una lista de cincuenta carpetas; la
   fecha atras es lo que las separa cuando se repite la direccion.

   Lo que si queda igual siempre es la FORMA: hoy en su Drive conviven "Humaita 2750",
   "Humaita 2750 - 2025" y "Leyenda patria 2914 /1001 - Fecha 1/6/2025", tres maneras de
   escribir lo mismo. */

/* "2026-08-28" -> "28.8.2026". Sin ceros adelante: es como se escribe una fecha a mano. */
export function fechaCorta(iso) {
  const partes = String(iso || "").trim().split("-");
  if (partes.length !== 3) return "";
  const [anio, mes, dia] = partes.map((x) => Number(x));
  if (!anio || !mes || !dia) return "";
  return `${dia}.${mes}.${anio}`;
}

export function comoSeLlamaLaCarpeta(inventario) {
  const inv = inventario || {};
  const donde = [inv.direccion, inv.unidad ? `apto ${inv.unidad}` : ""]
    .filter(Boolean).join(" ").trim() || "Sin dirección";
  const cuando = fechaCorta(inv.fecha);
  const nombre = cuando ? `${donde} (${cuando})` : donde;
  /* La barra y los dos puntos rompen los nombres de carpeta en Windows cuando se bajan. */
  return nombre.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim();
}

/* ---------- Subir un inventario entero ---------- */

/* Arma en el Drive lo mismo que Juan arma a mano:

     INVENTARIOS / <fecha · dirección> / <Ambiente> / <las fotos>
                                       / <el inventario en PDF>

   `avisar(hechas, total, que)` se llama en cada paso: subir cien fotos tarda, y una pantalla
   quieta parece colgada.

   LO QUE YA ESTABA SUBIDO NO SE VUELVE A SUBIR. Si se corta el internet a la mitad, se toca
   de nuevo y sigue de donde quedo — no empieza de cero ni deja cien fotos repetidas. */
/* QUE SE SUBE: todo, solo las fotos, o solo el PDF.

   Lo pidio Juan para el boton de actualizar: "se pueden actualizar las fotos o el pdf. cuando
   tocamos el boton que pregunte si es todo, las fotos o el pdf". Un inventario de trescientas
   fotos no se puede resubir entero porque cambio una linea del documento. */
export async function subirInventario(token, inventario, fotos, {
  raiz = "INVENTARIOS", pdf = null, avisar = () => {}, anotar = () => {},
  que = "todo",
} = {}) {
  const carpetaRaiz = await laCarpeta(token, raiz, null);
  const suya = await laCarpeta(token, comoSeLlamaLaCarpeta(inventario), carpetaRaiz.id);
  const carpeta = suya.id;

  /* SI LA CARPETA HUBO QUE CREARLA, ADENTRO NO HAY NADA: se sube todo. */
  const desdeCero = suya.recienCreada;
  const vanLasFotos = que !== "pdf";
  const vaElPdf = Boolean(pdf) && que !== "fotos";
  let hechas = 0;
  let pdfReemplazado = false;

  const porAmbiente = new Map();
  for (const foto of vanLasFotos ? fotos || [] : []) {
    if (!foto || !foto.drive) continue;
    if (!porAmbiente.has(foto.ambiente)) porAmbiente.set(foto.ambiente, []);
    porAmbiente.get(foto.ambiente).push(foto);
  }

  /* QUÉ FALTA SUBIR LO DICE EL DRIVE, NO LO QUE LA APP TIENE ANOTADO. Antes se confiaba en una
     marca de "ya subida" guardada en el teléfono, y esa marca no sabe A QUÉ Drive subió: al
     pasar del Drive de Gmail al de RE/MAX las fotos figuraban subidas y no subían (Juan,
     2026-12-23). Ahora se mira qué hay en cada carpeta de ambiente y se sube lo que no está.
     Sigue sirviendo para lo de siempre: si se corta el internet, sigue de donde quedó. */
  const nombreDe = (ambiente, foto) =>
    `${ambiente || "Ambiente"} - ${String(foto.orden).padStart(2, "0")}.jpg`;
  const porSubir = [];
  for (const [ambiente, suyas] of porAmbiente) {
    const subcarpeta = (await laCarpeta(token, ambiente || "Ambiente", carpeta)).id;
    const yaEstan = desdeCero ? new Set() : await nombresEn(token, subcarpeta);
    const faltan = suyas.filter((f) => !yaEstan.has(nombreDe(ambiente, f)));
    if (faltan.length) porSubir.push([ambiente, subcarpeta, faltan]);
  }
  const total = porSubir.reduce((t, [, , f]) => t + f.length, 0) + (vaElPdf ? 1 : 0);

  for (const [ambiente, subcarpeta, suyas] of porSubir) {
    for (const foto of suyas) {
      const nombre = nombreDe(ambiente, foto);
      const subido = await subirArchivo(token, {
        nombre, bytes: foto.drive.bytes, dentroDe: subcarpeta,
      });
      await anotar(foto, subido.id);
      hechas += 1;
      avisar(hechas, total, ambiente);
    }
  }

  if (vaElPdf) {
    /* SE REEMPLAZA, no se suma otro. Si toca "actualizar" es porque cambio el documento, y el
       link que ya mando tiene que abrir el nuevo. */
    const puesto = await ponerArchivo(token, {
      nombre: pdf.nombre, bytes: pdf.bytes, tipo: "application/pdf", dentroDe: carpeta,
    });
    pdfReemplazado = puesto.reemplazado;
    hechas += 1;
    avisar(hechas, total, puesto.reemplazado ? "el PDF, reemplazado" : "el PDF");
  }

  /* ABRIR LA CARPETA VA AL FINAL Y NO PUEDE TUMBAR LA SUBIDA. Un Workspace puede tener
     prohibido compartir con "cualquiera que tenga el link", y si eso reventara aca se
     perderia el aviso de que las cien fotos YA SUBIERON. La carpeta esta; lo unico que
     faltaria es abrirla a mano desde el Drive. */
  let link = `https://drive.google.com/drive/folders/${carpeta}`;
  let abierta = true;
  try {
    link = await abrirALosQueTenganElLink(token, carpeta);
  } catch {
    abierta = false;
  }
  return { carpeta, link, subidas: hechas, abierta, desdeCero, pdfReemplazado };
}
