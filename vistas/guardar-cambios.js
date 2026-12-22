/* Lo que comparten la ficha de un negocio y la de una propiedad: lo que falta, en rojo, y el
   botón "Guardar cambios", siempre abajo.

   Lo pidió Juan (2026-12-21): el aviso de Hoy va en rojo; al tocarlo se abre la ficha y ahí
   está en rojo lo que hay que cambiar; la ficha SIEMPRE tiene "Guardar cambios", que sube todo
   a GitHub. Si guarda dejando algo rojo sin tocar, pregunta "¿estás seguro?", y con un sí eso
   queda como está y el aviso se va (`dejarComoEstan`). */

import { bandeja, lineasDe, sinAtender } from "../lib/pendientes.js";
import { dejarComoEstan, editarPropiedad, hayCambios, SE_DAN_POR_VISTOS_AL_GUARDAR } from "../lib/guardado.js";
import { ORIGENES } from "../lib/catalogos.js";
import { etiquetaDelPrecioNegociado } from "../lib/cartera.js";
import { plata, escapar, numeroDesde, formatearMientrasEscribe } from "../lib/formato.js";

const html = (c, ...v) => c.reduce((t, x, i) => t + x + (v[i] ?? ""), "");

function nodo(marca) {
  const molde = document.createElement("template");
  molde.innerHTML = marca.trim();
  return molde.content;
}

/* Las líneas de la bandeja que le tocan a esta ficha, calculadas con lo que hay AHORA: lo que
   se acaba de cargar ya no aparece. */
export function lineasDeLaFicha(estado, filtro) {
  const d = estado.datos;
  const eventos = sinAtender(d.eventos, d.mis_datos, d.cartera);
  return lineasDe(bandeja(d.negocios, eventos, estado.hoy, d.cartera), filtro);
}

const nombreDe = (linea) => String(linea.grupo || "").replace(/[.:—\s]+$/, "");

/* El recuadro de arriba: lo mismo que decía el aviso de Hoy, en el mismo rojo. */
export function loQueFalta(estado, filtro) {
  const lineas = lineasDeLaFicha(estado, filtro);
  if (!lineas.length) return document.createDocumentFragment();
  const rojo = lineas.some((l) => l.urgente);
  const marca = nodo(html`
    <section class="aviso-propiedad ${rojo ? "urgente" : ""}" style="margin-bottom:14px">
      <p class="aviso-titulo">${rojo ? "Lo que hay que cambiar" : "Para mirar"}</p>
      <ul class="aviso-lineas"></ul>
    </section>
  `);
  const lista = marca.querySelector(".aviso-lineas");
  for (const linea of lineas) {
    const li = document.createElement("li");
    li.className = `aviso-linea ${linea.urgente ? "pide" : "informa"}`;
    li.innerHTML = html`<p class="aviso-linea-texto"><strong>${escapar(nombreDe(linea))}.</strong>
      ${escapar(linea.detalle || "")}</p>`;
    lista.append(li);
  }
  return marca;
}

/* EN LA FICHA DE UN NEGOCIO, LO QUE FALTA DE SU PROPIEDAD. El precio al que se cierra una
   reservada y el origen de la captación son datos de la propiedad, no del negocio: antes
   había que ir a otra pantalla a cargarlos. Ahora están acá, en rojo, mientras falten. */
export function datosDeLaPropiedad(estado, entityId) {
  const trozo = document.createDocumentFragment();
  const p = (estado.datos.cartera || {})[entityId];
  if (!p) return trozo;
  const claves = new Set(lineasDeLaFicha(estado, { entity_id: entityId }).map((l) => l.clave));
  const pidePrecio = claves.has("falta_precio_negociacion");
  const pideOrigen = ["alta", "carga_inicial", "origen_sin_clasificar"].some((c) => claves.has(c));
  if (!pidePrecio && !pideOrigen) return trozo;

  const seccion = nodo(html`
    <section class="tarjeta" style="padding:0;overflow:hidden">
      <div class="campo-fila" style="background:var(--lienzo-2)">
        <label style="font-weight:700;color:var(--tinta)">De la propiedad</label>
      </div>
      <div class="datos-propiedad"></div>
    </section>
  `);
  const contenedor = seccion.querySelector(".datos-propiedad");

  if (pidePrecio) {
    const fila = nodo(html`
      <div class="campo-fila falta">
        <label for="ficha-precio-negociado">${escapar(etiquetaDelPrecioNegociado(p.estado))} — falta</label>
        <input class="campo" id="ficha-precio-negociado" type="text" inputmode="decimal"
          placeholder="${escapar(plata(p.precio || 0))}">
      </div>
    `);
    const control = fila.querySelector("input");
    formatearMientrasEscribe(control);
    control.addEventListener("change", () => {
      const precio = numeroDesde(control.value);
      if (!precio) return;
      editarPropiedad(estado, entityId, { precio_negociacion: precio });
      estado.redibujar();
    });
    contenedor.append(fila);
  }

  if (pideOrigen) {
    const fila = nodo(html`
      <div class="campo-fila falta">
        <label for="ficha-origen-propiedad">Cómo llegó — falta</label>
        <select class="campo" id="ficha-origen-propiedad">
          <option value=""></option>
          ${ORIGENES.map((o) => {
            const [v, t] = Array.isArray(o) ? o : [o, o];
            return `<option value="${escapar(v)}">${escapar(t)}</option>`;
          }).join("")}
        </select>
      </div>
    `);
    fila.querySelector("select").addEventListener("change", (evento) => {
      if (!evento.target.value) return;
      editarPropiedad(estado, entityId, { origen_captacion: evento.target.value });
      estado.redibujar();
    });
    contenedor.append(fila);
  }

  trozo.append(seccion);
  return trozo;
}

/* EL BOTÓN. Siempre está, haya o no cambios: Juan quiere saber dónde se guarda sin buscarlo. */
export function botonGuardarCambios(estado, filtro) {
  const marca = nodo(html`
    <div class="guardar-ficha">
      <p class="apunte guardar-ficha-mensaje" hidden></p>
      <button class="boton boton-primario guardar-ficha-boton" type="button">Guardar cambios</button>
    </div>
  `);
  const boton = marca.querySelector(".guardar-ficha-boton");
  const mensaje = marca.querySelector(".guardar-ficha-mensaje");
  const decir = (texto) => { mensaje.textContent = texto; mensaje.hidden = false; };

  boton.addEventListener("click", async () => {
    const lineas = lineasDeLaFicha(estado, filtro);
    const rojas = lineas.filter((l) => l.urgente);
    if (rojas.length) {
      const lista = rojas.map((l) => `• ${nombreDe(l)}`).join("\n");
      const seguro = window.confirm(
        `Esto no lo cambiaste y queda como está:\n\n${lista}\n\n¿Estás seguro?`);
      if (!seguro) return;
      dejarComoEstan(estado, rojas);
    }
    dejarComoEstan(estado, lineas.filter((l) => !l.urgente && SE_DAN_POR_VISTOS_AL_GUARDAR.has(l.clave)));
    if (!hayCambios(estado)) {
      decir("No hay cambios para guardar.");
      return;
    }
    boton.disabled = true;
    boton.textContent = "Guardando…";
    await estado.guardar();
    estado.redibujar();
  });
  return marca;
}
