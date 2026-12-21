import { test } from "node:test";
import assert from "node:assert/strict";
import { derivar, GRUPOS, accionesDe, bandeja, cuantosPendientes }
  from "../lib/pendientes.js";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

function negocio(avisos, x = {}) {
  return {
    id: "excel-1", direccion: "Calle 100", barrio: "Cerrito",
    fecha_fin: "2026-04-20", tipo_negocio: "venta",
    avisos: avisos.map((tipo) => ({ tipo, detalle: `detalle de ${tipo}` })),
    ...x,
  };
}

test("agrupa los avisos por tipo", () => {
  const grupos = derivar([negocio(["falta_fecha_inicio"]), negocio(["falta_fecha_inicio"])], [], "2026-08-17");
  const grupo = grupos.find((g) => g.clave === "falta_fecha_inicio");
  assert.equal(grupo.items.length, 2);
});

test("cada grupo tiene un nombre en castellano", () => {
  const grupos = derivar([negocio(["firma_inventada"])], [], "2026-08-17");
  assert.equal(grupos[0].nombre, GRUPOS.firma_inventada.nombre);
  assert.ok(grupos[0].nombre.length > 5);
});

test("lo urgente va primero", () => {
  const lista = [negocio(["falta_barrio"]), negocio(["firma_inventada"])];
  const grupos = derivar(lista, [], "2026-08-17");
  assert.equal(grupos[0].clave, "firma_inventada");
});

test("los grupos urgentes quedan marcados", () => {
  const grupos = derivar([negocio(["firma_inventada"]), negocio(["falta_barrio"])], [], "2026-08-17");
  assert.equal(grupos.find((g) => g.clave === "firma_inventada").urgente, true);
  assert.equal(grupos.find((g) => g.clave === "falta_barrio").urgente, false);
});

test("cada item sabe a que negocio pertenece y como mostrarlo", () => {
  const grupos = derivar([negocio(["falta_barrio"], { id: "excel-84", direccion: "Grecia 3491" })], [], "2026-08-17");
  const item = grupos[0].items[0];
  assert.equal(item.negocio_id, "excel-84");
  assert.ok(item.titulo.includes("Grecia 3491"));
  assert.ok(item.detalle.length > 0);
});

test("un negocio sin direccion se muestra igual", () => {
  const grupos = derivar([negocio(["falta_direccion"], { direccion: null })], [], "2026-08-17");
  assert.ok(grupos[0].items[0].titulo.length > 0);
});

test("los eventos de la cartera sin atender tambien entran", () => {
  const eventos = [
    { id: "e1", tipo: "baja", titulo: "Casa linda", direccion: "Calle 1", fecha: "2026-08-17",
      atendido: false, detalle: { desenlace_propuesto: "vendida" } },
  ];
  const grupos = derivar([], eventos, "2026-08-17");
  assert.equal(grupos.find((g) => g.clave === "baja").items.length, 1);
});

test("los eventos ya atendidos no aparecen", () => {
  const eventos = [{ id: "e1", tipo: "baja", titulo: "X", fecha: "2026-08-17", atendido: true, detalle: {} }];
  assert.equal(derivar([], eventos, "2026-08-17").length, 0);
});

test("una baja de propiedad reservada es urgente: puede ser una venta", () => {
  const eventos = [
    { id: "e1", tipo: "baja", titulo: "X", fecha: "2026-08-17", atendido: false,
      detalle: { desenlace_propuesto: "vendida" } },
  ];
  assert.equal(derivar([], eventos, "2026-08-17")[0].urgente, true);
});

test("una baja es urgente: hay que decidir que paso", () => {
  const eventos = [
    { id: "e1", tipo: "baja", titulo: "X", fecha: "2026-08-17", atendido: false,
      detalle: { antes: 100, ahora: 90, moneda: "USD" } },
  ];
  assert.equal(derivar([], eventos, "2026-08-17")[0].urgente, true);
});

test("sin nada pendiente devuelve lista vacia", () => {
  assert.deepEqual(derivar([negocio([])], [], "2026-08-17"), []);
});

test("una ficha dada por completa no aporta pendientes", () => {
  const lista = [negocio(["falta_fecha_inicio"], { ficha_completa: true })];
  assert.deepEqual(derivar(lista, [], "2026-08-17"), []);
});

test("cuenta el total de pendientes", () => {
  const grupos = derivar([negocio(["falta_barrio", "falta_direccion"])], [], "2026-08-17");
  const total = grupos.reduce((t, g) => t + g.items.length, 0);
  assert.equal(total, 2);
});

/* Se creo un duplicado sobre Flammarion sin que nadie se diera cuenta: el boton de la
   ficha de propiedad decia "cargar un negocio de aca" y creaba uno nuevo siempre. */
test("avisa cuando quedan dos negocios abiertos sobre la misma propiedad", () => {
  const grupos = derivar([
    { id: "a", entity_id_cartera: "flam", estado: "en_curso", direccion: "Flammarión 5000", avisos: [] },
    { id: "b", entity_id_cartera: "flam", estado: "en_curso", direccion: "Flammarión 5000", avisos: [] },
  ], [], "2026-08-17");
  const duplicados = grupos.find((g) => g.clave === "negocio_duplicado");
  assert.ok(duplicados, "tiene que avisar");
  assert.equal(duplicados.items.length, 2, "los dos aparecen, para poder elegir cual borrar");
  assert.ok(duplicados.urgente);
});

