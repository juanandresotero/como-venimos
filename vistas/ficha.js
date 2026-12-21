/* La ficha de un negocio, editable.

   Los campos que faltan se pintan en rojo, para que se vea de un golpe que hay que
   completar. Cada cambio se aplica al instante y queda en la cola para subir. */

import {
  editarNegocio, editarPropiedad, borrarNegocio, confirmarFechaDelRobot,
} from "../lib/guardado.js";
import { PIDEN_VISTO_BUENO } from "../lib/motor.js";
import { loQueFalta, datosDeLaPropiedad, botonGuardarCambios } from "./guardar-cambios.js";
import {
  plata, plataUSD, escapar, fechaRazonable, numeroDesde, formatearMientrasEscribe,
} from "../lib/formato.js";
import {
  esBusqueda, puntasSegunAgentes, momentoDeLaPropiedad, nombrePropio, estaCaido, CAIDO,
  esReferidaMia,
} from "../lib/motor.js";
import {
  AGENTES, AGENTES_QUE_LLEVAN_NOMBRE, ORIGENES, EXPLICACION_ORIGEN,
  MARCAS, marcaActual, admiteMarcas, TIPOS_NEGOCIO, regimenDe,
} from "../lib/catalogos.js";
import { ROLES, enlaceWhatsapp, hayPicker, elegirContacto } from "../lib/contactos.js";
import { sugerencias } from "../lib/cruce.js";
import { cotizacionVigente } from "../lib/cambio.js";
import { slugDelEnlace } from "../lib/enlace-remax.js";
import {
  oficinasParaElegir, agentesParaElegir, nombreDeAgente, miId, EXTERIOR,
} from "../lib/colegas.js";

const redondear = (x) => (x ? Math.round(x * 100) / 100 : null);

/* Un negocio cobrado en pesos: la app lo cuenta en dólares y hay que decirlo, si no el
   "a tu bolsillo USD 897" de un alquiler de 40.000 pesos se lee como un error. */
/* Una suplencia con el monto escrito a mano no tiene "comisión total" ni "facturación": las
   dos son cero por definición, y dos ceros arriba del único número que importa se leen como
   un error de la app. */
const montoEscrito = (n) =>
  n.es_suplencia && n.cobrado_suplencia !== null && n.cobrado_suplencia !== undefined;

/* El precio al que la propiedad está publicada, al lado del de cierre. Es sólo para mirar: lo
   escribe el robot leyendo el portal y no se toca a mano.

   Sirve para dos cosas: entender de un vistazo cuál es cuál, y ver cuánto bajaste para
   cerrar. */
function elPrecioPublicado(n, estado) {
  const propiedad = (estado.datos.cartera || {})[n.entity_id_cartera];
  const publicado = (propiedad || {}).precio;
  if (!publicado) return document.createDocumentFragment();

  const moneda = propiedad.moneda === "UYU" ? "$" : "USD";
  /* El numero ya viene calculado y guardado en el negocio: es un dato, no una cuenta de
     pantalla. Asi el mismo numero que se ve aca es el que sale en la planilla. */
  const baja = n.baja_sobre_publicado;
  /* Los pesos salen de los PRECIOS, no del porcentaje: el porcentaje está redondeado a cuatro
     decimales y multiplicarlo de vuelta daba "14.999 abajo" donde son 15.000 redondos. */
  const cuanto = baja ? Math.abs(Math.round(publicado - Number(n.precio_operacion))) : 0;
  return nodo(html`
    <p class="apunte" style="margin:-6px 0 0;padding:0 16px 12px">
      Publicada en <strong>${moneda} ${escapar(Math.round(publicado).toLocaleString("es-UY"))}</strong>${
        baja
          ? html` · ${baja > 0 ? "cerrás" : "cerrás"}
            <strong>${escapar(cuanto.toLocaleString("es-UY"))}</strong>
            ${baja > 0 ? "abajo" : "arriba"}, un
            <strong>${escapar(String(Math.abs(baja * 100).toFixed(1)).replace(".", ","))}%</strong>`
          : ""}. Ese lo escribe el robot leyendo RE/MAX.
    </p>`);
}

const enPesosEsto = (n) => n.moneda === "UYU" && Number(n.tipo_cambio) > 0 && Number(n.ganancia) > 0;

const html = (c, ...v) => c.reduce((t, x, i) => t + x + (v[i] ?? ""), "");

function nodo(marca) {
  const molde = document.createElement("template");
  molde.innerHTML = marca.trim();
  return molde.content;
}

/* Los valores del Excel no son sólo estos tres, así que el que ya está cargado se
   conserva como opción en vez de perderse al abrir el desplegable. */
function opcionesCon(lista, actual) {
  const opciones = lista.map((v) => (Array.isArray(v) ? v : [v, v]));
  if (actual && !opciones.some(([v]) => String(v) === String(actual))) {
    opciones.unshift([actual, actual]);
  }
  return opciones;
}

const TIPOS = Object.fromEntries(TIPOS_NEGOCIO);

export function dibujarFicha(estado) {
  const n = (estado.datos.negocios || []).find((x) => x.id === estado.foco);
  if (!n) {
    const vacio = document.createDocumentFragment();
    vacio.append(nodo(html`<p class="pronto">No se encontró ese negocio.</p>`));
    return vacio;
  }

  const falta = new Set((n.avisos || []).map((a) => a.tipo));
  const trozo = document.createDocumentFragment();

  trozo.append(nodo(html`
    <section style="margin-bottom:14px">
      <button class="boton" id="volver" style="padding:8px 13px;font-size:13px">‹ Negocios</button>
      <p class="etiqueta" style="margin-top:14px">${escapar(TIPOS[n.tipo_negocio] || n.tipo_negocio)} · ${escapar(n.id)}${
        /* Que se sepa que este no lo cargó él. Un negocio que aparece de la nada sin decir de
           dónde salió se lee como un error de la app, no como una ayuda. */
        n.nacio_solo ? " · lo abrí yo" : ""}</p>
      <h1 class="titulo" style="font-size:24px;margin-top:4px">${escapar(n.direccion || "Sin dirección")}</h1>
      <p class="apunte">${escapar(n.barrio || "sin barrio")}</p>
    </section>

    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">La plata</h2>
        <span class="apunte">${n.recalculado ? "recalculado" : "viene del Excel"}</span>
      </div>
      <div class="datos">
        ${montoEscrito(n)
          ? ""
          : html`<div class="dato"><span class="dato-nombre">Comisión total (BASE)</span><span class="dato-valor">${plata(n.base)}</span></div>
        <div class="dato"><span class="dato-nombre">Facturación RE/MAX</span><span class="dato-valor">${plataUSD(n.facturacion)}</span></div>`}
        <div class="dato"><span class="dato-nombre">A tu bolsillo</span><span class="dato-valor">${plataUSD(n.ganancia)}</span></div>
      </div>
      ${enPesosEsto(n)
        ? html`<p class="apunte" style="margin-top:10px">
            Cobrado en pesos: a tu bolsillo entran <strong>$ ${escapar(
              Math.round(n.ganancia * n.tipo_cambio).toLocaleString("es-UY"))}</strong>.
            Acá se cuenta en dólares porque así te mide RE/MAX, al cambio de
            ${escapar(String(n.tipo_cambio).replace(".", ","))}.
          </p>`
        : ""}
      <p class="apunte" style="margin-top:12px">${escapar(explicarRegimen(n))}</p>
    </section>
  `));

  /* Lo que el aviso de Hoy decía en rojo, en el mismo rojo, y lo que falta de su propiedad
     (precio al que se cierra, origen) para cargarlo sin salir de acá. */
  const filtro = { negocio_id: n.id, entity_id: n.entity_id_cartera || null };
  trozo.append(loQueFalta(estado, filtro));
  if (n.entity_id_cartera) trozo.append(datosDeLaPropiedad(estado, n.entity_id_cartera));

  /* Lo que espera el visto bueno va arriba de todo, con el botón para darlo. Si está ese
     cartel no se pone además el de "está caído": dicen lo mismo y uno ya lo explica. */
  const pideVisto = [...falta].find((tipo) => PIDEN_VISTO_BUENO[tipo]);
  if (pideVisto) trozo.append(paraElVistoBueno(n, pideVisto, estado));
  else if (estaCaido(n)) trozo.append(cartelDeCaido(n, estado));
  if (falta.has("cerrar_negocio")) trozo.append(comoTermino(n, estado));
  if (falta.has("comision_absurda")) trozo.append(plataAcordada(n, estado));
  if (falta.has("revisar_puntas")) trozo.append(confirmarPuntas(n, estado));
  trozo.append(campos(n, falta, estado));
  /* 10) EN UNA SUPLENCIA NO SE BUSCA LA PROPIEDAD EN TU CARTERA: si estás cubriendo a
     alguien, esa propiedad justamente NO es tuya. */
  if (!esSuplencia(n)) trozo.append(propiedadVinculada(n, estado));
  trozo.append(gente(n, estado));
  trozo.append(avisos(n));
  if (!estaCaido(n)) trozo.append(fichaCompleta(n, estado));
  /* Con la pregunta de si se vendió pendiente, el recuadro rojo ya tiene su "Se cayó": un
     segundo botón igual más abajo era decir lo mismo dos veces. */
  if (n.estado !== "cerrado" && !falta.has("cerrar_negocio")) trozo.append(seCayo(n, estado));
  if (n.manual) trozo.append(borrar(n, estado));
  trozo.append(botonGuardarCambios(estado, filtro));

  trozo.getElementById("volver").addEventListener("click", () => estado.irA("negocios"));
  return trozo;
}

