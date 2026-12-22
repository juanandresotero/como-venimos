/* El inventario de un alquiler.

   En el inventario de Leyenda patria hay 165 casilleros y más de tres de cada cuatro dicen
   "Buen estado – sin detalles". Lo que le come el tiempo a Juan no es mirar la propiedad: es
   escribir 165 veces lo mismo. Por eso todo arranca en buen estado y sólo se tocan las
   excepciones. */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ESTADOS, POR_DEFECTO, TIPOS_DE_AMBIENTE, CLAUSULAS, comoSeLee, conCantidad,
  nuevoAmbiente, nuevoItem, nuevoInventario, numerar, comoSeLlama, comoVa,
  cuenta, loQueSeImprime, PIDEN_DETALLE, moverClausula,
} from "../lib/inventario.js";
import { pareceValido } from "../lib/google-id.js";

/* ---------- Cómo se lee un renglón ---------- */

test("por defecto todo arranca en buen estado", () => {
  const item = nuevoItem("Paredes");
  assert.equal(item.estado, POR_DEFECTO);
  assert.equal(comoSeLee(item), "Buen estado – sin detalles");
});

/* EL VOCABULARIO ES EL SUYO, palabra por palabra. Un inventario se firma y se usa para
   discutir un depósito: cambiarle las palabras por otras "mejores" le cambia el sentido a un
   documento que ya usó veinte veces. */
test("el texto que sale impreso es el que él escribe hoy", () => {
  const dice = (estado, detalle = "") =>
    comoSeLee({ ...nuevoItem("x"), estado, detalle });
  assert.equal(dice("excelente"), "Excelente estado – sin detalles");
  assert.equal(dice("bien"), "Buen estado – sin detalles");
  assert.equal(dice("detalles"), "Buen estado – con detalles");
  assert.equal(dice("viejo"), "Viejo, pero funciona bien");
  assert.equal(dice("sin_mant"), "Sin mantenimiento");
  assert.equal(dice("roto"), "Roto / no funciona");
});

/* "ROTO" ES LA QUE MAS IMPORTA de todas. "Viejo" y "sin mantenimiento" dicen que algo está
   gastado, no que no anda. Si al entrar el toldo tiene el mecanismo roto y eso no queda
   escrito con todas las letras, el día que el inquilino se va se lo cobran a Juan. En su
   propio inventario tuvo que escribirlo a mano: "Con hongos, mecanismo roto". */
test("«roto» dice que no funciona, no que está gastado", () => {
  assert.match(comoSeLee({ nombre: "Toldos", estado: "roto" }), /no funciona/);
  assert.doesNotMatch(comoSeLee({ nombre: "Duchero", estado: "viejo" }), /no funciona/);
});

/* LOS INVENTARIOS YA GUARDADOS NO SE QUEDAN MUDOS. "perfecto" y "malo" existieron antes de
   que Juan eligiera estas palabras, y alguno puede estar en el teléfono. */
test("el vocabulario viejo se sigue entendiendo", () => {
  assert.equal(comoSeLee({ nombre: "Paredes", estado: "perfecto" }),
    "Excelente estado – sin detalles");
  assert.equal(comoSeLee({ nombre: "Toldos", estado: "malo" }), "Roto / no funciona");
  assert.equal(comoSeLee({ nombre: "Piso", estado: "un estado que no existe" }),
    "Buen estado – sin detalles", "lo desconocido cae en el default, no en el vacío");
});

/* LOS QUE PIDEN EXPLICAR QUE TIENEN. Un "con detalles" o un "roto" sin decir cuál es el
   detalle no sirve de nada el día que hay que discutir un depósito. */
test("los estados que no se explican solos piden el detalle", () => {
  for (const clave of ["detalles", "viejo", "sin_mant", "roto"]) {
    assert.ok(PIDEN_DETALLE.has(clave), clave);
  }
  assert.ok(!PIDEN_DETALLE.has("bien"), "el default no tiene nada que explicar");
  assert.ok(!PIDEN_DETALLE.has("excelente"));
});

test("el detalle se suma al estado", () => {
  assert.equal(comoSeLee({ nombre: "Placar", estado: "detalles", detalle: "una rajadura interior en uno" }),
    "Buen estado – con detalles · una rajadura interior en uno");
});

/* "CON PROBLEMAS" SIN EXPLICAR QUE PROBLEMA no sirve de nada el día que hay que discutir un
   depósito. El detalle es lo único que se lee. */