/* Un alquiler que rota genera muchos negocios sobre la misma propiedad, pero se van
   cerrando. Dos CERRADOS no son un duplicado. */
test("varios negocios ya cerrados sobre la misma propiedad no son un duplicado", () => {
  const grupos = derivar([
    { id: "a", entity_id_cartera: "flam", estado: "cerrado", ficha_completa: true, avisos: [] },
    { id: "b", entity_id_cartera: "flam", estado: "cerrado", ficha_completa: true, avisos: [] },
    { id: "c", entity_id_cartera: "flam", estado: "en_curso", avisos: [] },
  ], [], "2026-08-17");
  assert.equal(grupos.find((g) => g.clave === "negocio_duplicado"), undefined);
});

test("dos negocios abiertos SIN propiedad no se toman por duplicados", () => {
  const grupos = derivar([
    { id: "a", entity_id_cartera: null, estado: "en_curso", avisos: [] },
    { id: "b", entity_id_cartera: null, estado: "en_curso", avisos: [] },
  ], [], "2026-08-17");
  assert.equal(grupos.find((g) => g.clave === "negocio_duplicado"), undefined);
});

/* ---------- El precio al que se esta negociando ---------- */

const enNegociacion = (x = {}) => ({
  entity_id: "p1", direccion: "Gutenberg 6100", activa: true,
  estado: "en_negociacion", precio: 240000, fecha_negociacion: "2026-07-01", ...x,
});

/* El robot ve el precio PUBLICADO, y una oferta aceptada casi nunca es por ese numero.
   Mientras no se cargue, lo que esta mas cerca de entrar se proyecta sobre un precio que
   ya no existe. */
test("una propiedad en negociacion sin precio cargado pide el precio", () => {
  const grupos = derivar([], [], "2026-08-18", { p1: enNegociacion() });
  const grupo = grupos.find((g) => g.clave === "falta_precio_negociacion");
  assert.ok(grupo, "tendria que pedirlo");
  assert.equal(grupo.items[0].entity_id, "p1");
  assert.match(grupo.items[0].detalle, /240\.000/);
  assert.ok(grupo.urgente, "es plata que esta por entrar, no tramite");
});

test("cargado el precio, deja de pedirlo", () => {
  const grupos = derivar([], [], "2026-08-18",
    { p1: enNegociacion({ precio_negociacion: 225000 }) });
  assert.ok(!grupos.some((g) => g.clave === "falta_precio_negociacion"));
});

/* Este test pedia lo contrario hasta el 2026-08-19: exigia que una RESERVADA no lo
   pidiera. Estaba mal y tapaba el agujero — ver "una reservada sin precio de cierre"
   mas abajo. Se cambio a proposito. */
test("no se pide ni antes de negociar ni cuando ya se fue de la cartera", () => {
  const cartera = {
    a: enNegociacion({ entity_id: "a", estado: "publicada" }),
    c: enNegociacion({ entity_id: "c", activa: false }),
  };
  const grupos = derivar([], [], "2026-08-18", cartera);
  assert.ok(!grupos.some((g) => g.clave === "falta_precio_negociacion"));
});

test("sin cartera no explota", () => {
  assert.doesNotThrow(() => derivar([], [], "2026-08-18"));
  assert.doesNotThrow(() => derivar([], [], "2026-08-18", null));
});

/* El bug: la pantalla elegia el boton con un if/else de tres ramas y preguntaba por
   `evento_id` antes que por `entity_id`. Como un aviso del robot trae los dos, esos
   avisos ofrecian solo "Ya lo resolvi" y no habia forma de abrir la propiedad. */
test("un aviso del robot deja arreglar la propiedad Y darlo por visto", () => {
  const acciones = accionesDe({ eventos: ["2026-08-19|abc|cambio_estado"], entity_id: "abc" });
  assert.deepEqual(acciones.map((a) => a.tipo), ["propiedad", "atendido"]);
  assert.equal(acciones[0].destino, "abc");
  assert.deepEqual(acciones[1].destino, ["2026-08-19|abc|cambio_estado"]);
});

test("lo que resuelve va primero; descartar el aviso no arregla nada", () => {
  const acciones = accionesDe({ eventos: ["e1"], entity_id: "abc" });
  assert.equal(acciones[0].tipo, "propiedad");
});

test("cada clase de pendiente ofrece lo suyo", () => {
  assert.deepEqual(accionesDe({ negocio_id: "manual-2" }).map((a) => a.tipo), ["ficha"]);
  assert.deepEqual(accionesDe({ entity_id: "abc" }).map((a) => a.tipo), ["propiedad"]);
  assert.deepEqual(accionesDe({ eventos: ["e1"] }).map((a) => a.tipo), ["atendido"]);
  assert.deepEqual(accionesDe({ eventos: [] }), []);
  assert.deepEqual(accionesDe({}), []);
});

/* Que los avisos del robot SIGAN trayendo las dos llaves: si un dia alguien saca
   `entity_id` de `derivar`, el boton de arreglar desaparece sin que nada falle. */