/* Un negocio puede colgar de una propiedad de la cartera. Los importados del Excel no
   cuelgan de ninguna y esta bien: son de antes de que existiera el robot. */
function propiedadVinculada(n, estado) {
  const cartera = estado.datos.cartera || {};
  const propuestas = sugerencias(n, cartera);

  const marca = nodo(html`
    <section class="tarjeta" style="padding:0;overflow:hidden">
      ${propuestas.length
        ? html`<div class="campo-fila falta">
             <label>¿Es una propiedad de tu cartera?</label>
             <p class="apunte" style="margin:2px 0 8px">
               Si lo es, dejo de pedirte las fechas que todavía no existen.
             </p>
             <div class="botonera" style="margin-top:0">
               ${propuestas.slice(0, 3).map((x) => html`
                 <button class="boton boton-primario" data-enganchar="${escapar(x.propiedad.entity_id)}"
                         style="padding:9px 14px;font-size:13px">
                   Sí, es ${escapar(x.propiedad.direccion || x.propiedad.titulo)}
                 </button>`).join("")}
               <button class="filtro" id="no-es-ninguna">No es ninguna</button>
             </div>
           </div>`
        : ""}
      <div class="campo-fila">
        <label for="campo-propiedad">Propiedad de tu cartera</label>
        <select class="campo" id="campo-propiedad">
          <option value="">Ninguna — no está en la cartera</option>
          ${Object.values(cartera)
            .sort((a, b) => (a.direccion || "").localeCompare(b.direccion || ""))
            .map((p) => `<option value="${escapar(p.entity_id)}"${p.entity_id === n.entity_id_cartera ? " selected" : ""}>${
              escapar(p.direccion || p.titulo || p.entity_id)}${p.activa ? "" : " (archivada)"}</option>`)
            .join("")}
        </select>
        ${n.entity_id_cartera && cartera[n.entity_id_cartera]
          ? html`<div class="botonera" style="margin-top:6px">
               <button class="filtro" id="ver-propiedad">Ver la propiedad</button>
             </div>`
          : ""}
      </div>
    </section>
  `);

  /* AL ENGANCHAR UNA PROPIEDAD, LA MONEDA SALE DEL PORTAL. Es la regla de siempre: si RE/MAX
     dice en qué moneda está publicada, la app no tiene por qué adivinarlo ni preguntarlo. */
  const conLaMonedaDelPortal = (entityId) => {
    const p = (estado.datos.cartera || {})[entityId] || {};
    return p.moneda === "UYU" || p.moneda === "USD"
      ? { entity_id_cartera: entityId, moneda: p.moneda }
      : { entity_id_cartera: entityId };
  };

  marca.getElementById("campo-propiedad").addEventListener("change", (evento) => {
    editarNegocio(estado, n.id, evento.target.value
      ? conLaMonedaDelPortal(evento.target.value)
      : { entity_id_cartera: null });
    estado.redibujar();
  });
  for (const boton of marca.querySelectorAll("[data-enganchar]")) {
    boton.addEventListener("click", () => {
      editarNegocio(estado, n.id, conLaMonedaDelPortal(boton.dataset.enganchar));
      estado.redibujar();
    });
  }
  // "No es ninguna" se anota, si no la sugerencia volvería a aparecer en cada arranque.
  const ninguna = marca.getElementById("no-es-ninguna");
  if (ninguna) {
    ninguna.addEventListener("click", () => {
      editarNegocio(estado, n.id, { sin_propiedad_en_cartera: true });
      estado.redibujar();
    });
  }

  const ver = marca.getElementById("ver-propiedad");
  if (ver) ver.addEventListener("click", () => estado.irA("propiedad", n.entity_id_cartera));
  return marca;
}

/* La gente del negocio (§7.6). Con el tiempo esto arma solo su BDR: la lista de quienes
   ya operaron con el, que es el canal que mas ganancia le da. */
function gente(n, estado) {
  const seccion = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Los clientes</h2>
        <span class="apunte">${hayPicker() ? "desde tu agenda" : "con WhatsApp"}</span>
      </div>
      <div id="roles"></div>
    </section>
  `);
  const contenedor = seccion.getElementById("roles");

  /* CADA TIPO DE NEGOCIO TIENE SUS CLIENTES, y los demás no existen.

     En una SUPLENCIA sólo hay uno: el que fue a ver la propiedad. El que vende es cliente del
     colega al que cubriste, y no referiste a nadie.
     En una REFERIDA, el que te llamó a vos: ni el vendedor ni el comprador son tuyos.
     En una BÚSQUEDA, el comprador. */
  const soloEstos = esSuplencia(n)
    ? ["cliente_comprador"]
    : n.yo_referi
      ? ["cliente_referido"]
      : esBusqueda(n, estado.datos.ajustes)
        ? ["cliente_comprador"]
        : ["cliente_vendedor", "cliente_comprador"];

  for (const [clave, etiqueta] of ROLES.filter(([c]) => soloEstos.includes(c))) {
    const persona = n[clave] || {};
    const url = enlaceWhatsapp(persona.telefono);
    const bloque = document.createElement("div");
    bloque.className = "persona";
    bloque.innerHTML = html`
      <label class="etiqueta" for="nombre-${clave}">${etiqueta}</label>
      <div class="persona-campos">
        <input class="campo" id="nombre-${clave}" type="text" placeholder="Nombre"
               value="${escapar(persona.nombre || "")}">
        <input class="campo" id="tel-${clave}" type="tel" inputmode="tel" placeholder="Teléfono"
               value="${escapar(persona.telefono || "")}">
      </div>
      <div class="botonera" style="margin-top:6px">
        ${hayPicker() ? html`<button class="filtro" data-agenda="${clave}">Elegir de la agenda</button>` : ""}
        ${url ? html`<a class="filtro" href="${url}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
      </div>
    `;

    const guardar = () => {
      const nombre = bloque.querySelector(`#nombre-${clave}`).value.trim();
      const telefono = bloque.querySelector(`#tel-${clave}`).value.trim();
      editarNegocio(estado, n.id, {
        [clave]: nombre || telefono ? { nombre, telefono } : null,
      });
      estado.redibujar();
    };
    bloque.querySelector(`#nombre-${clave}`).addEventListener("change", guardar);
    bloque.querySelector(`#tel-${clave}`).addEventListener("change", guardar);

    const agenda = bloque.querySelector("[data-agenda]");
    if (agenda) {
      agenda.addEventListener("click", async () => {
        const elegido = await elegirContacto();
        if (!elegido) return;
        editarNegocio(estado, n.id, { [clave]: elegido });
        estado.redibujar();
      });
    }
    contenedor.append(bloque);
  }
  return seccion;
}