test("el detalle se suma al estado, no lo reemplaza", () => {
  assert.equal(
    comoSeLee({ nombre: "Toldos", estado: "roto", detalle: "Con hongos, mecanismo roto" }),
    "Roto / no funciona · Con hongos, mecanismo roto");
  assert.equal(comoSeLee({ nombre: "Toldos", estado: "roto", detalle: "" }),
    "Roto / no funciona", "el estado ya dice algo por sí solo");
});

test("lo que no tiene no se escribe", () => {
  assert.equal(comoSeLee({ nombre: "Bidet", estado: "no_tiene", detalle: "algo" }), "");
});

/* LA CANTIDAD SOLO SE ESCRIBE CUANDO ES MAS DE UNA. Poner "x1" en las otras ciento sesenta
   filas es ruido. */
test("la cantidad sólo aparece si es más de una", () => {
  assert.equal(conCantidad({ nombre: "Portalámpara", cantidad: 2 }), "Portalámpara x2");
  assert.equal(conCantidad({ nombre: "Portalámpara", cantidad: 1 }), "Portalámpara");
  assert.equal(conCantidad({ nombre: "Portalámpara" }), "Portalámpara");
});

/* ---------- Las plantillas ---------- */

/* Cada ítem está porque él lo escribió en su inventario, no porque a mí me parezca que un
   inventario debería tenerlo. */
test("un dormitorio trae lo que él pone en un dormitorio", () => {
  const d = nuevoAmbiente("dormitorio");
  const nombres = d.items.map((i) => i.nombre);
  for (const debe of ["Paredes", "Techos", "Piso", "Placar", "Cajón persiana", "Correa ventana"]) {
    assert.ok(nombres.includes(debe), `falta ${debe}`);
  }
  assert.ok(d.items.every((i) => i.estado === POR_DEFECTO), "todo arranca en buen estado");
});

test("una cocina trae hasta la conexión del lavarropas", () => {
  const nombres = nuevoAmbiente("cocina").items.map((i) => i.nombre);
  assert.ok(nombres.includes("Conexión lavarropas"));
  assert.ok(nombres.includes("Anafe"));
  assert.ok(nombres.includes("Despojador"));
});

test("un ambiente vacío es para lo que no está en ninguna lista", () => {
  const otro = nuevoAmbiente("vacio", "Altillo");
  assert.equal(otro.nombre, "Altillo");
  assert.deepEqual(otro.items, []);
});

test("un tipo que no existe no rompe nada", () => {
  assert.deepEqual(nuevoAmbiente("garaje-espacial").items, []);
});

/* ---------- Los ambientes repetidos ---------- */

/* Tres dormitorios llamados los tres "Dormitorio" y en el documento no se sabe cuál es cuál. */
test("los dormitorios se numeran solos", () => {
  const ambientes = numerar([
    nuevoAmbiente("living"), nuevoAmbiente("dormitorio"),
    nuevoAmbiente("dormitorio"), nuevoAmbiente("dormitorio"),
  ]);
  assert.deepEqual(ambientes.map((a) => a.nombre),
    ["Living comedor", "Dormitorio 1", "Dormitorio 2", "Dormitorio 3"]);
});

test("con uno solo no se numera: 'Dormitorio 1' de uno solo es raro", () => {
  const ambientes = numerar([nuevoAmbiente("living"), nuevoAmbiente("dormitorio")]);
  assert.equal(ambientes[1].nombre, "Dormitorio");
});

test("un nombre puesto a mano le gana a la numeración", () => {
  const ambientes = numerar([
    nuevoAmbiente("dormitorio", "Dormitorio principal"), nuevoAmbiente("dormitorio"),
  ]);
  assert.equal(ambientes[0].nombre, "Dormitorio principal");
  assert.equal(ambientes[1].nombre, "Dormitorio 2");
});

/* ---------- El inventario entero ---------- */

/* UNO NUEVO ARRANCA VACIO. Lo pidió Juan después de verlo andando: "que no haya nada agregado
   y que aparezcan como de entrada agregar un ambiente". Cada propiedad tiene los ambientes que
   tiene, y arrancar con cinco puestos obliga a mirar cinco tarjetas para descubrir cuáles
   sacar: sumar lo que hay es una decisión por ambiente, sacar lo que sobra es revisar todo. */
test("uno nuevo arranca vacío", () => {
  const inv = nuevoInventario("2026-08-28");
  assert.equal(inv.fecha, "2026-08-28");
  assert.deepEqual(inv.ambientes, []);
  assert.equal(comoVa(inv).items, 0);
});