test("derivar le pone las dos llaves a los avisos del robot", () => {
  const eventos = [{ id: "e1", entity_id: "abc", tipo: "baja", fecha: "2026-08-19",
    direccion: "San Jose 1200", detalle: {} }];
  const grupo = derivar([], eventos, "2026-08-19", {}).find((g) => g.clave === "baja");
  assert.equal(grupo.items[0].entity_id, "abc");
  assert.equal(accionesDe(grupo.items[0]).length, 2);
});


/* Que nadie vuelva a contar por su cuenta: si una pantalla llama a `derivar` directo,
   se saltea la junta y su numero se separa del de las demas. */
test("ninguna pantalla llama a derivar por su cuenta", () => {
  const raiz = fileURLToPath(new URL("..", import.meta.url));
  const archivos = [join(raiz, "app.js"), ...readdirSync(join(raiz, "vistas"))
    .filter((f) => f.endsWith(".js")).map((f) => join(raiz, "vistas", f))];
  /* Mira el IMPORT y no la llamada: `derivar` es tambien el nombre de un parametro
     local en vistas/ficha.js, que no tiene nada que ver con esto. */
  const trae = /import\s*\{[^}]*\bderivar\b[^}]*\}\s*from\s*["'][^"']*pendientes\.js["']/;
  const culpables = archivos.filter((a) => trae.test(readFileSync(a, "utf-8")));
  assert.deepEqual(culpables.map((a) => a.split(/[\\/]/).pop()), [],
    "usar bandeja(), que ademas arma una tarjeta por propiedad");
});

/* Una propiedad podia pasar de negociacion a RESERVADA sin que se le hubiera cargado
   nunca a que precio se cierra, y ahi la app dejaba de pedirlo Y la pantalla dejaba de
   ofrecerlo: quedaba proyectando sobre el precio publicado justo en lo que esta mas
   cerca de cobrarse. Paso de verdad con San Fructuoso 1200. */
test("una reservada sin precio de cierre sigue pidiendo el dato", () => {
  const cartera = {
    p1: { entity_id: "p1", activa: true, estado: "reservada", direccion: "San Fructuoso 1200",
      precio: 89900, fecha_reservada: "2026-08-14" },
  };
  const grupo = derivar([], [], "2026-08-19", cartera)
    .find((g) => g.clave === "falta_precio_negociacion");
  assert.ok(grupo, "una reservada sin precio tiene que aparecer en la bandeja");
  assert.match(grupo.items[0].detalle, /Está reservada desde el 2026-08-14/);
  assert.match(grupo.items[0].detalle, /89\.900/);
});

test("la que esta en negociacion lo sigue pidiendo igual que antes", () => {
  const cartera = {
    p1: { entity_id: "p1", activa: true, estado: "en_negociacion", direccion: "Minas 1600",
      precio: 165000, fecha_negociacion: "2026-08-17" },
  };
  const grupo = derivar([], [], "2026-08-19", cartera)
    .find((g) => g.clave === "falta_precio_negociacion");
  assert.match(grupo.items[0].detalle, /Está en negociación desde el 2026-08-17/);
});

test("con el precio cargado deja de molestar, este como este", () => {
  for (const estado of ["en_negociacion", "reservada"]) {
    const cartera = { p1: { entity_id: "p1", activa: true, estado, precio: 90000,
      precio_negociacion: 85000 } };
    assert.equal(derivar([], [], "2026-08-19", cartera)
      .find((g) => g.clave === "falta_precio_negociacion"), undefined, estado);
  }
});

test("una publicada NO lo pide: todavia no hay nada que negociar", () => {
  const cartera = { p1: { entity_id: "p1", activa: true, estado: "publicada", precio: 90000 } };
  assert.equal(derivar([], [], "2026-08-19", cartera)
    .find((g) => g.clave === "falta_precio_negociacion"), undefined);
});

/* El que PIDE el dato y la pantalla que lo OFRECE tienen que usar la misma regla. Si se
   separan, la app pide un dato que no se puede cargar — que es exactamente el agujero
   que se esta tapando. */
test("la pantalla ofrece el campo en los mismos estados en que la bandeja lo pide", () => {
  const raiz = fileURLToPath(new URL("..", import.meta.url));
  const pantalla = readFileSync(join(raiz, "vistas", "propiedad.js"), "utf-8");
  assert.match(pantalla, /PRECIO_NEGOCIADO_VISIBLE\.has\(p\.estado\)/,
    "propiedad.js tiene que usar la misma constante, no su propia lista");
});

/* Una busqueda es un negocio del lado del comprador, sobre una propiedad que NO es tuya.
   La app no puede saber sola si se cerro, y le pedia "Sin fecha de firma" — sobre algo que
   nadie firmo todavia. */
test("una busqueda abierta aparece como busqueda, no como fecha faltante", () => {
  const negocios = [{
    id: "manual-2", direccion: "Calle 6 esquina 5", tipo_negocio: "venta", estado: "en_curso",
    entity_id_cartera: null, fecha_fin: null, fecha_boleto: null,
    avisos: [{ tipo: "busqueda_en_curso", detalle: "Estás del lado del comprador y está abierta." }],
  }];
  const grupos = derivar(negocios, [], "2026-08-19", {});
  assert.ok(grupos.find((g) => g.clave === "busqueda_en_curso"), "tiene que aparecer");
  assert.equal(grupos.find((g) => g.clave === "sin_fecha_fin"), undefined,
    "nadie firmo todavia: pedir la fecha de firma es pedir un dato que no existe");
  assert.equal(GRUPOS.busqueda_en_curso.urgente, false, "no es un error, es un recordatorio");
});

