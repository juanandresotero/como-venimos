/* "GUARDAR CAMBIOS" Y "DEJARLO COMO ESTÁ" (Juan, 2026-12-21).

   El aviso de Hoy va en rojo; al tocarlo se abre la ficha con lo que falta en rojo, y la ficha
   tiene siempre "Guardar cambios". Si guarda dejando algo rojo sin tocar, la app pregunta
   "¿estás seguro?" y, con un sí, ESO QUEDA COMO ESTÁ Y EL AVISO SE VA. Estas pruebas son esa
   última parte: que cada tipo de aviso se apague de verdad, y que vuelva sólo si la situación
   cambia. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bandeja, derivar, lineasDe, sinAtender } from "../lib/pendientes.js";
import { dejarComoEstan, SE_DAN_POR_VISTOS_AL_GUARDAR } from "../lib/guardado.js";
import { fusionar } from "../lib/cartera.js";
import { revisar } from "../lib/motor.js";

const AJUSTES = {
  categorias: [{ categoria: "RAP", split_pct: 0.45, fee_mensual_usd: 70, desde: "2026-01-01", hasta: null }],
  defaults_comision: { venta: { 1: 0.03, 2: 0.06 }, alquiler: { 1: 1.0, 2: 2.0 } },
  regla_martin: { facturacion: 0.5, ganancia: 0.35 },
  pct_suplencia: 0.125, pct_referido_saliente: 0.25, pct_referido_entrante_otro: 0.75,
};

const reservada = (x = {}) => ({
  entity_id: "p-1", activa: true, estado: "reservada", fecha_reservada: "2026-12-09",
  direccion: "Minas 1600", precio: 165000, ...x,
});

const claves = (grupos) => grupos.map((g) => g.clave);

/* ---------- Lo que ya no se pide ---------- */

test("un aviso de negocio dejado como está no vuelve", () => {
  const n = { id: "n-1", direccion: "Calle 1", avisos: [{ tipo: "falta_fecha_inicio", detalle: "x" }],
    avisos_como_estan: { falta_fecha_inicio: "x" } };
  assert.ok(!claves(derivar([n], [], "2026-12-21")).includes("falta_fecha_inicio"));
});

test("pero si el aviso cambia de texto, es otra cosa y vuelve", () => {
  const n = { id: "n-1", direccion: "Calle 1", avisos: [{ tipo: "falta_fecha_inicio", detalle: "nuevo" }],
    avisos_como_estan: { falta_fecha_inicio: "viejo" } };
  assert.ok(claves(derivar([n], [], "2026-12-21")).includes("falta_fecha_inicio"));
});

test("el precio de una reservada dejado como está no se vuelve a pedir", () => {
  const cartera = { "p-1": reservada({ precio_como_esta: "reservada" }) };
  assert.ok(!claves(derivar([], [], "2026-12-21", cartera)).includes("falta_precio_negociacion"));
});

test("si pasa de negociación a reservada, el precio se vuelve a pedir", () => {
  const cartera = { "p-1": reservada({ precio_como_esta: "en_negociacion" }) };
  assert.ok(claves(derivar([], [], "2026-12-21", cartera)).includes("falta_precio_negociacion"));
});

test("un evento del robot dejado como está no vuelve, aunque pida el origen", () => {
  /* Antes un aviso de origen despachado volvía si el origen seguía vacío. Ahora el que lo
     despacha contestó "sí, estoy seguro": volver sería desobedecerlo. */
  const cartera = { "p-1": { entity_id: "p-1", activa: true, origen_captacion: null } };
  const eventos = [{ id: "e-1", tipo: "alta", entity_id: "p-1" }];
  assert.equal(sinAtender(eventos, { eventos_atendidos: ["e-1"] }, cartera).length, 0);
});

/* ---------- Qué va en rojo ---------- */

test("lo que pide un dato va en rojo, también el origen", () => {
  const cartera = { "p-1": { entity_id: "p-1", activa: true, direccion: "Yucutujá 1400" } };
  const eventos = [{ id: "e-1", tipo: "alta", entity_id: "p-1", direccion: "Yucutujá 1400" }];
  const [tarjeta] = bandeja([], eventos, "2026-12-21", cartera);
  assert.equal(tarjeta.urgente, true);
  assert.equal(tarjeta.lineas[0].urgente, true);
});

/* ---------- Lo que se muestra en cada ficha ---------- */

test("la ficha de un negocio ve lo de su negocio y lo de su propiedad", () => {
  const negocios = [{ id: "n-1", entity_id_cartera: "p-1", estado: "en_curso", direccion: "Minas 1600",
    avisos: [{ tipo: "revisar_puntas", detalle: "dos puntas" }] }];
  const cartera = { "p-1": reservada() };
  const lista = bandeja(negocios, [], "2026-12-21", cartera);
  const lineas = lineasDe(lista, { negocio_id: "n-1", entity_id: "p-1" });
  assert.deepEqual(lineas.map((l) => l.clave).sort(), ["falta_precio_negociacion", "revisar_puntas"]);
  assert.equal(lineasDe(lista, { entity_id: "otra" }).length, 0);
});

/* ---------- Dejarlo como está ---------- */

function estado(negocios, cartera, eventos = []) {
  return {
    datos: { negocios, cartera, eventos, mis_datos: { eventos_atendidos: [] }, ajustes: AJUSTES },
    hoy: "2026-12-21",
    sucios: new Set(),
  };
}