/* LAS CLAUSULAS SE GUARDAN CON EL INVENTARIO, no en el código: si algún día su escribano le
   cambia una, los inventarios viejos siguen diciendo lo que decían el día que se firmaron. */
test("las cláusulas viajan adentro del inventario", () => {
  const inv = nuevoInventario("2026-08-28");
  assert.equal(inv.clausulas.length, CLAUSULAS.length);
  inv.clausulas[0] = "otra cosa";
  assert.notEqual(CLAUSULAS[0], "otra cosa", "cambiar una copia no toca el original");
});

test("la cantidad de hojas la pone el documento, no se cuenta a mano", () => {
  assert.ok(CLAUSULAS.some((c) => c.includes("{HOJAS}")));
});

test("el título de la propiedad se arma con lo que haya", () => {
  assert.equal(comoSeLlama({
    direccion: "Leyenda Patria 2914", unidad: "1001", barrio: "Punta Carretas",
    edificio: "Torre del Puerto",
  }), "Leyenda Patria 2914 apto 1001 · Torre del Puerto · Punta Carretas");
  assert.equal(comoSeLlama({ direccion: "Libertad 2400" }), "Libertad 2400");
  assert.equal(comoSeLlama({}), "");
});

/* Mientras haya ítems sin tocar, están todos dados por buenos sin que nadie los haya mirado.
   Ese número es el que dice si el inventario está pronto. */
test("comoVa cuenta lo que hay y lo que tiene detalle", () => {
  const inv = nuevoInventario("2026-08-28");
  inv.ambientes = [nuevoAmbiente("living")];
  const antes = comoVa(inv);
  inv.ambientes[0].items[0].estado = "malo";
  inv.ambientes[0].items[0].detalle = "Con hongos";
  inv.ambientes[0].items[1].estado = "no_tiene";
  const ahora = comoVa(inv);
  assert.equal(ahora.conDetalle, 1);
  assert.equal(ahora.sinUsar, 1);
  assert.equal(ahora.items, antes.items - 1, "lo que no tiene no cuenta");
});

/* EL ORDEN IMPORTA: de mejor a peor. Un desplegable desordenado obliga a leerlo entero cada
   vez, y son 165 veces. "No tiene" va al final porque no es un estado: es la forma de sacar
   del documento algo que la plantilla trae y esta propiedad no tiene. */
test("los estados van de mejor a peor, y «no tiene» al final", () => {
  assert.deepEqual(ESTADOS.map((e) => e.clave),
    ["excelente", "bien", "detalles", "viejo", "sin_mant", "roto", "no_tiene"]);
  assert.equal(POR_DEFECTO, "bien", "arranca en buen estado: es lo que pasa en tres de cada cuatro");
});

test("los estados son pocos a propósito: son 165 filas", () => {
  assert.ok(ESTADOS.length <= 8, "con más opciones hay que pensar en cada fila");
  assert.ok(TIPOS_DE_AMBIENTE.length >= 8);
});

/* ---------- Lo vacío no existe ---------- */

/* Juan: "si borro algo o dejo algo vacío que entienda que ahí no se tiene que poner nada y se
   ajuste". Pasa todo el tiempo: tocás "agregar algo", te distraés, y queda una fila en
   blanco. En la pantalla se ve y se entiende; impresa en el documento que se firma es un
   renglón vacío que nadie sabe qué quiso decir. */

test("una cosa sin nombre no cuenta ni se imprime", () => {
  assert.equal(cuenta({ nombre: "", estado: "bien" }), false);
  assert.equal(cuenta({ nombre: "   ", estado: "bien" }), false);
  assert.equal(cuenta({ nombre: "Paredes", estado: "bien" }), true);
  assert.equal(comoSeLee({ nombre: "", estado: "bien" }), "");
});

test("las filas en blanco no llegan al documento", () => {
  const inv = nuevoInventario("2026-08-28");
  inv.ambientes = [nuevoAmbiente("cochera")];
  inv.ambientes[0].items.push(nuevoItem(""));
  inv.ambientes[0].items.push(nuevoItem("   "));
  const [amb] = loQueSeImprime(inv);
  assert.equal(amb.items.length, nuevoAmbiente("cochera").items.length);
});

/* UN AMBIENTE ENTERO VACIO TAMPOCO: un título solo, sin nada abajo, se lee como un error. */
test("un ambiente sin nada adentro no se imprime", () => {
  const inv = nuevoInventario("2026-08-28");
  inv.ambientes = [nuevoAmbiente("living"), nuevoAmbiente("vacio", "Altillo")];
  assert.deepEqual(loQueSeImprime(inv).map((a) => a.nombre), ["Living comedor"]);
});