/* Jose Batlle y Ordoñes 2500 seguia pidiendo el origen con "Ref. Martin" ya cargado. */
test("un aviso que pide el origen se calla cuando el origen ya esta", () => {
  const evento = { id: "e1", entity_id: "p1", tipo: "alta", fecha: "2026-08-19",
    direccion: "José Batlle y Ordóñez 2500", detalle: {} };

  const sinOrigen = { p1: { entity_id: "p1", activa: true, estado: "publicada" } };
  assert.ok(derivar([], [evento], "2026-08-19", sinOrigen).find((g) => g.clave === "alta"),
    "sin origen SI tiene que pedirlo");

  const conOrigen = { p1: { entity_id: "p1", activa: true, estado: "publicada",
    origen_captacion: "Ref. Martin" } };
  assert.equal(derivar([], [evento], "2026-08-19", conOrigen).find((g) => g.clave === "alta"),
    undefined, "con el origen cargado no puede seguir pidiendolo");
});

/* LO QUE ES SOLO PARA MIRAR NO VA A LA BANDEJA. Lo pidio Juan: "que no me avise si hay
   cambios de precio, estado o reapariciones si es solo para chequeo". El robot los sigue
   detectando y quedan en el historial de la propiedad — pero la bandeja es lo que hay que
   HACER, y esos no piden nada.

   Lo que si llega es lo que esos cambios DESTAPAN: si pasa a negociacion aparece "falta a
   que precio", si vuelve al mercado el negocio se da por caido. El cambio en si no hace
   falta contarlo dos veces. */
test("los cambios de precio, estado y reaparicion no van a la bandeja", () => {
  const cartera = { p1: { entity_id: "p1", activa: true, origen_captacion: "Ref. Martin" } };
  for (const tipo of ["cambio_precio", "cambio_estado", "reaparecio"]) {
    const evento = { id: "e1", entity_id: "p1", tipo, fecha: "2026-08-19", detalle: {} };
    assert.deepEqual(derivar([], [evento], "2026-08-19", cartera), [],
      `${tipo} es para mirar, no para hacer`);
  }
});

/* Pero una BAJA si: pide decidir que paso con esa propiedad. */
test("una baja sigue yendo a la bandeja: hay que decidir", () => {
  const evento = { id: "e1", entity_id: "p1", tipo: "baja", fecha: "2026-08-19", detalle: {} };
  const cartera = { p1: { entity_id: "p1", activa: false, origen_captacion: "Ref. Martin" } };
  assert.ok(derivar([], [evento], "2026-08-19", cartera).find((g) => g.clave === "baja"));
});

/* Va arriba y en rojo porque es plata mal contada, no trabajo administrativo: un negocio con
   dos puntas cuando es una proyecta el doble de lo que va a entrar. */
test("confirmar las puntas es urgente y va antes que los datos que faltan", () => {
  const bandeja = derivar([
    { id: "a", estado: "en_curso", direccion: "Rivera 100",
      avisos: [{ tipo: "revisar_puntas", detalle: "Está contando LAS DOS PUNTAS." }] },
    { id: "b", estado: "en_curso", direccion: "Otra 200",
      avisos: [{ tipo: "falta_barrio", detalle: "Falta el barrio" }] },
  ], [], "2026-08-20", {});

  const puntas = bandeja.find((g) => g.clave === "revisar_puntas");
  assert.ok(puntas, "el grupo tiene que existir en la bandeja");
  assert.equal(puntas.urgente, true);
  assert.equal(puntas.items.length, 1);
  const barrio = bandeja.find((g) => g.clave === "falta_barrio");
  assert.ok(puntas.orden < barrio.orden, "las puntas van antes que el barrio");
});

/* "Ficha completa" quiere decir "ya cargué todo lo que se puede cargar hoy", y las puntas no
   faltan: están puestas con un valor por defecto que puede duplicar la ganancia sin que se
   note. El día que se agregó el aviso, CUATRO de los seis negocios en curso de Juan estaban
   dados por completos con dos puntas puestas solas. Si respetara la marca, no veía ninguno. */
test("confirmar las puntas se pide aunque la ficha esté dada por completa", () => {
  const bandeja = derivar([
    { id: "a", estado: "en_curso", direccion: "Rivera 100", ficha_completa: true,
      avisos: [
        { tipo: "revisar_puntas", detalle: "Está contando LAS DOS PUNTAS." },
        { tipo: "falta_barrio", detalle: "Falta el barrio" },
      ] },
  ], [], "2026-08-20", {});

  assert.ok(bandeja.find((g) => g.clave === "revisar_puntas"),
    "las puntas se piden igual");
  assert.ok(!bandeja.find((g) => g.clave === "falta_barrio"),
    "pero el resto sigue callado: la marca vale para lo que de verdad falta");
});

/* ---------- Los avisos que piden un dato ---------- */

/* PASÓ DE VERDAD: Juan despachó quince avisos con "Ya lo resolví", y dos de ellos —Juana de
   Ibarbourou 200 y Minas 1600— quedaron sin el origen de la captación. De ese dato sale la
   regla de comisión, así que esas dos proyectaban plata con una regla inventada y la app ya
   no se lo iba a pedir nunca más. El botón decía una cosa y hacía otra. */
