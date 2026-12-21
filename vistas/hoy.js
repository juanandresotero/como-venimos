/* Hoy: lo primero que se ve al abrir la app.

   Tres cosas, en este orden: cómo viene el año, en qué categoría estás, y qué te falta
   completar. Los números van ARRIBA de los pendientes a propósito — con cincuenta cosas
   en la bandeja, un número que quedara abajo no se miraba nunca, y la pregunta que uno
   se hace al abrir es "¿cómo venimos?", no "¿qué me falta?".

   NO repite la tarjeta de Salud. Allá el protagonista es lo COBRADO — la cifra enorme,
   lo que ya entró. Acá el protagonista es LO QUE FALTA: una sola barra donde se ve
   cuánto del objetivo cubre lo cobrado, cuánto cubriría lo que está en curso, y qué
   queda descubierto. Los mismos números contando otra cosa: allá se mira hacia atrás,
   acá hacia adelante. Ver dos veces la misma tarjeta no le sirve a nadie. */

import {
  bandeja, cuantosPendientes, accionesDe, sinAtender,
} from "../lib/pendientes.js";
import { capas, ritmo, formaDelAnio, comparativaCategorias } from "../lib/salud.js";
import { marcarAtendido, editarPropiedad, editarNegocio } from "../lib/guardado.js";
import { mandarAlRobot, comoVaElRobot } from "../lib/github.js";
import { medir } from "../lib/seguridad.js";
import { nivelDe, nivelDelObjetivo } from "../lib/niveles.js";
import { plata, pct, fechaCorta, escapar } from "../lib/formato.js";
import { telon } from "./ventana.js";

const html = (cadenas, ...valores) =>
  cadenas.reduce((t, c, i) => t + c + (valores[i] ?? ""), "");

function nodo(marca) {
  const molde = document.createElement("template");
  molde.innerHTML = marca.trim();
  return molde.content;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
  "septiembre", "octubre", "noviembre", "diciembre"];

export function dibujarHoy(estado) {
  // Los eventos que el usuario ya despacho no se vuelven a mostrar.
  const eventos = sinAtender(
    estado.datos.eventos, estado.datos.mis_datos, estado.datos.cartera);
  const lista = bandeja(estado.datos.negocios, eventos, estado.hoy, estado.datos.cartera);
  const total = cuantosPendientes(lista);

  const trozo = document.createDocumentFragment();
  trozo.append(encabezado(estado, total));
  trozo.append(cuantoFalta(estado));
  trozo.append(tuNivel(estado));
  trozo.append(tuCategoria(estado));
  trozo.append(queTanSeguro(estado));
  trozo.append(pendientes(total));
  for (const tarjeta of lista) trozo.append(dibujarTarjeta(tarjeta, estado));
  trozo.append(mirarLaCartera(estado));
  return trozo;
}

/* ---------- Mandar al robot a mirar ahora ---------- */

/* El robot mira la cartera solo, una vez por dia a las 6 de la mañana. Esto lo manda AHORA.

   Sirve cuando algo cambio en RE/MAX y no se quiere esperar: se publico una propiedad, una
   paso a negociacion, o —el caso que lo pidio— una volvio al mercado y hay que ver que la app
   la de por caida.

   La app no puede correr el robot: es Python y necesita las credenciales de RE/MAX. Lo que
   hace es pedirle a GitHub que lo corra. Por eso tarda un par de minutos y por eso hace falta
   un permiso mas en la llave. */