function borrar(n, estado) {
  const seccion = nodo(html`
    <section class="tarjeta">
      <p class="apunte" style="margin-bottom:12px">
        ${n.nacio_solo
          ? "Este negocio lo abrí yo al ver que la propiedad avanzó en RE/MAX. "
            + "Si no corresponde, borralo: no lo vuelvo a crear."
          : "Este negocio lo cargaste a mano. Si lo creaste sin querer, lo podés borrar."}
      </p>
      <button class="boton boton-borrar" id="borrar-negocio">Borrar este negocio</button>
    </section>
  `);
  const boton = seccion.getElementById("borrar-negocio");
  boton.addEventListener("click", () => {
    if (boton.dataset.seguro !== "si") {
      boton.dataset.seguro = "si";
      boton.textContent = "Tocá otra vez para borrarlo de verdad";
      return;
    }
    borrarNegocio(estado, n.id);
    estado.irA("negocios");
  });
  return seccion;
}

/* Cada tipo de negocio necesita cosas distintas, y mostrar todo siempre llenaba la ficha de
   preguntas sin respuesta posible. Juan lo vio mirando UNA suplencia: le pedia cuando se
   publico (no importa), como llego (no llego a el), si era una suplencia (ya lo habia
   elegido), la propiedad de su cartera (si cubre, no es suya) y el cliente que referio (no
   referio nada). */
const esSuplencia = (n) => Boolean((n || {}).es_suplencia);

/* DE DONDE SALE CADA FECHA. Si el robot la ve en el portal, el motor la repone sola en el
   proximo repaso: borrarla no sirve de nada y el ✕ no tiene que aparecer. Juan ya se habia
   encontrado con eso —borro la fecha de negociacion de un negocio y la app se la volvio a
   poner— y un boton que parece borrar y no borra es peor que no tenerlo.

   La de la FIRMA no la repone nadie, y es justo la que importa: es la que decide si el
   negocio esta cobrado o sigue reservado. */
const LA_REPONE_EL_PORTAL = {
  fecha_inicio: (p) => Boolean(p.fecha_captacion_real || p.visto_primera_vez),
  fecha_negociacion: (p) => Boolean(p.fecha_negociacion),
  fecha_boleto: (p) => Boolean(p.fecha_reservada),
};