test("en los avisos que piden un dato, el botón dice lo que de verdad hace", () => {
  const evento = { id: "e1", entity_id: "p1", tipo: "alta", fecha: "2026-08-21", detalle: {} };
  const bandeja = derivar([], [evento], "2026-08-21",
    { p1: { entity_id: "p1", activa: true, estado: "publicada" } });
  const acciones = accionesDe(bandeja[0].items[0]);
  assert.ok(acciones.some((a) => a.texto === "No lo voy a cargar"));
  assert.ok(!acciones.some((a) => a.texto === "Ya lo resolví"));
});

test("en una noticia sigue diciendo 'Ya lo resolví'", () => {
  const evento = { id: "e1", entity_id: "p1", tipo: "baja", fecha: "2026-08-21", detalle: {} };
  const bandeja = derivar([], [evento], "2026-08-21",
    { p1: { entity_id: "p1", activa: false, origen_captacion: "B.d.r." } });
  assert.ok(accionesDe(bandeja[0].items[0]).some((a) => a.texto === "Ya lo resolví"));
});

/* ---------- El duplicado se contesta con sí o no ---------- */

/* El robot, al detectarlo, ya lo saca de la proyección: contar dos veces la misma propiedad
   infla los números. Pero si son DOS distintas —dos unidades del mismo edificio al mismo
   precio— hay que poder devolverla. Lo pidió Juan con esas palabras: "la pregunta que hay que
   hacer acá es si esta propiedad duplicada contarla en los números". */
test("un duplicado ofrece las dos respuestas y ninguna otra", () => {
  const evento = { id: "e1", entity_id: "p2", tipo: "posible_duplicado",
    fecha: "2026-08-21", detalle: { duplicado_de: "p1" } };
  const bandeja = derivar([], [evento], "2026-08-21", {
    p1: { entity_id: "p1", activa: true, origen_captacion: "B.d.r." },
    p2: { entity_id: "p2", activa: true, origen_captacion: "B.d.r." },
  });
  const acciones = accionesDe(bandeja[0].items[0]);
  assert.deepEqual(acciones.map((a) => a.texto), ["Son dos distintas", "Es la misma"]);
  assert.equal(acciones[0].tipo, "cuenta");
  assert.equal(acciones[1].tipo, "no-cuenta");
  assert.equal(acciones[0].destino, "p2", "la que se toca es la duplicada, no la original");
});

/* Juan: "sacala de hoy y dejala solo en cartera". Una suplencia sin cobrar tiene su lugar en
   Cartera, debajo de las busquedas y las referidas. En la bandeja de Hoy va lo que hay que
   hacer HOY, y una suplencia se cobra el dia que el colega paga. */
test("una suplencia sin cobrar no llega a la bandeja de Hoy", () => {
  const grupos = derivar([{
    id: "sup", es_suplencia: true, estado: "en_curso", direccion: "Rivera 2500",
    avisos: [{ tipo: "suplencia_sin_cobrar", detalle: "Ponele la fecha de cierre." }],
  }], [], "2026-08-21");
  assert.ok(!grupos.some((g) => g.clave === "suplencia_sin_cobrar"),
    "vive en Cartera, no en Hoy");
});

/* ================================================== LO QUE PASA CON LO QUE REFERISTE

   Juan: "cuando alguien refiere algo los agentes que recibieron mi referido no me informan de
   como viene la cosa y este sistema que te planteo aca me garantiza enterarme".

   El robot le mira la cartera al colega y deja estos avisos. Acá se prueba que llegan enteros
   a la bandeja: con su negocio, con el texto que trae el robot, y con el Sí/No. */

const avisoDelRobot = (tipo, extra = {}) => ({
  id: `2026-08-21|manual-7|${tipo}`,
  fecha: "2026-08-21",
  tipo,
  entity_id: null,
  negocio_id: "manual-7",
  titulo: "Flammarión 5046",
  direccion: "Flammarión 5046",
  detalle: "Tu colega publicó «Flammarion 5000». ¿Es la que le referiste?",
  atendido: false,
  ...extra,
});

test("un aviso de referida llega a la bandeja con su negocio", () => {
  const [g] = derivar([], [avisoDelRobot("referida_candidata", { entity_id: "p-colega" })],
    "2026-08-21");
  assert.equal(g.clave, "referida_candidata");
  assert.equal(g.items[0].negocio_id, "manual-7", "sin esto el botón no sabe a qué ficha ir");
  assert.match(g.items[0].detalle, /¿Es la que le referiste\?/);
});

/* SE CONTESTA CON SI O NO Y NADA MAS: el único que sabe es el colega, así que Juan le
   pregunta y vuelve con la respuesta. "Ya lo resolví" acá no sirve de nada. */
test("«¿es la que le referiste?» se contesta con sí o no", () => {
  const [g] = derivar([], [avisoDelRobot("referida_candidata", { entity_id: "p-colega" })],
    "2026-08-21");
  assert.deepEqual(accionesDe(g.items[0]).map((a) => a.tipo),
    ["es-la-referida", "no-es-la-referida"]);
});

/* Los otros tres no son una pregunta de sí o no: son novedades sobre un negocio tuyo, y lo
   que corresponde es abrir la ficha. */