function mirarLaCartera(estado) {
  const seccion = nodo(html`
    <section style="margin-top:26px;text-align:center">
      <button class="boton boton-chico" id="mirar-cartera">Mirar mi cartera ahora</button>
      <p class="apunte" id="mirar-resultado" style="margin-top:10px"></p>
    </section>
  `);

  const boton = seccion.getElementById("mirar-cartera");
  const resultado = seccion.getElementById("mirar-resultado");

  boton.addEventListener("click", async () => {
    boton.disabled = true;
    boton.textContent = "Mandando…";
    resultado.textContent = "";

    const salida = await mandarAlRobot(estado.token);
    if (!salida.ok) {
      boton.disabled = false;
      boton.textContent = "Mirar mi cartera ahora";
      resultado.textContent = salida.mensaje;
      return;
    }

    boton.textContent = "Mirando…";
    resultado.textContent = "El robot está mirando RE/MAX. Tarda un par de minutos.";
    esperarAlRobot(estado, boton, resultado);
  });

  return seccion;
}

/* Se pregunta cada diez segundos si termino, hasta cuatro minutos.

   Cuatro minutos es el doble de lo que tarda una corrida buena. Pasado eso se deja de
   preguntar y se dice como mirarlo, en vez de quedar dando vueltas para siempre: una rueda
   que gira sin fin es peor que un cartel que dice que no se sabe. */
const CADA = 10000;
const HASTA = 24;

async function esperarAlRobot(estado, boton, resultado) {
  for (let vuelta = 0; vuelta < HASTA; vuelta += 1) {
    await new Promise((seguir) => setTimeout(seguir, CADA));
    const como = await comoVaElRobot(estado.token);
    if (!como.ok || !como.terminada) continue;

    if (!como.salioBien) {
      boton.disabled = false;
      boton.textContent = "Mirar mi cartera ahora";
      resultado.textContent = "El robot falló. Fijate el aviso rojo de arriba en un rato.";
      return;
    }
    boton.textContent = "Listo";
    resultado.textContent = "Terminó. Traigo lo nuevo…";
    /* Los datos ya estan en el repo: se recarga la app entera para bajarlos. Es lo mas
       simple y lo unico que garantiza que TODO quede al dia, no solo la cartera. */
    setTimeout(() => location.reload(), 1200);
    return;
  }
  boton.disabled = false;
  boton.textContent = "Mirar mi cartera ahora";
  resultado.textContent = "Está tardando más de lo normal. Cerrá y volvé a abrir la app en un rato.";
}

function encabezado(estado, total) {
  const mes = MESES[Number(estado.hoy.slice(5, 7)) - 1];
  return nodo(html`
    <section class="cabecera-hoy">
      <p class="etiqueta cabecera-mes">${mes} de ${estado.hoy.slice(0, 4)}</p>
      <div class="cabecera-linea">
        <h1 class="titulo" style="font-size:27px">¿Cómo venimos?</h1>
        ${total
          ? html`<span class="chapa-atencion">⚠ Atención ${total}</span>`
          : html`<span class="apunte">Todo al día</span>`}
      </div>
    </section>
  `);
}

/* Una sola barra contra el objetivo, en tres tramos: lo cobrado, lo que está encaminado
   y lo que queda descubierto. Y abajo, en una frase, cuánto hay que hacer por mes. */
