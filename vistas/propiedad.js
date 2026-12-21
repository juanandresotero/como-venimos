/* La ficha de una propiedad de la cartera.

   Arriba lo que ya dio de plata, porque una propiedad de alquiler que rota puede rendir
   mas que una venta y en el Excel eso no se veia. Despues la linea de tiempo, y al final
   lo que hay que completar a mano. */

import {
  estadoVisible, nombreEstado, lineaDeTiempo, diasEnCartera,
  negociosDe, rendimiento, DESENLACES,
  PRECIO_NEGOCIADO_VISIBLE, etiquetaDelPrecioNegociado,
} from "../lib/cartera.js";
import { ORIGENES, QUE_PASO_DESPUES } from "../lib/catalogos.js";
import { negocioAnteriorSinContestar } from "../lib/cruce.js";
import { loQueFalta, botonGuardarCambios } from "./guardar-cambios.js";

/* Un valor cargado que no este en la lista se conserva como opcion, en vez de dejar el
   desplegable vacio como si faltara el dato. */
function opcionesCon(lista, actual) {
  const opciones = lista.map((v) => (Array.isArray(v) ? v : [v, v]));
  if (actual && !opciones.some(([v]) => String(v) === String(actual))) {
    opciones.unshift([actual, actual]);
  }
  return opciones;
}
import { editarPropiedad, editarNegocio, confirmarFechaDelRobot } from "../lib/guardado.js";
import {
  plata, plataUSD, fechaCorta, escapar, fechaRazonable, numeroDesde,
  formatearMientrasEscribe,
} from "../lib/formato.js";

const html = (c, ...v) => c.reduce((t, x, i) => t + x + (v[i] ?? ""), "");

function nodo(marca) {
  const molde = document.createElement("template");
  molde.innerHTML = marca.trim();
  return molde.content;
}

export function dibujarPropiedad(estado) {
  const p = (estado.datos.cartera || {})[estado.foco];
  if (!p) {
    const vacio = document.createDocumentFragment();
    vacio.append(nodo(html`<p class="pronto">No se encontró esa propiedad.</p>`));
    return vacio;
  }

  const trozo = document.createDocumentFragment();
  const filtro = { entity_id: p.entity_id };
  trozo.append(cabecera(p, estado));
  trozo.append(loQueFalta(estado, filtro));
  trozo.append(acciones(p, estado));
  trozo.append(plataQueDio(p, estado));
  trozo.append(datosDelRobot(p));
  trozo.append(tiempo(p));
  trozo.append(campos(p, estado));
  trozo.append(botonGuardarCambios(estado, filtro));
  return trozo;
}

function cabecera(p, estado) {
  const clave = estadoVisible(p);
  const dias = diasEnCartera(p, estado.hoy);
  const marca = nodo(html`
    <section style="margin-bottom:14px">
      <button class="boton" id="volver" style="padding:8px 13px;font-size:13px">‹ Cartera</button>
      <p class="etiqueta" style="margin-top:14px">
        ${escapar(p.operacion || "")} · ${escapar(p.tipo || "")} · ${escapar(p.internal_id || "")}
      </p>
      <h1 class="titulo" style="font-size:24px;margin-top:4px">
        ${escapar(p.direccion || p.titulo || "Sin dirección")}
      </h1>
      <p class="apunte">
        ${escapar(p.barrio || "sin barrio")} ·
        <span class="chip-estado">${nombreEstado(clave)}</span>
        ${dias !== null ? ` · ${dias} días ${p.activa ? "en tu cartera" : "estuvo en tu cartera"}` : ""}
      </p>
      <p class="cifra cifra-grande" style="margin-top:12px">${plataUSD(p.precio)}</p>
    </section>
  `);
  marca.getElementById("volver").addEventListener("click", () => estado.irA("cartera"));
  return marca;
}

/* Desde acá NO se crean negocios.

   Había un botón "Cargar un negocio de acá" que creaba uno nuevo siempre, aunque la
   propiedad ya tuviera el suyo: así se armó un duplicado sobre Flammarión sin que nadie
   se diera cuenta. Los negocios se cargan en Negocios → + Nuevo, donde se elige qué tipo
   es, y desde la ficha se engancha la propiedad.

   Lo que sí se hace acá es ENTRAR al negocio que ya existe, que es lo que uno quiere el
   99% de las veces. */