test("los demás avisos de referida abren la ficha del negocio", () => {
  for (const tipo of ["referida_avanzo", "referida_se_fue", "referida_cambio_precio"]) {
    const [g] = derivar([], [avisoDelRobot(tipo)], "2026-08-21");
    assert.equal(accionesDe(g.items[0])[0].tipo, "ficha", tipo);
    assert.equal(accionesDe(g.items[0])[0].destino, "manual-7", tipo);
  }
});

/* "¿SE VENDIO O SE CAYO?" ES LO MAS URGENTE de los cuatro: es el único donde hay plata que
   podés estar por perder sin enterarte. */
test("«¿cómo terminó?» sale marcado como urgente", () => {
  const [g] = derivar([], [avisoDelRobot("referida_se_fue")], "2026-08-21");
  assert.equal(g.urgente, true);
});

test("un aviso ya atendido no vuelve a la bandeja", () => {
  const grupos = derivar([], [avisoDelRobot("referida_avanzo", { atendido: true })],
    "2026-08-21");
  assert.deepEqual(grupos, []);
});

/* ---------- Una propiedad que se fue, con su negocio ---------- */

const BAJA = {
  id: "2026-09-02|sf|baja", tipo: "baja", entity_id: "sf", direccion: "San Fructuoso 1200",
  fecha: "2026-09-02", detalle: { desenlace_propuesto: "vendida" },
};

/* SAN FRUCTUOSO: la misma venta llegaba en dos tarjetas, una por el negocio y otra por la
   propiedad ("Estaba reservada y desapareció"). Es la misma pregunta —¿se vendió o se
   cayó?— y el negocio ya la hace. */
test("la baja de una propiedad con un negocio abierto no es una tarjeta aparte", () => {
  const abierto = negocio(["cerrar_negocio"],
    { estado: "en_curso", fecha_fin: null, entity_id_cartera: "sf" });
  const grupos = derivar([abierto], [BAJA], "2026-09-11", {});
  assert.ok(!grupos.some((g) => g.clave === "baja"));
  assert.ok(grupos.some((g) => g.clave === "cerrar_negocio"));
});

test("la baja de una propiedad sin negocio sigue apareciendo", () => {
  const grupos = derivar([], [BAJA], "2026-09-11", {});
  assert.ok(grupos.some((g) => g.clave === "baja"));
});

/* Una propiedad que se alquila todos los años tiene el negocio del año pasado cerrado. Si se
   vuelve a ir, esa baja es noticia nueva y nadie más la pregunta. */
test("ni la de una propiedad cuyo único negocio ya está cerrado", () => {
  const viejo = negocio([], { estado: "cerrado", entity_id_cartera: "sf" });
  const grupos = derivar([viejo], [BAJA], "2026-09-11", {});
  assert.ok(grupos.some((g) => g.clave === "baja"));
});

/* Y llega a Hoy aunque la ficha esté completa, igual que las puntas sin confirmar: no es un
   dato que falte, es plata que no está contada. */
test("la pregunta de si se vendió aparece aunque la ficha esté completa", () => {
  const marcado = negocio(["cerrar_negocio"], {
    estado: "en_curso", fecha_fin: null, entity_id_cartera: "sf",
    ficha_completa: true, ficha_vigente: true,
  });
  const grupos = derivar([marcado], [], "2026-09-11", {});
  assert.ok(grupos.some((g) => g.clave === "cerrar_negocio"));
});

/* ---------- Lo que la app hizo sola ---------- */

/* Va en un solo grupo, y se contesta con "Está bien": es un cambio que YA ocurrió, no un dato
   que falte. Por eso el botón que resuelve no abre nada, lo aprueba. */
test("lo que hice solo se contesta con Está bien", () => {
  const item = { clave: "lo_hice_solo", negocio_id: "manual-1", titulo: "Minas 1600",
    detalle: "lo di por caído" };
  const acciones = accionesDe(item);
  assert.equal(acciones[0].tipo, "visto-bueno");
  assert.equal(acciones[0].texto, "Está bien");
  assert.equal(acciones[0].destino, "manual-1");
  assert.ok(acciones.some((a) => a.tipo === "ficha"), "y se puede abrir");
});

/* ATRAVIESA LA FICHA COMPLETA, como las puntas sin confirmar: no es un dato que falte, es la
   app moviendo plata sola. Marcar la ficha como completa no puede taparlo. */
test("lo que hice solo se ve aunque la ficha esté completa", () => {
  const marcado = negocio(["lo_hice_solo"], { ficha_completa: true, ficha_vigente: true });
  const grupos = derivar([marcado], [], "2026-09-24", {});
  assert.ok(grupos.some((g) => g.clave === "lo_hice_solo"));
});

/* Los dos avisos que se contestan con "Está bien" apagan campos distintos: uno aprueba lo que
   hizo la app, el otro confirma que esa firma es de verdad. */
test("un cobrado con la propiedad viva también se contesta con Está bien", () => {
  const acciones = accionesDe({
    clave: "firma_inventada", negocio_id: "excel-86", titulo: "Estanislao", detalle: "x",
  });
  assert.equal(acciones[0].tipo, "visto-bueno");
  assert.equal(acciones[0].texto, "Está bien");
  assert.equal(acciones[0].campo, "firma_confirmada");
});