const lineasDeHoy = (e, filtro) =>
  lineasDe(bandeja(e.datos.negocios, sinAtender(e.datos.eventos, e.datos.mis_datos, e.datos.cartera),
    e.hoy, e.datos.cartera), filtro);

test("dejar todo como está apaga cada aviso de la ficha y marca que hay algo para subir", () => {
  const negocios = [{
    id: "n-1", entity_id_cartera: "p-1", estado: "en_curso", tipo_negocio: "venta",
    direccion: "Ariel 5000", puntas: 2, precio_operacion: 28500, regimen_comision: "captacion_mia",
    agente_vende: "Juan Andrés Otero", agente_compra: "Juan Andrés Otero", nacio_solo: true,
    fecha_inicio: "2026-12-01", fecha_negociacion: "2026-12-17", barrio: "x", origen_captacion: "B.d.r.",
  }];
  const e = estado(negocios, { "p-1": reservada({ direccion: "Ariel 5000" }) },
    [{ id: "e-9", tipo: "alta", entity_id: "p-1", direccion: "Ariel 5000" }]);
  // Lo que hace la app al abrir: repasa los negocios contra la cartera.
  e.datos.negocios = e.datos.negocios.map((n) => revisar(n, AJUSTES, e.hoy, e.datos.cartera));

  const filtro = { negocio_id: "n-1", entity_id: "p-1" };
  const antes = lineasDeHoy(e, filtro).filter((l) => l.urgente);
  assert.ok(antes.length >= 2, `esperaba varios avisos rojos, hubo ${antes.map((l) => l.clave)}`);

  dejarComoEstan(e, antes);
  e.datos.cartera = fusionar(e.datos.cartera, e.datos.mis_datos);

  assert.deepEqual(lineasDeHoy(e, filtro).filter((l) => l.urgente).map((l) => l.clave), []);
  assert.ok(e.sucios.size > 0, "tiene que quedar algo para subir a GitHub");
});

test("las puntas dejadas como están quedan confirmadas, no escondidas", () => {
  const e = estado([{ id: "n-1", direccion: "x", avisos: [] }], {});
  dejarComoEstan(e, [{ clave: "revisar_puntas", negocio_id: "n-1", detalle: "d" }]);
  assert.equal(e.datos.negocios[0].puntas_confirmadas, true);
});

test("lo que la app hizo sola, dejado como está, es un visto bueno", () => {
  const e = estado([{ id: "n-1", direccion: "x", avisos: [] }], {});
  dejarComoEstan(e, [{ clave: "lo_hice_solo", negocio_id: "n-1", detalle: "d" }]);
  assert.equal(e.datos.negocios[0].visto_bueno, true);
});

test("el precio de una reservada se deja como está para ESE estado", () => {
  const e = estado([], { "p-1": reservada() });
  dejarComoEstan(e, [{ clave: "falta_precio_negociacion", entity_id: "p-1" }]);
  assert.equal(e.datos.mis_datos.cartera["p-1"].precio_como_esta, "reservada");
});

/* "YA COBRADOS: REVISÁ Y DALOS POR COMPLETOS" (Juan, 2026-12-22, Minas 1600 y Tomkinson 2200).
   Contestó "¿qué pasó?", abrió la ficha, tocó "Guardar cambios"... y el aviso seguía en Hoy,
   porque sólo se iba con el botón viejo "Ficha completa". Guardar la ficha ES darla por
   revisada: no es rojo, así que no pregunta nada, pero se va. */
test("un cobrado por revisar se da por completo al guardar la ficha, y no vuelve", () => {
  const negocios = [{
    id: "n-1", entity_id_cartera: "p-1", estado: "cerrado", estado_a_mano: true, tipo_negocio: "venta",
    direccion: "Minas 1600", puntas: 2, puntas_confirmadas: true, precio_operacion: 150000,
    regimen_comision: "captacion_mia", origen_captacion: "B.d.r.", barrio: "Cordon",
    agente_vende: "Juan Andrés Otero", agente_compra: "Juan Andrés Otero",
    fecha_inicio: "2026-04-28", fecha_negociacion: "2026-10-20", fecha_boleto: "2026-11-19",
    fecha_fin: "2026-12-22", ficha_completa: true, ficha_completa_momento: "reservada",
  }];
  const e = estado(negocios, { "p-1": reservada({ activa: false, fecha_desaparicion: "2026-12-22" }) });
  e.hoy = "2026-12-22";
  e.datos.negocios = e.datos.negocios.map((n) => revisar(n, AJUSTES, e.hoy, e.datos.cartera));
  const filtro = { negocio_id: "n-1", entity_id: "p-1" };
  const antes = lineasDeHoy(e, filtro).filter((l) => SE_DAN_POR_VISTOS_AL_GUARDAR.has(l.clave));
  assert.deepEqual(antes.map((l) => l.clave), ["cierre_por_revisar"]);

  dejarComoEstan(e, antes);
  e.datos.negocios = e.datos.negocios.map((n) => revisar(n, AJUSTES, e.hoy, e.datos.cartera));

  assert.ok(!lineasDeHoy(e, filtro).some((l) => l.clave === "cierre_por_revisar"));
  assert.ok(e.sucios.size > 0);
});