function campos(n, falta, estado) {
  const suPropiedad = (estado.datos.cartera || {})[n.entity_id_cartera] || null;
  const seRepone = (clave) => {
    const mira = LA_REPONE_EL_PORTAL[clave];
    return Boolean(mira && suPropiedad && !estaCaido(n) && mira(suPropiedad));
  };
  const seccion = nodo(html`
    <section class="tarjeta" style="padding:0;overflow:hidden">
      <div class="datos" id="campos"></div>
    </section>
  `);
  const contenedor = seccion.getElementById("campos");

  /* `faltaExtra` marca en rojo un campo cuyo aviso no sigue el patrón falta_<clave>.
     `derivar` deja que un campo actualice a otro: cambiar quién puso cada lado recalcula
     las puntas, que son las que deciden la plata. */
  const agregar = (clave, etiqueta, tipo, valor, opciones, faltaExtra, derivar, saltearSiVacio) => {
    // Un campo que este tipo de negocio no necesita igual se muestra si YA trae algo cargado:
    // asi los negocios viejos del Excel se pueden seguir viendo y corrigiendo.
    if (saltearSiVacio && (valor === null || valor === undefined || valor === "")) return;
    const faltaEste = faltaExtra || falta.has(`falta_${clave}`) || falta.has(`sin_${clave}`);
    const fila = document.createElement("div");
    fila.className = `campo-fila${faltaEste ? " falta" : ""}`;
    const id = `campo-${clave}`;
    // Los montos van en un campo de texto para poder mostrarlos con los puntos de miles:
    // un <input type="number"> no los admite y 100000 se lee peor que 100.000.
    const esMoneda = tipo === "moneda";
    fila.innerHTML = html`
      <label for="${id}">${etiqueta}${faltaEste ? " — falta" : ""}</label>
      ${opciones
        ? html`<select class="campo" id="${id}">
             ${opciones.map(([v, t]) => `<option value="${escapar(v)}"${String(v) === String(valor ?? "") ? " selected" : ""}>${escapar(t)}</option>`).join("")}
           </select>`
        : esMoneda
          ? html`<input class="campo" id="${id}" type="text" inputmode="decimal"
                   value="${escapar(valor === null || valor === undefined ? "" : plata(valor))}">`
          : html`<input class="campo" id="${id}" type="${tipo}" value="${escapar(valor ?? "")}"${tipo === "number" ? ' step="any"' : ""}>`}
    `;
    const control = fila.querySelector(".campo");
    // Los puntos de miles aparecen mientras se escribe, no al saltar de celda.
    if (esMoneda) formatearMientrasEscribe(control);

    /* UNA FECHA SE TIENE QUE PODER BORRAR. El campo ignora el vacío a propósito —si no,
       guardaría a medio escribir mientras se tipea el año— y por eso vaciarlo no hacía nada:
       una fecha puesta por error no salía más. Lo pidió Juan: "que al lado de las fechas se
       pueda borrar las fechas".

       Va al lado del campo y sólo cuando hay algo que borrar. Importa más de lo que parece:
       la fecha de firma es la que decide si un negocio está cobrado o sigue reservado. */
    if (tipo === "date") {
      const caja = document.createElement("div");
      caja.className = "campo-con-borrar";
      control.replaceWith(caja);
      caja.append(control);
      const borrar = document.createElement("button");
      borrar.type = "button";
      borrar.className = "boton boton-chico";
      borrar.textContent = "✕";
      borrar.setAttribute("aria-label", `Borrar ${etiqueta}`);
      borrar.hidden = !valor || seRepone(clave);
      borrar.addEventListener("click", () => {
        editarNegocio(estado, n.id, { [clave]: null, ...(derivar ? derivar(null) : {}) });
        estado.redibujar();
      });
      caja.append(borrar);
    }

    control.addEventListener("change", () => {
      const crudo = control.value;
      // El navegador avisa del cambio mientras se tipea el año: no guardar a medio escribir.
      // Vacío SÍ se guarda: es "borrala".
      if (tipo === "date" && crudo !== "" && !fechaRazonable(crudo)) return;
      let nuevo;
      if (esMoneda) nuevo = numeroDesde(crudo);
      else if (tipo === "number") nuevo = crudo === "" ? null : Number(crudo);
      else nuevo = crudo || null;
      const extra = derivar ? derivar(nuevo) : {};
      editarNegocio(estado, n.id, { [clave]: nuevo, ...extra });
      estado.redibujar();
    });
    contenedor.append(fila);
  };

  /* Las cuatro fechas del camino de una propiedad: se publica, pasa a negociación, queda
     reservada y se cierra. De 2026 en adelante el robot llena las tres primeras solo,
     porque le hace seguimiento a la cartera todos los días.

     Los alquileres casi nunca pasan por negociación: el campo está, pero se avisa que lo
     normal es que quede vacío. */
  const esAlquiler = n.tipo_negocio !== "venta";

  /* En una BUSQUEDA las dos primeras fechas no se preguntan.

     La propiedad la publicó otro agente: cuándo salió a la venta no lo sabés y no te sirve
     para nada. Y la negociación arrancó el día que cargaste el negocio, que es cuando
     apareció tu comprador — la app ya la puso sola. Los campos siguen apareciendo si
     tienen algo cargado, para poder verlo y corregirlo, pero no se piden en blanco. */
  const busqueda = esBusqueda(n, estado.datos.ajustes);
  const suplencia = esSuplencia(n);
  let paso = 0;
  const fecha = (clave, nombre, valor, saltear) => {
    if (saltear && !valor) return;
    paso += 1;
    agregar(clave, `${paso} · ${nombre}`, "date", valor);
  };

  /* CUANDO SE PUBLICO no se pide en una busqueda ni en una suplencia: el aviso era de otro y
     esa propiedad ni es tuya. Se sigue mostrando si el negocio YA la trae —uno viejo del
     Excel— para poder corregirla. */
  /* CUANDO SE PUBLICO no se pide en una busqueda ni en una suplencia: esa propiedad no es
     tuya y ese dato no lo tenés. Se sigue mostrando si el negocio YA lo trae —uno viejo del
     Excel— para poder corregirlo.

     EN UNA REFERIDA la fecha SÍ importa, pero es OTRA: no cuándo se publicó —la publica el
     colega— sino CUÁNDO SE LA PASASTE. Es la que mide cuánto lleva en manos de otro. */
  fecha("fecha_inicio", esReferidaMia(n) ? "Cuándo se la referiste" : "Cuándo se publicó",
    n.fecha_inicio, busqueda || suplencia);

  /* En una busqueda la fecha de negociacion viene puesta con el dia de la carga, pero
     queda EDITABLE. Estaba como un texto fijo y era un error: si la cargas tarde — te
     acordaste recien cuando quedo reservada — esa fecha esta mal y tenes que poder
     corregirla. Que venga contestada no es lo mismo que no poder cambiarla. */
  /* "CUANDO PASO A NEGOCIACION" ES UN ESTADO DEL PORTAL, y hay dos casos donde no existe:

       - EN UN ALQUILER: va de publicado a reservado y se va. No pasa por negociación.
       - EN UNA SUPLENCIA: el portal es de OTRO agente. Ese estado ni lo ves.

     El renglón igual aparece si el negocio YA trae una fecha —uno viejo del Excel— para
     poder corregirla. */
  if ((!esAlquiler && !suplencia) || n.fecha_negociacion) {
    fecha("fecha_negociacion", "Cuándo pasó a negociación", n.fecha_negociacion);
  }


  /* UN ALQUILER VA: publicado -> reservado -> se va del portal. Sin negociación.

     La RESERVA sí existe —es un estado del portal— lo que no existe es el BOLETO, que es de
     una venta. Y la FIRMA es el día que se va del portal: eso es el cierre, no la reserva.
     Lo corrigió Juan. */
  /* La aclaración "(boleto)" es para ubicar el momento en una venta TUYA, donde el boleto lo
     firmás vos. En una suplencia el boleto es de otro y vos ni lo ves: lo que ves es que la
     propiedad quedó reservada. */
  fecha("fecha_boleto", esAlquiler || suplencia
    ? "Cuándo quedó reservada"
    : "Cuándo quedó reservada (boleto)", n.fecha_boleto);
  fecha("fecha_fin", esAlquiler
    ? "Cuándo se firmó y cobraste"
    : "Cuándo cerró y cobraste", n.fecha_fin);
  agregar("direccion", "Dirección", "text", n.direccion);
  agregar("barrio", "Barrio", "text", n.barrio);
  /* LA MONEDA. Un alquiler en Uruguay casi siempre se cobra en pesos; una VENTA es siempre
     en dólares y ahí ni se pregunta —"excepto venta que no existe la opción pesos", Juan—.

     No es un detalle de presentación: de esto depende en qué caja entra la plata en la cara
     personal. El negocio igual se cuenta en dólares, con el tipo de cambio de abajo. */
  const enPesos = n.moneda === "UYU";
  if (esAlquiler) {
    agregar("moneda", "En qué moneda se cobra", "text", n.moneda || "UYU",
      [["UYU", "Pesos"], ["USD", "Dólares"]],
      false,
      // Al pasar a pesos hay que saber a cuánto está el dólar; al volver, ese dato sobra.
      (valor) => (valor === "UYU"
        // Redondeado: el servicio devuelve 40,134841 y ese sexto decimal en pantalla no
        // agrega nada, sólo hace ilegible el renglón.
        ? { tipo_cambio: n.tipo_cambio || redondear(cotizacionVigente(estado.datos.ajustes).valor) }
        : { tipo_cambio: null }));
  }

  /* EN UNA SUPLENCIA LO UNICO QUE IMPORTA ES CUANTO COBRASTE.

     Cubriste la visita de un colega: no facturás nada por RE/MAX y lo que entra es lo que
     arreglaste con él. Ese número no sale del precio, ni del porcentaje, ni de las puntas
     —lo dijo Juan— así que pedirle esas tres cosas para deducirlo era hacerle una cuenta que
     él ya tiene hecha.

     El precio y el % siguen a la vista si el negocio YA los trae, que es como vinieron las
     suplencias del Excel: ahí el monto sale del 12,5% mientras no escriba uno. */
  if (suplencia) {
    agregar("cobrado_suplencia", `Cuánto cobraste (${enPesos ? "$" : "USD"})`,
      "moneda", n.cobrado_suplencia);
  }
  /* En una suplencia el precio y el % SOLO se muestran si hay un precio cargado, que es como
     vinieron las del Excel: ahí el monto sale del 12,5% mientras no escriba uno.

     Manda el PRECIO, no el %: el % nace con un valor por defecto, así que mirarlo a él para
     decidir dejaría el renglón puesto siempre. */
  const laPlataVieja = !suplencia || Boolean(n.precio_operacion);
  if (laPlataVieja) {
    /* En un alquiler el "precio" es EL ALQUILER POR MES: el % de comisión son meses (1,5 = un
       mes y medio), no un porcentaje del precio. Llamarlo "precio de la operación" obligaba a
       traducir. */
    /* PRECIO DE PUBLICACION Y PRECIO DE CIERRE SON DOS COSAS. Juan: "acá hay algo que no
       entiendo, deberíamos de tener el precio de publicación y el precio de cierre".

       Y las dos ya estaban, pero mal nombradas: el de PUBLICACION lo trae el robot del portal
       y vive en la propiedad; el de CIERRE es este, el que se usa para la comisión, y decía
       "precio de la operación" — que no dice cuál de los dos es.

       Una oferta aceptada casi nunca es por el precio de la vidriera, así que la diferencia
       entre los dos es plata de verdad: en una venta de 80.000 al 6%, mil dólares menos de
       precio son sesenta menos de comisión. */
    agregar("precio_operacion",
      esAlquiler
        ? `Alquiler por mes (${enPesos ? "$" : "USD"})`
        : "Precio de cierre (USD)",
      "moneda", n.precio_operacion);
    contenedor.append(elPrecioPublicado(n, estado));
    agregar("pct_comision_total",
      esAlquiler ? "Comisión en meses (1,5 = mes y medio)" : "% de comisión (0,03 = 3%)",
      "number", n.pct_comision_total);
    /* EN UNA REFERIDA, lo que entra no es la comisión entera: es una tajada de ella. Casi
       siempre el 25%, pero se puede acordar otra cosa con el colega, así que se puede
       escribir. Lo que sigue después —tu 45, 60 u 80% según seas RAP, ALTO o PURO— lo pone
       la app sola con la categoría que tenías ese día. */
    if (esReferidaMia(n)) {
      agregar("pct_referido", "Lo que te toca de esa comisión (0,25 = 25%)", "number",
        n.pct_referido ?? (estado.datos.ajustes || {}).pct_referido_saliente ?? 0.25);
    }
  }

  /* EL TIPO DE CAMBIO SE GUARDA EN EL NEGOCIO, no se mira el de hoy cada vez: un alquiler
     cobrado en marzo se cobró al dólar de marzo, y que su ganancia en dólares se moviera sola
     todos los días sería mentir sobre lo que entró. Viene puesto con el del día y es
     editable. */
  if (enPesos) {
    agregar("tipo_cambio", "A cuánto estaba el dólar", "number", n.tipo_cambio);
  }

  /* En una SUPLENCIA no se pregunta como llego el negocio ni si es una suplencia: lo primero
     no llego a vos —cubriste una visita de otro— y lo segundo ya se eligio al crearla. */

  agregarAgentes(contenedor, n, falta, estado, agregar);

  /* Las puntas son las de la OPERACIÓN, no las tuyas: una suplencia o un referido que
     diste igual se hace sobre un negocio de una o de dos puntas, y eso es lo que fija la
     comisión total. Por eso no hay opción "cero". */
  /* Las puntas NO son un campo suelto: viven en la tarjeta de arriba junto con "quién trajo
     al comprador", porque son la misma pregunta. Acá sólo se muestran, ya confirmadas. */
  /* EN UNA BUSQUEDA SIEMPRE ES UNA, y es la compradora: es la definición, y la app ya la fija
     sola. Mostrar un campo con una sola respuesta posible es dar a entender que hay algo que
     decidir. */
  /* Y EN UNA SUPLENCIA TAMPOCO: podés cubrir al comprador o al vendedor, una punta o las
     dos, y no cambia nada — lo que entra es el monto que cobraste. Juan: "las puntas sacalo
     porque no vamos a tomar en cuenta este dato para las cuentas". */
  /* Y EN UNA REFERIDA TAMPOCO: el negocio lo hace el colega y a vos te toca una tajada del
     TOTAL, sea de una punta o de dos. Juan: "no agreguemos las puntas solo las comisiones". */
  if (n.puntas_confirmadas && !busqueda && !suplencia && !esReferidaMia(n)) {
    agregar("puntas", "Puntas de la operación", "number", n.puntas,
      opcionesCon([[1, "1 punta"], [2, "2 puntas"]], n.puntas));
  }

  /* EN UNA SUPLENCIA NO SE PREGUNTA COMO LLEGO: no llegó a vos. Cubriste la visita de un
     colega sobre una propiedad que no es tuya y con un cliente que no es tuyo. */
  if (!suplencia) {
  // En una búsqueda no hubo captación: lo que salió de algún lado es el COMPRADOR.
  agregar(
    "origen_captacion",
    esBusqueda(n, estado.datos.ajustes) ? "Cómo llegó el comprador" : "Cómo llegó",
    "text",
    n.origen_captacion,
    opcionesCon([["", "sin cargar"], ...ORIGENES.map(
      (o) => [o, EXPLICACION_ORIGEN[o] ? `${o} — ${EXPLICACION_ORIGEN[o]}` : o]
    )], n.origen_captacion),
    falta.has("origen_sin_clasificar")
  );

  /* "¿QUIEN EN CONCRETO?" YA NO SE PREGUNTA. Juan: "en ese lugar de dónde me llegó era la
     respuesta y no quería más específico que las opciones desplegables que tenemos".

     La lista de orígenes ya dice lo que hay que saber —qué canal te está dando plata— y para
     eso alcanza con "Ref. Team" o "Ref. Cliente". Pedir además el nombre era pedir un dato
     más fino que la pregunta. Y se nota: en 87 negocios nunca lo llenó ni una vez. */
  }

  /* "¿ES UNA SUPLENCIA O LA REFERISTE?" SOLO SI NADIE LO ELIGIO.

     Todo lo que se carga desde "+ Nuevo" trae `atajo`: ahí la respuesta ya se dio al tocar el
     botón, y volver a preguntarla adentro es preguntar dos veces lo mismo — con la puerta
     abierta a que las dos respuestas no coincidan.

     Los que SÍ la necesitan son los que nadie eligió: los que vinieron del Excel y los que
     nacen de una propiedad de la cartera. */
  if (!n.atajo) agregarMarcas(contenedor, n, estado);

  /* "TIPO" (venta o alquiler) YA SE ELIGIO EN "+ Nuevo": los cinco botones abren venta o
     alquiler, y las dos que podían ser cualquiera de los dos —búsqueda y suplencia— lo
     preguntan ahí mismo. Volver a mostrarlo adentro es preguntar dos veces, y encima deja
     que las dos respuestas no coincidan. Lo cazó Juan cargando una suplencia. */
  if (!n.atajo) {
    agregar("tipo_negocio", "Tipo", "text", n.tipo_negocio, opcionesCon(TIPOS_NEGOCIO, n.tipo_negocio));
  }
  agregar("notas", "Notas", "text", n.notas);

  return seccion;
}