test("y lo que hizo la app sola apaga el suyo", () => {
  const acciones = accionesDe({
    clave: "lo_hice_solo", negocio_id: "manual-1", titulo: "Minas", detalle: "x",
  });
  assert.equal(acciones[0].campo, "visto_bueno");
});

/* "¿QUE PASO CON EL NEGOCIO ANTERIOR?" va en rojo: es una pregunta que la app no puede
   contestar sola. */
const carteraConNueva = () => ({
  vieja: { entity_id: "vieja", activa: true, estado: "publicada", direccion: "Gutenberg 6100",
    visto_primera_vez: "2026-08-17", origen_captacion: "B.d.r." },
  nueva: { entity_id: "nueva", activa: true, estado: "publicada", direccion: "Pastor 1200",
    visto_primera_vez: "2026-11-18", origen_captacion: "Ref. Martin" },
});
const cerradoPastor = (extra = {}) => ({
  id: "excel-75", direccion: "Pastor 1221", estado: "cerrado", fecha_fin: "2025-11-14",
  entity_id_cartera: null, avisos: [], ficha_completa: true, ficha_vigente: true, ...extra,
});

test("una propiedad nueva en una direccion con un negocio cerrado pregunta que paso", () => {
  const grupos = derivar([cerradoPastor()], [], "2026-11-18", carteraConNueva());
  const g = grupos.find((x) => x.clave === "que_paso_antes");
  assert.ok(g, "tiene que aparecer");
  assert.equal(g.urgente, true, "es una pregunta que la app no puede contestar sola");
  assert.equal(g.items[0].entity_id, "nueva");
  assert.match(g.items[0].detalle, /Pastor 1221/);
  assert.match(g.items[0].detalle, /2025-11-14/);
});

test("la pregunta lleva a la propiedad", () => {
  const item = derivar([cerradoPastor()], [], "2026-11-18", carteraConNueva())
    .find((x) => x.clave === "que_paso_antes").items[0];
  const abrir = accionesDe(item)[0];
  assert.equal(abrir.tipo, "propiedad");
  assert.equal(abrir.destino, "nueva");
});

test("contestada, la pregunta desaparece", () => {
  const contestado = cerradoPastor({
    que_paso_despues: { motivo: "se_fue_el_inquilino", propiedad: "nueva", fecha: "2026-11-18" },
  });
  const grupos = derivar([contestado], [], "2026-11-18", carteraConNueva());
  assert.equal(grupos.find((x) => x.clave === "que_paso_antes"), undefined);
});

/* UNA TARJETA POR PROPIEDAD (Juan, 2026-11-18): "para todo tipo de noticias, 1 notificacion
   por propiedad; si tiene que preguntar varias cosas, todas dentro de la misma". */
const MINAS = {
  p1: { entity_id: "p1", activa: true, estado: "en_negociacion", direccion: "Minas 1600",
    precio: 90000, visto_primera_vez: "2026-08-17" },
};
const negocioDeMinas = (extra = {}) => ({
  id: "n1", direccion: "Minas 1600", entity_id_cartera: "p1", estado: "en_curso",
  avisos: [{ tipo: "revisar_puntas", detalle: "puntas?" }], ...extra,
});
const altaDeMinas = { id: "e1", entity_id: "p1", tipo: "alta", direccion: "Minas 1600",
  fecha: "2026-11-18", detalle: {} };