function cuantoFalta(estado) {
  const { negocios, cartera, ajustes } = estado.datos;
  const anio = estado.hoy.slice(0, 4);
  const c = capas(negocios, cartera, ajustes, anio);
  const objetivo = (ajustes.objetivo_personal || {})[anio] || 0;

  if (!objetivo) {
    return nodo(html`
      <section class="tarjeta">
        <p class="apunte">Cargá tu objetivo del año en Ajustes y acá vas a ver cuánto te
        falta y cuánto tenés que hacer por mes.</p>
      </section>
    `);
  }

  const forma = formaDelAnio(estado.datos.negocios, anio);
  const r = ritmo(c.cobrado.facturacion, objetivo, anio, estado.hoy, forma);
  const encaminado = c.avanzado.facturacion;
  const descubierto = Math.max(0, objetivo - c.cobrado.facturacion - encaminado);
  const parte = (x) => `${Math.max(0, Math.min(100, (x / objetivo) * 100))}%`;

  const tarjeta = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo" style="margin-bottom:2px">
        <h2 class="titulo" style="font-size:17px">Para llegar a ${plata(objetivo)}</h2>
        <span class="ritmo-veredicto ${r.aRitmo ? "bien" : "mal"}">
          ${r.aRitmo ? "Vas a ritmo" : "Vas atrasado"}
        </span>
      </div>

      <div class="camino-caja">
        <div class="camino">
          <div class="camino-tramo cobrado" style="width:${parte(c.cobrado.facturacion)}"></div>
          <div class="camino-tramo encaminado" style="width:${parte(encaminado)}"></div>
          <div class="camino-marca" style="left:${parte(objetivo * r.esperado)}"></div>
        </div>
        <!-- La marca decia con un parrafo lo que ahora dice ella misma. Se corre para
             adentro en los bordes para que la etiqueta no se salga de la tarjeta. -->
        <span class="camino-hoy" style="left:${Math.min(78, Math.max(22, (r.esperado * 100)))}%">
          deberías ir acá</span>
      </div>

      <div class="camino-pies">
        <span class="camino-pie">
          <span class="camino-punto cobrado"></span>
          <strong>${plata(c.cobrado.facturacion)}</strong> cobrado
        </span>
        <button class="camino-pie camino-pie-toca" id="ver-encaminado" type="button">
          <span class="camino-punto encaminado"></span>
          <strong>${plata(encaminado)}</strong> encaminado
        </button>
        <span class="camino-pie">
          <span class="camino-punto sin-cubrir"></span>
          <strong>${plata(descubierto)}</strong> sin cubrir
        </span>
      </div>

      <p class="apunte" style="margin-top:10px">Ganancia
        <strong>${plata(c.cobrado.ganancia)}</strong></p>
    </section>
  `);

  tarjeta.getElementById("ver-encaminado")
    .addEventListener("click", () => ventanaEncaminado(estado, c));
  return tarjeta;
}

/* QUÉ ESTÁ CONTANDO LA APP EN "ENCAMINADO". Lo pidió Juan: "que aparezca un pop up simple
   marcando cuáles negocios está contando la app, así me permite saber que está haciendo bien
   las cosas". Es la única forma de que un número grande se pueda auditar de un vistazo.

   Cada renglón abre su negocio, y de paso resuelve lo otro que dijo —"algunos negocios de
   estos no estaban en avisos para modificar"—: un negocio sin nada que reclamar no aparece
   en la bandeja de Hoy, así que ésta es la puerta para llegar a él. */
function ventanaEncaminado(estado, c) {
  const filas = [...c.reservado.detalle, ...c.negociacion.detalle];
  const cuerpo = nodo(html`
    <div class="panel-firma">
      <h2 class="titulo" style="font-size:19px;margin-bottom:2px">Lo encaminado</h2>
      <p class="apunte" style="margin-bottom:12px">
        ${filas.length} ${filas.length === 1 ? "negocio" : "negocios"} reservados o en
        negociación: <strong>${plata(c.avanzado.facturacion)}</strong> de facturación y
        <strong>${plata(c.avanzado.ganancia)}</strong> a tu bolsillo.
        Tocá cualquiera para abrirlo.
      </p>
      <div class="tarjeta" style="padding:0;overflow:hidden" data-lista></div>
      <div class="botonera" style="margin-top:14px">
        <button class="boton" data-cerrar>Cerrar</button>
      </div>
    </div>
  `);
  const lista = cuerpo.querySelector("[data-lista]");
  const { caja, cerrar } = telon(cuerpo);

  for (const d of filas) {
    const fila = document.createElement("button");
    fila.type = "button";
    fila.className = "renglon-toca";
    fila.innerHTML = html`
      <span class="renglon-nombre">${escapar(d.direccion || "Sin dirección")}</span>
      <span class="apunte">${d.estado === "reservada" ? "Reservado" : "En negociación"}${
        /* Sin negocio cargado, el número sale de tus promedios: decirlo es lo que deja
           entender por qué una propiedad recién reservada ya suma plata. */
        d.estimado ? " · estimado con tus promedios" : ""}</span>
      <span class="apunte"><strong>${plata(d.facturacion)}</strong> de facturación ·
        <strong>${plata(d.ganancia)}</strong> a tu bolsillo</span>
    `;
    fila.addEventListener("click", () => {
      cerrar();
      if (d.negocio_id) estado.irA("ficha", d.negocio_id);
      else if (d.entity_id) estado.irA("propiedad", d.entity_id);
    });
    lista.append(fila);
  }
  if (!filas.length) {
    lista.innerHTML = html`<p class="apunte" style="padding:12px 14px;margin:0">
      Nada reservado ni en negociación todavía.</p>`;
  }
  caja.querySelector("[data-cerrar]").addEventListener("click", cerrar);
}

/* En qué escalón estás, en una frase, y recién después los números.

   Antes era una tabla de tres filas con el neto y la diferencia de cada una, y había que
   compararlas de a pares para sacar la conclusión. La conclusión es lo único que importa
   y ahora va primero, escrita. */
/* El nivel de RE/MAX.

   Es el OTRO objetivo, y no se parece al personal: ese lo pone uno y este no lo negocia
   nadie. Van los dos en Hoy porque son dos preguntas distintas — "¿llego a lo que me
   propuse?" y "¿qué nivel me corresponde este año?".

   La barra va del escalon anterior al siguiente y no desde cero: lo que se quiere saber
   es cuanto falta de ESTE tramo. */
function tuNivel(estado) {
  const { negocios, cartera, ajustes } = estado.datos;
  const anio = estado.hoy.slice(0, 4);
  const facturado = capas(negocios, cartera, ajustes, anio).cobrado.facturacion;
  const n = nivelDe(facturado);
  const objetivo = (ajustes.objetivo_personal || {})[anio] || 0;
  const coincide = n.siguiente && nivelDelObjetivo(objetivo) === n.siguiente;

  return nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:10px">Tu nivel RE/MAX</h2>
      <p class="cifra cifra-grande" style="margin:0 0 2px">
        ${n.actual ? escapar(n.actual.nombre) : "Todavía sin nivel"}
      </p>
      ${n.esElUltimo
        ? html`<p class="frase">✓ Es el nivel más alto. ${plata(n.facturacion)} facturados.</p>`
        : html`
          ${coincide
            ? html`<p class="apunte"><strong>${escapar(n.siguiente.nombre)}</strong> es justo
                tu objetivo del año.</p>`
            : ""}
          ${barraDelNivel(n)}
          <div class="datos" style="margin-top:10px">
            <div class="dato">
              <span class="dato-nombre">${escapar(n.siguiente.nombre)}</span>
              <span class="dato-valor">${plata(n.siguiente.desde)}</span>
            </div>
          </div>`}
    </section>
  `);
}