test("un ambiente sin nombre tampoco, por más cosas que tenga", () => {
  const inv = nuevoInventario("2026-08-28");
  inv.ambientes = [nuevoAmbiente("cocina", "  ")];
  assert.deepEqual(loQueSeImprime(inv), []);
});

/* ---------- Los ambientes que pidió después ---------- */

test("hay cochera y depósito, y se pueden escribir a mano", () => {
  const claves = TIPOS_DE_AMBIENTE.map((t) => t.clave);
  for (const debe of ["cochera", "deposito", "balcon", "azotea", "vacio"]) {
    assert.ok(claves.includes(debe), `falta ${debe}`);
  }
  const mia = nuevoAmbiente("vacio", "Cuarto de máquinas");
  assert.equal(mia.nombre, "Cuarto de máquinas");
});

test("una cochera trae lo poco que hay que mirar en una cochera", () => {
  const nombres = nuevoAmbiente("cochera").items.map((i) => i.nombre);
  assert.ok(nombres.includes("Portón"));
  assert.ok(nombres.length < 8, "en un garaje no hay veinte cosas que mirar");
});

/* ---------- Se puede escribir en cualquier estado ---------- */

/* Juan: "capaz que el estado es bueno y tiene una rayita y quiero escribir eso". El renglón
   para escribir está siempre a un toque, en los siete estados. */
test("se puede escribir aunque el estado sea bueno", () => {
  assert.equal(
    comoSeLee({ nombre: "Puerta", estado: "bien", detalle: "tiene una rayita abajo" }),
    "Buen estado · tiene una rayita abajo");
});

/* SI HAY ALGO ESCRITO, EL ESTADO NO PUEDE DECIR "SIN DETALLES". Quedaba "Buen estado – sin
   detalles · tiene una rayita abajo", que se contradice solo en un documento que se firma. */
test("con algo escrito, el estado deja de decir «sin detalles»", () => {
  for (const clave of ["bien", "excelente"]) {
    const con = comoSeLee({ nombre: "Puerta", estado: clave, detalle: "una rayita" });
    assert.ok(!con.includes("sin detalles"), `${clave}: ${con}`);
    assert.ok(con.includes("una rayita"));
  }
});

test("sin nada escrito sigue diciendo «sin detalles», que es lo que él escribe", () => {
  assert.equal(comoSeLee({ nombre: "Puerta", estado: "bien" }), "Buen estado – sin detalles");
  assert.equal(comoSeLee({ nombre: "Puerta", estado: "excelente" }),
    "Excelente estado – sin detalles");
});

/* ---------- El ID de cliente de Google ---------- */

/* VIVE EN EL TELEFONO Y NO EN EL CODIGO. No es un secreto —el ID de cliente de cualquier app
   web viaja a la vista en su HTML— pero es el número del proyecto de Google de Juan y este
   repositorio es público. */
test("un ID de cliente de Google se reconoce, y un secret no", () => {
  assert.equal(pareceValido("798533575115-nppfnokpvgrbglu9k34h8rfu140qsn19.apps.googleusercontent.com"),
    true);
  /* El error más común es pegar el refresh token o el secret en vez del ID. Los dos empiezan
     distinto y no terminan en .apps.googleusercontent.com. */
  assert.equal(pareceValido("1//04l1h8KAXLaMmCgYIARAAGAQSNwF"), false);
  assert.equal(pareceValido("GOCSPX-algo-que-parece-un-secret"), false);
  assert.equal(pareceValido(""), false);
  assert.equal(pareceValido(null), false);
});

/* ---------- Mover una cláusula de lugar ---------- */

/* Juan: "capaz quisiera que la que es número 4 quede como número 1, o la nueva que agregué".
   El orden importa: son las que le dan valor legal al documento y se leen de arriba abajo, así
   que la que manda va primero. */

const ABC = ["a", "b", "c", "d"];

test("una cláusula sube y baja de a un lugar", () => {
  assert.deepEqual(moverClausula(ABC, 3, -1), ["a", "b", "d", "c"]);
  assert.deepEqual(moverClausula(ABC, 0, 1), ["b", "a", "c", "d"]);
});

test("la cuarta puede llegar hasta arriba", () => {
  let lista = ABC;
  for (let i = 3; i > 0; i -= 1) lista = moverClausula(lista, i, -1);
  assert.deepEqual(lista, ["d", "a", "b", "c"]);
});