/* Quién puso cada lado, y quién refirió a quién. Son cuatro veces la misma lista corta de
   gente de la casa, así que se dibujan igual.

   Es información interna: no lleva teléfono. Los que sí lo llevan son los clientes, que
   van más abajo con su botón de WhatsApp. */
/* A quién le podés cubrir una visita. Nunca a un dueño que vende solo —ahí no hay agente a
   quién cubrir— ni a vos mismo. Lo acotó Juan mirando su primera suplencia. */
const A_QUIEN_SE_CUBRE = [
  "Martin Sedes",
  "Team",
  "Ofi Único",
  "Otra Oficina",
  "Otros",
];

function agregarAgentes(contenedor, n, falta, estado, agregar) {
  const faltanAgentes = falta.has("faltan_agentes");

  const lado = (clave, etiqueta, esUnLadoDelNegocio) => {
    // Vacío no es un agujero: quiere decir "nadie", o sea que es tuyo y lo trabajaste vos.
    const vacio = esUnLadoDelNegocio ? "sin cargar" : "Nadie";
    agregar(clave, etiqueta, "text", n[clave],
      opcionesCon([["", vacio], ...AGENTES], n[clave]),
      esUnLadoDelNegocio && faltanAgentes,
      (valor) => {
        // Al elegir una oficina o el Team, el nombre de la persona concreta que había
        // deja de tener sentido si se cambia a otra cosa.
        const extra = AGENTES_QUE_LLEVAN_NOMBRE.has(valor) ? {} : { [`${clave}_nombre`]: null };
        if (!esUnLadoDelNegocio) return extra;
        const otroLado = clave === "agente_vende" ? n.agente_compra : n.agente_vende;
        const vende = clave === "agente_vende" ? valor : otroLado;
        const compra = clave === "agente_compra" ? valor : otroLado;
        const puntas = puntasSegunAgentes(vende, compra, estado.datos.ajustes);
        /* Cambiar un lado ES confirmar las puntas: para tocar ese campo hay que estar
           mirando justamente eso. Así el aviso se apaga solo, sin un paso más. */
        const confirmado = { puntas_confirmadas: true };
        /* Si ningún lado es tuyo, las puntas de la OPERACIÓN no se pueden deducir: puede
           haber sido de una o de dos igual. Se deja lo que haya en vez de poner cero. */
        return puntas ? { ...extra, ...confirmado, puntas } : { ...extra, ...confirmado };
      });

    // "Team", "Ofi Único" y "Otra Oficina" son un grupo, no una persona: se puede anotar
    // de quién se trata. En Juan y en Martín no hace falta, ya son alguien.
    if (AGENTES_QUE_LLEVAN_NOMBRE.has(n[clave])) {
      agregar(`${clave}_nombre`, "  ↳ ¿Quién en concreto?", "text", n[`${clave}_nombre`]);
    }
  };

  /* EN UNA SUPLENCIA la pregunta es OTRA: no es "quién tenía el aviso" sino "a quién
     cubriste". Y la lista es más corta — nunca cubrís a un dueño que vende solo, ni a vos
     mismo. */
  if (esSuplencia(n)) {
    agregar("agente_vende", "¿A quién cubriste?", "text", n.agente_vende,
      opcionesCon([["", "sin cargar"], ...A_QUIEN_SE_CUBRE], n.agente_vende),
      false,
      (valor) => (AGENTES_QUE_LLEVAN_NOMBRE.has(valor) ? {} : { agente_vende_nombre: null }));
    if (AGENTES_QUE_LLEVAN_NOMBRE.has(n.agente_vende)) {
      agregar("agente_vende_nombre", "  ↳ ¿Quién en concreto?", "text", n.agente_vende_nombre);
    }
    return;
  }

  /* EN UNA REFERIDA NINGUNO DE LOS DOS LADOS ES TUYO: el negocio lo hace el colega y esos
     agentes son de otra oficina. Aparecían los dos, y encima marcados como "falta", pidiendo
     un dato que no existe. Lo único que importa es a quién se la pasaste, que va abajo. */
  if (esReferidaMia(n)) {
    /* A QUIEN SE LA REFERISTE, EN DOS PASOS: primero la oficina, después el agente.

       Antes era un campo de texto libre y ahí moría: con un nombre suelto la app no sabe
       quién es ni cómo ir a mirar si ese colega publicó la propiedad. Eligiéndolo de la guía
       queda anotado su ID, que es la llave para pedirle su cartera a RE/MAX. */
    const guia = estado.datos.agentes_remax;
    // Tu propio id: no te podés referir una propiedad a vos mismo.
    const yo = miId(guia, estado.datos.ajustes);

    /* EL LINK DE LA PUBLICACION ES EL CAMINO CORTO. Con él no hay nada que adivinar: la app
       le pide esa propiedad a RE/MAX y le sigue el rastro sola, sin buscarla por la dirección
       y sin que Juan tenga que confirmar cuál es. Lo pidió él: "que pueda directamente poner
       el link de la propiedad para que le haga seguimiento y no tengo que buscar el match".

       Va ARRIBA de la oficina porque es lo que más sirve: con el link, elegir al colega pasa
       a ser opcional. */
    agregar("referido_link", "Link de la publicación (si ya la tenés)", "text",
      n.referido_link,
      null, false,
      /* Se guarda el SLUG, no el link: es lo que la app usa después, y sacarlo una vez acá
         evita tener que volver a interpretar el texto pegado en cada corrida del robot. */
      (texto) => ({ referido_slug: slugDelEnlace(texto) }));

    if (n.referido_link && !n.referido_slug) {
      contenedor.append(nodo(html`
        <p class="apunte" style="margin:-6px 0 0;padding:0 16px 12px;color:var(--rojo)">
          Ese no parece un link de RE/MAX. Tiene que empezar con
          <strong>remax.com.uy/listings/</strong>.
        </p>`));
    } else if (n.referido_slug) {
      contenedor.append(nodo(html`
        <p class="apunte" style="margin:-6px 0 0;padding:0 16px 12px">
          Listo: le sigo el rastro a esta publicación sola. No hace falta que confirmes nada.
        </p>`));
    }

    agregar("referido_a_oficina",
      n.referido_slug ? "¿De qué oficina es? (opcional)" : "¿De qué oficina es?",
      "text", n.referido_a_oficina,
      oficinasParaElegir(guia), false,
      // Al cambiar de oficina, el agente elegido deja de tener sentido.
      () => ({ referido_a_agente: null, referido_a_nombre: null }));

    if (n.referido_a_oficina === EXTERIOR) {
      /* Una oficina de otro país no está en la guía uruguaya: el nombre va a mano, y el LINK
         de su cartera es lo único que después permite ir a mirarla. */
      agregar("referido_a_nombre", "  ↳ Nombre y apellido", "text", n.referido_a_nombre);
      agregar("referido_a_link", "  ↳ Link a su cartera", "text", n.referido_a_link);
    } else if (n.referido_a_oficina) {
      agregar("referido_a_agente", "  ↳ ¿Qué agente?", "text", n.referido_a_agente,
        agentesParaElegir(guia, n.referido_a_oficina, estado.datos.ajustes, yo), false,
        // El nombre se guarda igual: si algún día ese agente se va de RE/MAX, la guía deja
        // de tenerlo y sin esto el negocio se quedaría sin decir a quién se la pasaste.
        (id) => ({ referido_a_nombre: nombreDeAgente(guia, id) }));
    }
    return;
  }

  lado("agente_vende", "Quién tenía el aviso", true);

  /* EN UNA BUSQUEDA el comprador lo trajiste vos: es la definición. Preguntarlo es preguntar
     algo que la app ya sabe. */
  const busqueda = esBusqueda(n, estado.datos.ajustes);
  if (!busqueda && n.puntas_confirmadas) {
    lado("agente_compra", "Quién trajo al comprador", true);
  }

  /* "A quién se lo referiste" solo tiene sentido si efectivamente lo referiste. Y "quién
     te lo refirió" desapareció: era la misma pregunta que "cómo llegó el negocio". */

}