/* La barra del nivel, con los numeros ADENTRO de cada tramo.

   Cuando un tramo queda muy angosto el numero no entra, asi que sale afuera en un globo
   de historieta que apunta a su tramo. Los dos tramos suman 100%, asi que nunca puede
   pasar que los dos sean angostos a la vez: hay a lo sumo un globo y no se pueden pisar. */
const ENTRA_EL_NUMERO = 22;   // % del ancho de la barra que necesita un monto para caber

function barraDelNivel(n) {
  const hecho = Math.round(n.avance * 100);
  const falta = 100 - hecho;
  const globo = (centro, texto) => html`
    <span class="nivel-globo" style="left:${Math.min(88, Math.max(12, centro))}%">
      ${plata(texto)}</span>`;

  return html`
    <div class="nivel-caja">
      ${hecho < ENTRA_EL_NUMERO ? globo(hecho / 2, n.facturacion) : ""}
      ${falta < ENTRA_EL_NUMERO ? globo(hecho + falta / 2, n.falta) : ""}
      <div class="camino">
        <div class="camino-tramo cobrado" style="width:${hecho}%">
          ${hecho >= ENTRA_EL_NUMERO ? html`<span class="nivel-numero">${plata(n.facturacion)}</span>` : ""}
        </div>
        <div class="camino-tramo" style="width:${falta}%">
          ${falta >= ENTRA_EL_NUMERO ? html`<span class="nivel-numero apagado">${plata(n.falta)}</span>` : ""}
        </div>
      </div>
    </div>`;
}