function acciones(p, estado) {
  const abiertos = negociosDe(estado.datos.negocios, p.entity_id)
    .filter((n) => n.estado !== "cerrado");
  const enCurso = abiertos[0] || null;

  const marca = nodo(html`
    <section class="tarjeta">
      ${enCurso
        ? ""
        : html`<p class="apunte" style="margin:0 0 10px">
             Todavía no tiene un negocio cargado. Se carga desde <strong>Negocios → + Nuevo</strong>
             y ahí se engancha a esta propiedad.
           </p>`}
      <div class="botonera" style="margin-top:0">
        ${enCurso
          ? html`<button class="boton boton-primario" id="seguir-negocio">Editar su negocio</button>`
          : ""}
        ${p.operacion === "venta"
          ? html`<button class="boton" id="calcular-renta">Calcular su renta</button>`
          : ""}
        ${p.link ? html`<a class="boton" href="${escapar(p.link)}" target="_blank" rel="noopener">Ver en RE/MAX</a>` : ""}
      </div>
    </section>
  `);

  const seguir = marca.getElementById("seguir-negocio");
  if (seguir) seguir.addEventListener("click", () => estado.irA("ficha", enCurso.id));

  const renta = marca.getElementById("calcular-renta");
  if (renta) {
    renta.addEventListener("click", () => {
      estado.precargaRenta = {
        precio: p.precio,
        titulo: p.direccion || p.titulo || "",
      };
      estado.irA("renta");
    });
  }
  return marca;
}

function plataQueDio(p, estado) {
  const r = rendimiento(estado.datos.negocios, p.entity_id);
  if (!r.negocios) {
    return nodo(html`
      <section class="tarjeta">
        <h2 class="titulo" style="font-size:17px;margin-bottom:6px">Todavía no dio plata</h2>
        <p class="apunte">
          Cuando tenga un negocio cargado, acá vas a ver cuánto dio en total. Una propiedad
          de alquiler que rota puede rendir más que una venta.
        </p>
      </section>
    `);
  }

  const lista = negociosDe(estado.datos.negocios, p.entity_id);
  const anio = Number(estado.hoy.slice(0, 4));
  const marca = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Lo que dio esta propiedad</h2>
        <span class="apunte">${r.negocios} ${r.negocios === 1 ? "negocio" : "negocios"}</span>
      </div>
      <div class="datos">
        <div class="dato"><span class="dato-nombre">Facturado</span><span class="dato-valor">${plata(r.facturacion)}</span></div>
        <div class="dato"><span class="dato-nombre">A tu bolsillo</span><span class="dato-valor">${plataUSD(r.ganancia)}</span></div>
      </div>
      <div class="lista" style="margin-top:12px">
        ${lista.map((n) => html`
          <button class="fila" data-negocio="${escapar(n.id)}">
            <span class="fila-cuerpo">
              <span class="fila-titulo">${escapar(n.tipo_negocio)} · ${fechaCorta(n.fecha_fin, anio)}</span>
              <span class="fila-sub">${n.estado === "cerrado" ? "cobrado" : "en curso"}</span>
            </span>
            <span class="cifra cifra-media">${plata(n.facturacion)}</span>
          </button>`).join("")}
      </div>
    </section>
  `);
  for (const boton of marca.querySelectorAll("[data-negocio]")) {
    boton.addEventListener("click", () => estado.irA("ficha", boton.dataset.negocio));
  }
  return marca;
}

function datosDelRobot(p) {
  const filas = [
    ["Precio", plataUSD(p.precio)],
    ["Gastos comunes", p.gastos_comunes ? `${plata(p.gastos_comunes)} ${p.moneda_gastos || ""}` : "—"],
    ["Dormitorios / baños", `${p.dormitorios ?? "—"} / ${p.banos ?? "—"}`],
    ["Metros cubiertos", p.m2_cubierto ? `${plata(p.m2_cubierto)} m²` : "—"],
    ["Metros de terreno", p.m2_terreno ? `${plata(p.m2_terreno)} m²` : "—"],
    ["La vio el robot", `${p.visto_primera_vez || "—"} → ${p.visto_ultima_vez || "—"}`],
  ];
  return nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Lo que trae RE/MAX</h2>
        <span class="apunte">lo carga el robot</span>
      </div>
      <div class="datos">
        ${filas.map(([nombre, valor]) => html`
          <div class="dato"><span class="dato-nombre">${nombre}</span><span class="dato-valor">${escapar(valor)}</span></div>`).join("")}
      </div>
    </section>
  `);
}