/* Suplencia y "yo la referí" van sueltas del origen: un negocio puede llegar por "Dueño
   Vende" y después referirse igual. Son excluyentes entre sí, así que se ofrecen como una
   sola elección de tres en vez de dos casillas que se pueden contradecir.

   No aparecen si la propiedad está en la cartera: si la estás trabajando vos, no es ni una
   suplencia ni algo que le pasaste a otro. */
function agregarMarcas(contenedor, n, estado) {
  if (!admiteMarcas(n)) return;

  const fila = document.createElement("div");
  fila.className = "campo-fila";
  const actual = marcaActual(n);
  fila.innerHTML = html`
    <label for="campo-marca">¿Es una suplencia o la referiste?</label>
    <select class="campo" id="campo-marca">
      ${MARCAS.map(([v, t]) => `<option value="${v}"${v === actual ? " selected" : ""}>${escapar(t)}</option>`).join("")}
    </select>
    <p class="apunte" style="margin-top:6px">${escapar(explicarRegimen(n))}</p>
  `;
  fila.querySelector(".campo").addEventListener("change", (evento) => {
    const elegida = evento.target.value;
    editarNegocio(estado, n.id, {
      es_suplencia: elegida === "es_suplencia",
      yo_referi: elegida === "yo_referi",
    });
    estado.redibujar();
  });
  contenedor.append(fila);
}

/* La regla de comisión ya no se elige: sale sola. Se muestra para que se entienda de
   dónde salió el número, sin poder desincronizarse de los datos. */
const NOMBRE_REGIMEN = {
  captacion_mia: "Cobrás tu comisión entera: no se lleva una tajada nadie.",
  ref_martin: "Regla de Martín: facturás la mitad y te quedás con el 35% del total.",
  ref_otro_colega: "Referido de un colega: se lleva el 25% antes de tu tajada.",
  yo_referi: "Vos lo referiste: cobrás el 25% de la comisión.",
  suplencia: "Suplencia: no factura por RE/MAX y el 12,5% va entero a tu bolsillo.",
};