function tuCategoria(estado) {
  const { negocios, ajustes } = estado.datos;
  const anio = estado.hoy.slice(0, 4);
  const filas = comparativaCategorias(negocios, ajustes, anio, estado.hoy);
  if (!filas.length) return document.createDocumentFragment();

  const actual = filas.find((f) => f.actual);
  const mejor = [...filas].sort((a, b) => b.neto - a.neto)[0];
  if (!actual) return document.createDocumentFragment();

  const conviene = mejor.categoria === actual.categoria;
  const otras = filas.filter((f) => !f.actual);

  return nodo(html`
    <section class="tarjeta">
      <p class="etiqueta">Tu categoría</p>
      <p class="cifra cifra-grande" style="margin:4px 0 2px">${escapar(actual.categoria)}</p>
      <p class="apunte">${Math.round(actual.split * 100)}% de cada comisión ·
        ${plata(actual.fee / Math.max(1, Number(estado.hoy.slice(5, 7))))} de fee por mes</p>

      <p class="frase ${conviene ? "" : "alerta"}">
        ${conviene
          ? html`✓ Es la que más te deja este año.`
          : html`Con <strong>${escapar(mejor.categoria)}</strong> habrías ganado
             <strong>${plata(mejor.neto - actual.neto)} más</strong>.`}
      </p>

      <div class="datos">
        ${otras.map((f) => html`
          <div class="dato">
            <span class="dato-nombre">${escapar(f.categoria)}
              <span class="apunte">${Math.round(f.split * 100)}%</span></span>
            <span class="dato-valor" style="color:${f.diferencia > 0 ? "var(--azul)" : "var(--tinta-2)"}">
              ${f.diferencia > 0 ? "+" : ""}${plata(f.diferencia)}
            </span>
          </div>`).join("")}
      </div>
    </section>
  `);
}

function pendientes(total) {
  if (!total) {
    return nodo(html`
      <section class="vacio">
        <p class="vacio-signo">✓</p>
        <p class="vacio-texto">No hay nada esperándote.</p>
      </section>
    `);
  }
  return nodo(html`
    <section style="margin:22px 0 10px">
      <p class="etiqueta">Pendientes</p>
      <h2 class="titulo" style="font-size:19px;margin-top:2px">
        ${total} ${total === 1 ? "cosa para revisar" : "cosas para revisar"}
      </h2>
    </section>
  `);
}

/* Un boton de un aviso. Sirve para los de cada linea ("Está bien", "Sí, es esa", "Ya lo
   resolví"…) y para el "Abrir y completar" de la tarjeta. */