function tiempo(p) {
  const hitos = lineaDeTiempo(p);
  if (!hitos.length) return document.createDocumentFragment();
  return nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:14px">Cómo viene</h2>
      <ol class="tiempo">
        ${hitos.map((h) => html`
          <li class="tiempo-hito">
            <span class="tiempo-fecha">${h.fecha}</span>
            <span class="tiempo-titulo">${escapar(h.titulo)}</span>
            ${h.detalle ? html`<span class="tiempo-detalle">${escapar(h.detalle)}</span>` : ""}
          </li>`).join("")}
      </ol>
    </section>
  `);
}

function campos(p, estado) {
  const seccion = nodo(html`
    <section class="tarjeta" style="padding:0;overflow:hidden">
      <div class="campo-fila" style="background:var(--lienzo-2)">
        <label style="font-weight:700;color:var(--tinta)">Lo que cargás vos</label>
      </div>
      <div id="campos-propiedad"></div>
    </section>
  `);
  const contenedor = seccion.getElementById("campos-propiedad");

  const agregar = (clave, etiqueta, tipo, valor, opciones, falta) => {
    const fila = document.createElement("div");
    fila.className = `campo-fila${falta ? " falta" : ""}`;
    const id = `prop-${clave}`;
    fila.innerHTML = html`
      <label for="${id}">${etiqueta}${falta ? " — falta" : ""}</label>
      ${opciones
        ? html`<select class="campo" id="${id}">
             <option value=""></option>
             ${opciones.map(([v, t]) => `<option value="${escapar(v)}"${String(v) === String(valor ?? "") ? " selected" : ""}>${escapar(t)}</option>`).join("")}
           </select>`
        : tipo === "monto"
          ? html`<input class="campo" id="${id}" type="text" inputmode="decimal"
                   value="${valor === null || valor === undefined ? "" : plata(valor)}"
                   placeholder="${escapar(String(Math.round(p.precio || 0)))}">`
          : html`<input class="campo" id="${id}" type="${tipo}" value="${escapar(valor ?? "")}">`}
    `;
    const control = fila.querySelector(".campo");
    if (tipo === "monto") formatearMientrasEscribe(control);
    control.addEventListener("change", () => {
      // El navegador avisa del cambio mientras se tipea el año: no guardar a medio escribir.
      if (tipo === "date" && !fechaRazonable(control.value)) return;
      const cambios = {
        [clave]: tipo === "monto" ? numeroDesde(control.value) : (control.value || null),
      };
      // Si toca la fecha de captacion, deja de ser una estimacion del robot.
      if (clave === "fecha_captacion_real") cambios.fecha_captacion_estimada = false;
      editarPropiedad(estado, p.entity_id, cambios);
      estado.redibujar();
    });
    contenedor.append(fila);
  };

  /* Desde que entra en negociacion hasta que se cierra el negocio.

     Antes se mostraba SOLO en negociacion, y desaparecia al pasar a reservada — o sea
     justo cuando el numero es mas firme y mas caro de tener mal: una reservada es lo mas
     cerca que hay de cobrar, y la proyeccion la calcula sobre este precio (salud.js). Una
     propiedad podia pasar de negociacion a reservada sin que se lo hubieran cargado nunca,
     y ya no habia donde. Despues de cerrada si desaparece: ahi el numero vive en el
     negocio, que es el que manda. */
  if (p.activa && PRECIO_NEGOCIADO_VISIBLE.has(p.estado)) {
    agregar("precio_negociacion", etiquetaDelPrecioNegociado(p.estado), "monto",
      p.precio_negociacion, null, !p.precio_negociacion);
  }

  agregar("fecha_captacion_real", "Cuándo la captaste de verdad", "date",
    p.fecha_captacion_real, null, p.fecha_captacion_estimada);

  /* La fecha del robot es el dia que vio la propiedad por primera vez. Si es la correcta
     (la captaste el mismo dia que aparecio), no hay nada que cambiar: se confirma de un toque.
     Antes el rojo solo se iba si ponias OTRA fecha. */
  if (p.fecha_captacion_estimada && p.fecha_captacion_real) {
    const confirmar = document.createElement("div");
    confirmar.className = "campo-fila";
    confirmar.innerHTML = html`
      <p class="apunte" style="margin:0 0 8px">El robot la vio por primera vez el
        ${fechaCorta(p.fecha_captacion_real, Number(estado.hoy.slice(0, 4)))}.
        ¿Esa es la fecha en que la captaste?</p>
      <div class="botonera" style="margin-top:0">
        <button class="boton boton-chico boton-primario" id="fecha-ok">Sí, está bien</button>
      </div>
    `;
    confirmar.querySelector("#fecha-ok").addEventListener("click", () => {
      confirmarFechaDelRobot(estado, p.entity_id);
      estado.redibujar();
    });
    contenedor.append(confirmar);
  }
  /* Se llama IGUAL que en la ficha del negocio a proposito: es el mismo dato, visto
     desde otra pantalla. Con dos nombres distintos parecian dos cosas. */
  agregar("origen_captacion", "Cómo llegó", null, p.origen_captacion,
    opcionesCon(ORIGENES, p.origen_captacion), !p.origen_captacion);
  if (!p.activa) {
    agregar("desenlace_confirmado", "Qué pasó al final", null, p.desenlace_confirmado,
      DESENLACES, !p.desenlace_confirmado);
  }
  /* "¿QUE PASO CON EL NEGOCIO ANTERIOR?" Esta direccion ya tuvo un negocio cerrado y la
     publicacion de ahora es otro negocio. Se marca en rojo mientras falte. La respuesta se
     guarda en el negocio VIEJO (`que_paso_despues`); el nuevo nace aparte, como siempre. */
  const sinContestar = negocioAnteriorSinContestar(p, estado.datos.negocios, estado.datos.cartera);
  const contestado = (estado.datos.negocios || [])
    .find((n) => (n.que_paso_despues || {}).propiedad === p.entity_id);
  const deAntes = sinContestar || contestado;
  if (deAntes) {
    const fila = document.createElement("div");
    fila.className = `campo-fila${sinContestar ? " falta" : ""}`;
    fila.innerHTML = html`
      <label for="prop-que-paso">Esta dirección ya tuvo un negocio cerrado
        (${escapar(deAntes.direccion || "sin dirección")}, ${escapar(deAntes.fecha_fin || "")}).
        ¿Qué pasó?${sinContestar ? " — falta" : ""}</label>
      <select class="campo" id="prop-que-paso">
        <option value=""></option>
        ${QUE_PASO_DESPUES.map(([v, t]) => `<option value="${escapar(v)}"${
          v === (deAntes.que_paso_despues || {}).motivo ? " selected" : ""}>${escapar(t)}</option>`).join("")}
      </select>
    `;
    fila.querySelector("select").addEventListener("change", (evento) => {
      if (!evento.target.value) return;
      editarNegocio(estado, deAntes.id, {
        que_paso_despues: { motivo: evento.target.value, propiedad: p.entity_id, fecha: estado.hoy },
      });
      estado.redibujar();
    });
    contenedor.append(fila);
  }

  agregar("notas", "Notas", "text", p.notas);

  // La proyeccion se apaga sola cuando el robot sospecha que es la misma propiedad
  // publicada dos veces. La ultima palabra es del usuario.
  const conmutador = document.createElement("div");
  conmutador.className = "campo-fila";
  conmutador.innerHTML = html`
    <label>Entra en la proyección de Salud</label>
    <div class="botonera" style="margin-top:4px">
      <button class="filtro ${p.usar_en_proyeccion === false ? "" : "prendido"}" data-usar="si">Sí</button>
      <button class="filtro ${p.usar_en_proyeccion === false ? "prendido" : ""}" data-usar="no">No</button>
    </div>
    ${p.posible_duplicado_de
      ? html`<p class="apunte" style="margin-top:8px">
           El robot la marcó como posible copia de otra publicación tuya. Si no lo es,
           volvé a prenderla.</p>`
      : ""}
  `;
  for (const boton of conmutador.querySelectorAll("[data-usar]")) {
    boton.addEventListener("click", () => {
      editarPropiedad(estado, p.entity_id, { usar_en_proyeccion: boton.dataset.usar === "si" });
      estado.redibujar();
    });
  }
  contenedor.append(conmutador);

  return seccion;
}