const explicarRegimen = (n) => {
  /* Si el monto lo escribiste vos, hablar del 12,5% es contarte una cuenta que no se hizo. */
  if (n.es_suplencia && n.cobrado_suplencia !== null && n.cobrado_suplencia !== undefined) {
    return "Suplencia: no factura por RE/MAX y entra entero lo que cobraste.";
  }
  return NOMBRE_REGIMEN[regimenDe(n)] || "";
};

/* Una punta o dos, y de quién fue la otra — todo en la misma tarjeta.

   Antes eran dos preguntas en dos lugares distintos de la ficha: "puntas de la operación"
   arriba y "quién trajo al comprador" más abajo, entre los agentes. Es la MISMA pregunta
   hecha dos veces: las puntas SALEN de quién puso cada lado.

   2 puntas quiere decir que las dos personas vinieron por Juan — ahí no hay a quién elegir.
   Con 1 punta sí: la compradora fue de otro, y de eso depende la comisión. */
function confirmarPuntas(n, estado) {
  const dos = n.puntas === 2;
  const seccion = nodo(html`
    <section class="tarjeta" style="border-color:var(--rojo)">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">¿Una punta o dos?</h2>
      <p class="apunte" style="margin-bottom:12px">${dos
        ? "Está contando <strong>las dos puntas</strong>: las dos personas vinieron por vos. "
          + "Si al comprador lo trajo otro agente es una sola, y esta ganancia vale la mitad."
        : "Está contando <strong>una punta</strong>. Si las dos personas vinieron por vos son "
          + "dos, y la ganancia es el doble."}</p>
      <div class="botonera">
        <button class="filtro ${dos ? "" : "prendido"}" data-puntas="1">Una punta</button>
        <button class="filtro ${dos ? "prendido" : ""}" data-puntas="2">Las dos</button>
      </div>
      <div id="quien-comprador"></div>
      <div class="botonera" style="margin-top:14px">
        <button class="boton boton-primario" id="puntas-ok">Listo</button>
      </div>
    </section>
  `);

  /* El box de quién trajo al comprador aparece SOLO con una punta, que es cuando existe la
     pregunta. Con las dos, el comprador lo trajiste vos y no hay nada que elegir. */
  if (!dos) {
    const caja = seccion.getElementById("quien-comprador");
    const fila = document.createElement("div");
    fila.className = "campo-fila";
    fila.style.marginTop = "10px";
    fila.innerHTML = html`
      <label for="campo-quien-compra">¿Quién trajo al comprador?</label>
      <select class="campo" id="campo-quien-compra">
        ${["", ...AGENTES.filter((a) => a !== nombrePropio(estado.datos.ajustes))]
          .map((a) => html`<option value="${escapar(a)}" ${
            n.agente_compra === a ? "selected" : ""}>${escapar(a || "sin cargar")}</option>`)
          .join("")}
      </select>
    `;
    fila.querySelector("select").addEventListener("change", (evento) => {
      editarNegocio(estado, n.id, { agente_compra: evento.target.value || null });
      estado.redibujar();
    });
    caja.append(fila);
  }

  for (const boton of seccion.querySelectorAll("[data-puntas]")) {
    boton.addEventListener("click", () => {
      const aDos = boton.dataset.puntas === "2";
      editarNegocio(estado, n.id, {
        puntas: aDos ? 2 : 1,
        /* Al pasar a dos, el comprador sos vos: se pone solo. Al pasar a una, se vacía para
           que el box de abajo pregunte de quién fue. */
        agente_compra: aDos ? nombrePropio(estado.datos.ajustes) : null,
      });
      estado.redibujar();
    });
  }

  seccion.getElementById("puntas-ok").addEventListener("click", () => {
    editarNegocio(estado, n.id, { puntas_confirmadas: true });
    estado.redibujar();
  });
  return seccion;
}

/* ---------- La plata acordada a mano ---------- */

/* Hay operaciones que no salen de ningún porcentaje: un colega que devuelve un favor con un
   monto, un arreglo puntual entre dos. Ahí el porcentaje no significa nada y lo único que
   vale es lo facturado y lo que quedó en el bolsillo.

   Marcarlo hace dos cosas: apaga el aviso de "comisión imposible" —que en ese caso no es un
   error— y BLOQUEA cualquier recálculo futuro, para que una regla que nunca se aplicó no le
   pise los números al arreglo que de verdad hubo. */
function plataAcordada(n, estado) {
  const seccion = nodo(html`
    <section class="tarjeta" style="border-color:var(--rojo)">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">Ese porcentaje no cierra</h2>
      <p class="apunte" style="margin-bottom:12px">
        ${escapar((n.avisos.find((a) => a.tipo === "comision_absurda") || {}).detalle || "")}
      </p>
      <div class="botonera">
        <button class="boton boton-primario" id="acordada">Lo acordamos así</button>
      </div>
      <p class="apunte" style="margin-top:10px">
        Si fue un arreglo puntual y no sale de ningún porcentaje, marcalo: dejo de avisarte y
        estos montos no se vuelven a calcular solos.
      </p>
    </section>
  `);
  seccion.getElementById("acordada").addEventListener("click", () => {
    editarNegocio(estado, n.id, { plata_acordada: true });
    estado.redibujar();
  });
  return seccion;
}

/* ---------- Cómo terminó ---------- */

/* La propiedad ya no está en el portal, así que la operación terminó. Lo único que la app no
   puede saber es CÓMO: se vendió o se cayó.

   Todo lo demás lo pone sola. La fecha de firma es el día que dejó de aparecer —Juan lo
   eligió así— y lo cobrado sale del precio de cierre que ya cargó cuando pasó a negociación.
   Las dos quedan editables abajo, en los campos de siempre, por si un cierre importante cayó
   corrido de mes.

   LA RESPUESTA VALE PARA LOS DOS LADOS: queda anotada también en la propiedad ("Qué pasó al
   final") y la noticia de que se fue queda despachada. Era la misma pregunta en dos
   pantallas, y contestada en una seguía abierta en la otra.

   Con SUS palabras: "¿se vendió o se cayó?". */
function comoTermino(n, estado) {
  const propiedad = (estado.datos.cartera || {})[n.entity_id_cartera] || {};
  const cuando = propiedad.fecha_desaparicion || estado.hoy;
  const precio = propiedad.precio_negociacion || n.precio_operacion || null;
  const alquiler = n.tipo_negocio === "alquiler";
  const bien = alquiler ? "Se alquiló" : "Se vendió";

  const seccion = nodo(html`
    <section class="tarjeta" style="border-color:var(--rojo)">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">¿${bien} o se cayó?</h2>
      <p class="apunte" style="margin-bottom:12px">Ya no está en RE/MAX desde el
        ${escapar(cuando)}.${precio
          ? html` Si ${bien.toLowerCase()}, la doy por firmada ese día por
            <strong>${plataUSD(precio)}</strong> y lo tuyo pasa a lo cobrado.`
          : ""}</p>
      <div class="botonera">
        <button class="boton boton-primario" id="concreto">${bien}</button>
        <button class="boton" id="se-cayo-fin">Se cayó</button>
      </div>
    </section>
  `);

  seccion.getElementById("concreto").addEventListener("click", () => {
    editarNegocio(estado, n.id, {
      fecha_fin: cuando,
      fecha_fin_estimada: false,
      precio_operacion: precio || n.precio_operacion,
    });
    editarPropiedad(estado, n.entity_id_cartera, {
      desenlace_confirmado: alquiler ? "alquilada" : "vendida",
    });
    estado.redibujar();
  });
  seccion.getElementById("se-cayo-fin").addEventListener("click", () => {
    editarNegocio(estado, n.id, { estado: CAIDO, estado_a_mano: true, se_cayo_solo: false });
    editarPropiedad(estado, n.entity_id_cartera, { desenlace_confirmado: "caida" });
    estado.redibujar();
  });
  return seccion;
}