function botonDeAccion(accion, item, estado, primario) {
  const boton = document.createElement("button");
  boton.className = `boton boton-chico${primario ? " boton-primario" : ""}`;
  boton.textContent = accion.texto;
  boton.addEventListener("click", async () => {
    if (accion.tipo === "atendido") {
      // Puede traer varios eventos del mismo aviso: se despachan todos de una.
      for (const id of accion.destino) marcarAtendido(estado, id);
      estado.redibujar();
    } else if (accion.tipo === "visto-bueno") {
      /* "Está bien": la app hizo un cambio sola y él lo aprueba. No toca nada del
         negocio — el cambio ya está hecho—, sólo apaga el aviso. */
      editarNegocio(estado, accion.destino, { [accion.campo || "visto_bueno"]: true });
      estado.redibujar();
    } else if (accion.tipo === "es-la-referida" || accion.tipo === "no-es-la-referida") {
      /* "¿ES LA QUE LE REFERISTE?" — el único que sabe es el colega, así que Juan le
         pregunta y vuelve con la respuesta.

         CON UN SÍ quedan enganchadas, y de ahí en más el robot le sigue el rastro solo:
         cuándo pasa a negociación, cuándo se reserva, cuándo se va del portal. De paso se
         copian la fecha en que el colega la publicó y el precio al que la publicó, que
         son los dos datos que Juan no tenía forma de saber.

         CON UN NO queda descartada para siempre: volver a preguntar es hacerle llamar al
         colega otra vez por lo mismo. */
      const dice = accion.tipo === "es-la-referida";
      const negocio = (estado.datos.negocios || [])
        .find((n) => n.id === item.negocio_id) || {};
      const visto = ((estado.datos.referidas || {}).negocios || {})[item.negocio_id] || {};
      const suya = (visto.candidatas || [])
        .find((c) => c.entity_id === item.entity_id) || {};

      editarNegocio(estado, item.negocio_id, dice
        ? {
          referido_entity_id: item.entity_id,
          fecha_publico_el_colega: estado.hoy,
          precio_operacion: negocio.precio_operacion || suya.precio_cartera || null,
        }
        : {
          referido_descartadas: [
            ...(negocio.referido_descartadas || []), item.entity_id,
          ],
        });
      for (const id of item.eventos || []) marcarAtendido(estado, id);
      await estado.guardar();
      estado.redibujar();
    } else if (accion.tipo === "cuenta" || accion.tipo === "no-cuenta") {
      /* El duplicado: la unica pregunta que hay que contestar es si esa propiedad cuenta
         en los numeros. El robot ya la saco de la proyeccion al detectarla; esto la
         devuelve, o confirma que se queda afuera. */
      editarPropiedad(estado, accion.destino, {
        usar_en_proyeccion: accion.tipo === "cuenta",
        posible_duplicado_de: accion.tipo === "cuenta" ? null : undefined,
      });
      for (const id of item.eventos || []) marcarAtendido(estado, id);
      await estado.guardar();
      estado.redibujar();
    } else {
      estado.irA(accion.tipo, accion.destino);
    }
  });
  return boton;
}

// El nombre del grupo cierra con punto, salvo que ya termine en ?, ! o .
const nombreDeLinea = (linea) => (/[.?!:]$/.test(linea.grupo) ? linea.grupo : `${linea.grupo}.`);

/* UNA TARJETA POR PROPIEDAD. Adentro, una linea por aviso: en rojo las que piden algo,
   en gris las informativas. El boton de abajo abre el negocio (o la propiedad) y ahi quedan
   marcados en rojo los campos que faltan. */
/* LO QUE VIO EL ROBOT, en una línea gris arriba de la tarjeta: si entró, se fue, se reservó o
   está en negociación. Lo pidió Juan (2026-12-21): primero qué cambió, después qué falta. */