/* Subir la primera o bajar la última no puede romper nada ni perder una cláusula. */
test("no se puede mover más allá de los bordes", () => {
  assert.deepEqual(moverClausula(ABC, 0, -1), ABC);
  assert.deepEqual(moverClausula(ABC, 3, 1), ABC);
  assert.deepEqual(moverClausula(ABC, 9, -1), ABC);
  assert.deepEqual(moverClausula(ABC, -1, 1), ABC);
});

/* La lista de adentro del inventario no se toca hasta que quien llama decide guardarla. */
test("devuelve una lista nueva, no cambia la de adentro", () => {
  const original = [...ABC];
  moverClausula(original, 0, 1);
  assert.deepEqual(original, ABC);
});

test("con una sola cláusula, o ninguna, no pasa nada raro", () => {
  assert.deepEqual(moverClausula(["única"], 0, -1), ["única"]);
  assert.deepEqual(moverClausula([], 0, 1), []);
  assert.deepEqual(moverClausula(null, 0, 1), []);
});

/* ---------- Los objetos que deja el propietario ---------- */

/* Juan: "que en agregar ambientes aparezca predefinido la opción de Objetos... son objetos
   que quedan en la propiedad que la dueña deja. funciona todo igual, con fotos, detalles,
   cantidades y demás". Es un ambiente más, con su nombre ya puesto para no tener que
   escribirlo cada vez. */
test("los objetos que deja el propietario están en el desplegable y arrancan vacíos", () => {
  const tipo = TIPOS_DE_AMBIENTE.find((t) => t.clave === "objetos");
  assert.ok(tipo, "está entre los que se pueden agregar");
  assert.match(tipo.nombre, /Objetos/);
  const amb = nuevoAmbiente("objetos");
  assert.deepEqual(amb.items, [], "sin nada puesto: cada propiedad deja lo suyo");
  assert.equal(amb.nombre, tipo.nombre);
});

test("y una vez cargados funcionan igual que cualquier cosa del inventario", () => {
  const amb = nuevoAmbiente("objetos");
  amb.items = [
    { ...nuevoItem("Heladera"), estado: "viejo", detalle: "funciona bien" },
    { ...nuevoItem("Sillas"), cantidad: 4 },
  ];
  assert.match(comoSeLee(amb.items[0]), /Viejo/);
  assert.match(comoSeLee(amb.items[0]), /funciona bien/);
  assert.equal(conCantidad(amb.items[1]), "Sillas x4");
});

/* EL ID DE UN INVENTARIO NO SE PUEDE REPETIR NUNCA, ni abriendo la app otro día (Juan,
   2026-12-22: "elegía distintas habitaciones y me salían las fotos de otro inventario").
   El id se contaba desde cero cada vez que se abría la app: el primer inventario de cada día
   se llamaba "inv-1". Las fotos se guardan por ese id, así que se mezclaban, y al guardar el
   nuevo PISABA al viejo que se llamaba igual. Cada import con otra "?" es una app recién
   abierta. */
test("dos inventarios hechos en dos aperturas distintas de la app no se llaman igual", async () => {
  const ayer = await import("../lib/inventario.js?ayer");
  const hoy = await import("../lib/inventario.js?hoy");
  const a = ayer.nuevoInventario("2026-12-21");
  const b = hoy.nuevoInventario("2026-12-22");
  assert.notEqual(a.id, b.id);
  assert.notEqual(ayer.nuevoAmbiente("dormitorio").id, hoy.nuevoAmbiente("dormitorio").id);
});

/* EL CELULAR LE PEGA "http://" ADELANTE AL ID al pegarlo, porque termina en ".com" y lo toma
   por una dirección web. Google contesta "invalid_client" sin decir por qué, y se fue una tarde
   en encontrarlo (Juan, 2026-12-22). La app lo limpia sola. */
test("el ID de Google se guarda limpio aunque el celular le agregue http:// o espacios", async () => {
  const { guardar, leer } = await import("../lib/google-id.js");
  const caja = new Map();
  const almacen = { getItem: (k) => caja.get(k) ?? null, setItem: (k, v) => caja.set(k, v),
    removeItem: (k) => caja.delete(k) };
  const bueno = "798533575115-nppfnokpvgrbglu9k34h8rfu140qsn19.apps.googleusercontent.com";
  for (const pegado of [`http://${bueno}`, ` https://${bueno}/ `, `HTTP://${bueno}`, bueno]) {
    assert.equal(guardar(pegado, almacen), bueno);
    assert.equal(leer(almacen), bueno);
  }
});