/* ---------- Se cayó ---------- */

/* Un negocio que se cae no tenía dónde decirse. Juan lo intentó borrando la fecha de
   negociación y la app se la repuso sola desde la cartera, porque la propiedad seguía
   figurando en negociación en RE/MAX. El aviso de cerrar hasta decía "si se cayó, marcalo",
   prometiendo un botón que no existía.

   Marcado así deja de sumar en todos lados —los cálculos filtran por "en_curso" o "cerrado",
   así que queda afuera solo—, deja de pedir datos y deja de preguntar por las puntas. Pero
   NO se borra: cuántos se caen y en qué momento es información del negocio. */
function seCayo(n, estado) {
  const caido = estaCaido(n);
  const seccion = nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">
        ${caido ? "¿Seguro que se cayó?" : "¿Se cayó?"}</h2>
      <p class="apunte" style="margin-bottom:12px">${caido
        ? "No suma en ningún lado y no te pido más datos. Si sigue en marcha, decímelo y "
          + "dejo de mirar lo que diga el portal para este negocio."
        : "Dejo de contarlo en la proyección y de pedirte datos. Se puede deshacer."}</p>
      <button class="boton ${caido ? "" : "boton-chico"}" id="cayo">
        ${caido ? "Sigue en marcha" : "Se cayó"}
      </button>
    </section>
  `);
  seccion.getElementById("cayo").addEventListener("click", () => {
    /* Tocar este botón es una corrección explícita, y le gana al portal: puede haber
       republicado la propiedad para buscar otro comprador mientras el primero define, y eso
       en RE/MAX no se ve. Desde acá el estado deja de seguir al portal. */
    editarNegocio(estado, n.id, {
      estado: caido ? "en_curso" : CAIDO,
      estado_a_mano: true,
      se_cayo_solo: false,
    });
    estado.redibujar();
  });
  return seccion;
}

/* LO QUE ESPERA EL VISTO BUENO, con el botón para darlo. Juan quiere la app lo más automática
   posible, pero enterándose: "que quede en avisos para yo darle el check bueno". Se aprueba
   desde acá o desde Hoy, es lo mismo. */
const TITULO_DEL_VISTO_BUENO = {
  lo_hice_solo: "Esto lo hice yo solo",
  firma_inventada: "¿Seguro que ya se firmó?",
};

function paraElVistoBueno(n, tipo, estado) {
  const suyo = (n.avisos || []).find((a) => a.tipo === tipo);
  const seccion = nodo(html`
    <section class="tarjeta" style="border-color:var(--azul-claro)">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">
        ${escapar(TITULO_DEL_VISTO_BUENO[tipo] || "¿Está bien?")}</h2>
      <p class="apunte" style="margin-bottom:12px">${escapar(suyo ? suyo.detalle : "")}</p>
      <button class="boton boton-primario" id="visto-bueno">Está bien</button>
    </section>
  `);
  seccion.getElementById("visto-bueno").addEventListener("click", () => {
    editarNegocio(estado, n.id, { [PIDEN_VISTO_BUENO[tipo]]: true });
    estado.redibujar();
  });
  return seccion;
}

/* Arriba de todo, para que no haya dudas de por qué esta ficha no pide nada. */
function cartelDeCaido(n, estado) {
  /* Distingue quién lo dijo. "Lo di por caído yo porque el portal cambió" y "lo marcaste vos"
     son dos cosas distintas, y la primera hay que poder discutirla. */
  return nodo(html`
    <section class="tarjeta" style="border-color:var(--rojo)">
      <p class="apunte" style="margin:0;color:var(--rojo-tinta)">
        <strong>${n.se_cayo_solo
          ? "Lo di por caído: la propiedad volvió a estar publicada en RE/MAX."
          : "Este negocio se cayó."}</strong>
        No suma en la proyección ni aparece en pendientes.</p>
    </section>
  `);
}

/* Los avisos que ya tienen SU tarjeta arriba, con los botones para resolverlos, no se
   repiten en "Qué falta acá". Con la pregunta de si se vendió pasaba a la vista: el recuadro
   rojo decía "¿Se vendió o se cayó?" y justo abajo la lista decía lo mismo otra vez. */
const CON_SU_PROPIA_TARJETA = new Set(
  ["cerrar_negocio", "revisar_puntas", "comision_absurda", "lo_hice_solo", "firma_inventada"]);

function avisos(n) {
  const todos = n.avisos || [];
  const lista = todos.filter((a) => !CON_SU_PROPIA_TARJETA.has(a.tipo));
  if (!lista.length) {
    /* "Sin pendientes ✓" abajo de un recuadro rojo que pregunta algo sería contradecirse. */
    if (todos.length) return document.createDocumentFragment();
    return nodo(html`<p class="apunte" style="text-align:center;padding:8px">Sin pendientes en este negocio ✓</p>`);
  }
  return nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:10px">Qué falta acá</h2>
      ${lista.map((a) => html`<p class="aviso">${escapar(a.detalle)}</p>`).join("")}
    </section>
  `);
}

/* "Ficha completa" no es para siempre: vale mientras la propiedad esté donde está.
   Si después pasa a reservada o se va de la cartera, el negocio vuelve solo a la bandeja,
   porque recién ahí existen los datos del cierre. */
function fichaCompleta(n, estado) {
  const propiedad = (estado.datos.cartera || {})[n.entity_id_cartera];
  const momento = momentoDeLaPropiedad(propiedad);
  const viva = Boolean(propiedad && propiedad.activa);

  const vigente = n.ficha_vigente ?? n.ficha_completa;
  const explicacion = vigente
    ? viva
      ? `No te aviso más por lo que falte. Pero cuando la propiedad pase a otro estado o `
        + `se vaya de tu cartera, el negocio vuelve solo acá: ahí van a existir datos que `
        + `hoy todavía no existen.`
      : `Este negocio no vuelve a aparecer en pendientes. Podés seguir editándolo cuando quieras.`
    : viva
      ? `Tocá acá y dejo de avisarte por lo que falte. Cuando la propiedad avance —pase a `
        + `reservada, o se vaya de RE/MAX— te lo vuelvo a traer para que cargues el cierre.`
      : `Tocá acá y dejo de avisarte por los datos que falten en este negocio. Se puede deshacer.`;

  const seccion = nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">
        ${vigente ? "Ficha dada por completa" : "¿Ya cargaste todo lo que se puede cargar hoy?"}
      </h2>
      <p class="apunte" style="margin-bottom:12px">${explicacion}</p>
      <button class="boton ${vigente ? "" : "boton-primario"}" id="completa">
        ${vigente ? "Volver a pedirme los datos" : "Ficha completa"}
      </button>
    </section>
  `);
  seccion.getElementById("completa").addEventListener("click", () => {
    const marcando = !vigente;
    editarNegocio(estado, n.id, {
      ficha_completa: marcando,
      // Se guarda DESDE CUÁNDO vale la marca: si la propiedad se mueve, deja de valer.
      ficha_completa_momento: marcando ? momento : null,
    });
    if (!marcando) {
      estado.redibujar();
      return;
    }
    /* "Ficha completa" tambien da por buena la fecha de captacion que vio el robot: si ya
       cargaste todo y no la cambiaste, es que estaba bien (Juan, 2026-11-18). */
    if (n.entity_id_cartera) confirmarFechaDelRobot(estado, n.entity_id_cartera);
    /* Al darla por completa se sube y se sale: es el final del trabajo con ese negocio.
       El guardado va por atrás, así la pantalla no se queda esperando a la red. */
    estado.guardar();
    estado.irA(estado.anterior === "ficha" ? "negocios" : estado.anterior || "negocios");
  });
  return seccion;
}