function queVioElRobot(p, anio, hoy) {
  if (!p) return "";
  const cuando = (f) => (f ? ` el ${fechaCorta(f, anio)}` : "");
  if (!p.activa) return `Se fue de RE/MAX${cuando(p.fecha_desaparicion)}`;
  if (p.estado === "reservada") return `Reservada${cuando(p.fecha_reservada)}`;
  if (p.estado === "en_negociacion") return `En negociación${cuando(p.fecha_negociacion)}`;
  const hace30 = new Date(Date.parse(`${hoy}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  if (p.visto_primera_vez && p.visto_primera_vez >= hace30) return `Entró a tu cartera${cuando(p.visto_primera_vez)}`;
  return "Publicada";
}

/* Las únicas preguntas que se contestan sin abrir nada: si es la que le referiste a un colega,
   y si una propiedad está publicada dos veces. Son un sí o un no; todo lo demás se completa
   en la ficha y se guarda con "Guardar cambios". */
const SE_CONTESTAN_ACA = new Set(["referida_candidata", "posible_duplicado"]);

function dibujarTarjeta(tarjeta, estado) {
  const anio = Number(estado.hoy.slice(0, 4));
  const propiedad = tarjeta.entity_id ? (estado.datos.cartera || {})[tarjeta.entity_id] : null;
  const vio = queVioElRobot(propiedad, anio, estado.hoy);
  const marca = nodo(html`
    <section class="aviso-propiedad ${tarjeta.urgente ? "urgente" : ""}">
      <p class="aviso-titulo">${escapar(tarjeta.titulo)}</p>
      ${vio ? html`<p class="apunte aviso-robot">El robot vio: ${escapar(vio)}</p>` : ""}
      <ul class="aviso-lineas"></ul>
      <div class="botonera aviso-abrir"></div>
    </section>
  `);

  const lista = marca.querySelector(".aviso-lineas");
  for (const linea of tarjeta.lineas) {
    const li = document.createElement("li");
    li.className = `aviso-linea ${linea.urgente ? "pide" : "informa"}`;
    li.innerHTML = html`
      <p class="aviso-linea-texto"><strong>${escapar(nombreDeLinea(linea))}</strong>
        ${escapar(linea.detalle)}</p>
      <div class="botonera"></div>
    `;
    const botonera = li.querySelector(".botonera");
    if (SE_CONTESTAN_ACA.has(linea.clave)) {
      for (const accion of accionesDe(linea)) botonera.append(botonDeAccion(accion, linea, estado, false));
    }
    if (!botonera.children.length) botonera.remove();
    lista.append(li);
  }

  /* UN SOLO BOTÓN: abre la ficha donde está en rojo lo que hay que cambiar. Con negocio abierto,
     la del negocio (que trae también lo que falta de su propiedad); si no, la de la propiedad. */
  const abrir = tarjeta.negocio_id
    ? { tipo: "ficha", destino: tarjeta.negocio_id, texto: "Completar ›" }
    : tarjeta.entity_id
      ? { tipo: "propiedad", destino: tarjeta.entity_id, texto: "Completar ›" }
      : null;
  const zona = marca.querySelector(".aviso-abrir");
  if (abrir) zona.append(botonDeAccion(abrir, tarjeta, estado, true));
  else zona.remove();
  return marca;
}

/* Qué tan seguro es cada paso del camino.

   Uno es "cierra seguro" y cero es "no cierra nunca". Estos tres números son los que
   usa la app para proyectar: cuánto de lo que está en la cartera se va a convertir en
   plata de verdad.

   Arrancan cargados a mano en Ajustes, pero la idea es que dejen de serlo. Cada vez que
   una propiedad se va de la cartera se anota en qué estado estaba y cómo terminó, y con
   esos casos se calcula la proporción real. Hasta que haya suficientes se sigue usando lo
   cargado: con dos o tres casos el número salta de 0 a 100 con una sola propiedad, y eso
   parece medido pero es azar. */
function queTanSeguro(estado) {
  const filas = medir(estado.datos.cartera, estado.datos.ajustes).filter((f) => f.usar !== null);
  if (!filas.length) return document.createDocumentFragment();

  const medidas = filas.filter((f) => f.alcanza);

  return nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Qué tan seguro es cada paso</h2>
        <span class="apunte">${medidas.length ? "medido" : "tus números"}</span>
      </div>
      <div class="datos">
        ${filas.map((f) => html`
          <div class="dato">
            <span class="dato-nombre">${escapar(f.nombre)}</span>
            <span class="dato-valor">${pct(f.usar, 0)}
              ${f.casos
                ? html`<br><span class="apunte">${f.cerraron} de ${f.casos}${f.alcanza ? "" : " · pocas todavía"}</span>`
                : ""}
            </span>
          </div>`).join("")}
      </div>
    </section>
  `);
}