test("un cambio en una propiedad llega en UNA tarjeta con una linea por aviso", () => {
  // Tres avisos distintos, de tres origenes distintos: un negocio, un evento y la cartera.
  const lista = bandeja([negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS);
  assert.equal(lista.length, 1, "una sola tarjeta");
  assert.deepEqual(lista[0].lineas.map((l) => l.clave).sort(),
    ["alta", "falta_precio_negociacion", "revisar_puntas"]);
});

test("la tarjeta es roja si alguna linea pide algo, y las rojas van primero", () => {
  const t = bandeja([negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS)[0];
  assert.equal(t.urgente, true);
  assert.equal(t.lineas[t.lineas.length - 1].clave, "alta", "la gris (informativa) queda al final");
  assert.ok(t.lineas.slice(0, -1).every((l) => l.urgente), "las de arriba son rojas");
});

test("una tarjeta sin lineas rojas es gris y va despues de las rojas", () => {
  const cartera = {
    ...MINAS,
    p2: { entity_id: "p2", activa: true, estado: "publicada", direccion: "Zeta 10",
      visto_primera_vez: "2026-08-17" },
  };
  /* Una noticia que no pide un dato. (El origen que falta ya no sirve de ejemplo: desde
     2026-12-21 va en rojo, como todo lo que pide un cambio.) */
  const soloNoticia = { id: "e2", entity_id: "p2", tipo: "posible_duplicado", direccion: "Zeta 10",
    fecha: "2026-11-18", detalle: {} };
  const lista = bandeja([negocioDeMinas()], [soloNoticia], "2026-11-18", cartera);
  assert.deepEqual(lista.map((t) => t.entity_id), ["p1", "p2"]);
  assert.equal(lista[0].urgente, true);
  assert.equal(lista[1].urgente, false);
});

test("el toque abre el negocio abierto de la propiedad; sin negocio, la propiedad", () => {
  const conNegocio = bandeja([negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS)[0];
  assert.equal(conNegocio.negocio_id, "n1");

  const sinNegocio = bandeja([], [altaDeMinas], "2026-11-18",
    { p1: { ...MINAS.p1, estado: "publicada" } })[0];
  assert.equal(sinNegocio.negocio_id, null);
  assert.equal(sinNegocio.entity_id, "p1");
});

test("un aviso de un negocio CERRADO enganchado se junta con su propiedad", () => {
  const cerrado = negocioDeMinas({
    estado: "cerrado", fecha_fin: "2026-11-10",
    avisos: [{ tipo: "cierre_por_revisar", detalle: "revisalo" }],
  });
  const cartera = { p1: { ...MINAS.p1, estado: "publicada" } };
  const lista = bandeja([cerrado], [altaDeMinas], "2026-11-18", cartera);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].negocio_id, "n1", "sin negocio abierto, abre el cerrado a revisar");
});

test("un negocio sin propiedad en la cartera es su propia tarjeta", () => {
  const busqueda = { id: "b1", direccion: "Calle 6", entity_id_cartera: null, estado: "en_curso",
    avisos: [{ tipo: "busqueda_en_curso", detalle: "abierta" }] };
  const lista = bandeja([busqueda], [], "2026-11-18", {});
  assert.equal(lista.length, 1);
  assert.equal(lista[0].negocio_id, "b1");
  assert.equal(lista[0].entity_id, null);
});

test("una referida sigue siendo del NEGOCIO aunque el aviso traiga la propiedad del colega", () => {
  const evento = { id: "r1", tipo: "referida_avanzo", entity_id: "colega", negocio_id: "n7",
    direccion: "Casa del colega", fecha: "2026-11-18", detalle: "avanzo" };
  const otro = { ...evento, id: "r2", negocio_id: "n8" };
  const lista = bandeja([], [evento, otro], "2026-11-18", {});
  assert.deepEqual(lista.map((t) => t.negocio_id).sort(), ["n7", "n8"], "una por negocio");
});

test("cada linea conserva lo que necesitan sus botones", () => {
  const t = bandeja([negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS)[0];
  const alta = t.lineas.find((l) => l.clave === "alta");
  assert.deepEqual(alta.eventos, ["e1"]);
  assert.ok(accionesDe(alta).some((a) => a.tipo === "atendido"), "se sigue pudiendo despachar");
});

test("la cuenta del menu cuenta tarjetas, no avisos", () => {
  const lista = bandeja([negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS);
  assert.equal(derivar([negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS)
    .reduce((t, g) => t + g.items.length, 0), 3, "tres avisos");
  assert.equal(cuantosPendientes(lista), 1, "una tarjeta");
});

test("la bandeja de PASTOR: dos avisos sueltos pasan a una sola tarjeta", () => {
  // El caso real del 2026-11-18: la propiedad nueva sin origen, mas la pregunta del negocio viejo.
  const cartera = {
    ...carteraConNueva(),
    nueva: { ...carteraConNueva().nueva, origen_captacion: null },
  };
  const evento = { id: "e9", entity_id: "nueva", tipo: "alta", direccion: "Pastor 1200",
    fecha: "2026-11-18", detalle: {} };
  const lista = bandeja([cerradoPastor()], [evento], "2026-11-18", cartera);
  assert.equal(lista.length, 1, "una sola tarjeta");
  assert.equal(lista[0].titulo, "Pastor 1200");
  assert.deepEqual(lista[0].lineas.map((l) => l.clave), ["que_paso_antes", "alta"]);
});

test("nada se pierde: la cantidad de lineas es la cantidad de avisos", () => {
  const args = [[negocioDeMinas()], [altaDeMinas], "2026-11-18", MINAS];
  const avisos = derivar(...args).reduce((t, g) => t + g.items.length, 0);
  const lineas = bandeja(...args).reduce((t, x) => t + x.lineas.length, 0);
  assert.equal(lineas, avisos);
});

test("sin avisos, la bandeja esta vacia", () => {
  assert.deepEqual(bandeja([], [], "2026-11-18", {}), []);
  assert.equal(cuantosPendientes([]), 0);
});

/* UNA LINEA ROJA SIN SU CAMPO ES UN BOTON QUE NO HACE NADA. Cada aviso que lleva a la ficha
   de la PROPIEDAD (no al negocio) tiene que tener su campo marcado ahi. */
test("cada aviso que abre la propiedad tiene su campo marcado en la propiedad", () => {
  const raiz = fileURLToPath(new URL("..", import.meta.url));
  const pantalla = readFileSync(join(raiz, "vistas", "propiedad.js"), "utf-8");
  const origen = /"origen_captacion"[\s\S]{0,200}!p\.origen_captacion/;
  const marcan = {
    alta: origen,
    carga_inicial: origen,
    origen_sin_clasificar: origen,
    baja: /"desenlace_confirmado"[\s\S]{0,200}!p\.desenlace_confirmado/,
    falta_precio_negociacion: /"precio_negociacion"[\s\S]{0,200}!p\.precio_negociacion/,
    posible_duplicado: /posible_duplicado_de/,
    que_paso_antes: /que_paso_despues/,
  };
  for (const [clave, regla] of Object.entries(marcan)) {
    assert.ok(GRUPOS[clave], `${clave} no existe en GRUPOS`);
    assert.match(pantalla, regla, `${clave}: la propiedad no marca ese campo`);
  }
});
