/* Ajustes: la pantalla guiada para crear el token de GitHub.

   El usuario no es tecnico. Aca no alcanza con un campo que diga "token": hay que
   explicarle que es, para que sirve, y darle el link directo con todo preseleccionado. */

import { guardarToken, leerToken, borrarToken, probarToken, REPO } from "../lib/github.js";
import { editarAjustes } from "../lib/guardado.js";
import {
  plata, pct, fechaRazonable, numeroDesde, formatearMientrasEscribe, escapar,
} from "../lib/formato.js";
import * as cuentas from "../lib/cuentas.js";
import * as contacto from "../lib/contacto-propio.js";
import * as googleId from "../lib/google-id.js";
import { negociosACsv, carteraACsv, nombrePlanilla } from "../lib/planilla.js";
import { leerFirmaPropia, guardarFirmaPropia, olvidarFirmaPropia }
  from "../lib/carta-guardado.js";
import { deBytes } from "../lib/firma.js";
import * as respaldo from "../lib/respaldo.js";
import { bajarArchivo } from "../lib/compartir.js";
import { dibujarEn, tintaDePantalla } from "../lib/firma-dibujo.js";
import { pedirFirma, pedirFirmaDeFoto } from "./firma-panel.js";
import {
  elTeam, slugsDelTeam, oficinasParaElegir, agentesDe, miOficina, miId, TEAM, EXTERIOR,
} from "../lib/colegas.js";

const html = (c, ...v) => c.reduce((t, x, i) => t + x + (v[i] ?? ""), "");

function nodo(marca) {
  const molde = document.createElement("template");
  molde.innerHTML = marca.trim();
  return molde.content;
}

/* Bajar todo a una planilla. El Excel viejo dejó de ser la fuente de verdad, pero tiene
   que poder mirarse todo afuera de la app cuando haga falta. */
function bajarPlanilla(estado) {
  const seccion = nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">Bajar todo a una planilla</h2>
      <p class="apunte" style="margin-bottom:12px">
        Se abre con doble clic en Excel. Es una foto del momento: para trabajar, la app
        sigue siendo la que manda.
      </p>
      <div class="botonera" style="margin-top:0">
        <button class="boton" id="bajar-negocios">Los negocios</button>
        <button class="boton" id="bajar-cartera">La cartera</button>
      </div>
    </section>
  `);

  const bajar = (texto, nombre) => {
    const blob = new Blob([texto], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  seccion.getElementById("bajar-negocios").addEventListener("click", () =>
    bajar(negociosACsv(estado.datos.negocios), nombrePlanilla("negocios", estado.hoy)));
  seccion.getElementById("bajar-cartera").addEventListener("click", () =>
    bajar(carteraACsv(estado.datos.cartera), nombrePlanilla("cartera", estado.hoy)));

  return seccion;
}

const yaInstalada = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

/* Instalar la app en el celular, como Parecidas.

   Android avisa que se puede instalar UNA sola vez y en el momento que quiere; si no se
   atiende ese aviso, se pierde. Por eso se guarda al arrancar y se ofrece acá, cuando el
   usuario lo busca. En iPhone no existe ese aviso: hay que explicarle los dos toques. */
function instalar(estado) {
  if (yaInstalada()) {
    return nodo(html`
      <section class="tarjeta">
        <h2 class="titulo" style="font-size:17px;margin-bottom:6px">Ya la tenés instalada ✓</h2>
        <p class="apunte">Estás usando la app desde la pantalla de inicio.</p>
      </section>
    `);
  }

  const esIphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const seccion = nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">Instalarla en el celular</h2>
      <p class="apunte" style="margin-bottom:12px">
        Queda como una app más, con su ícono en la pantalla de inicio, sin la barra del
        navegador y andando aunque no tengas señal.
      </p>
      ${estado.instalador
        ? html`<button class="boton boton-primario" id="instalar">Instalar</button>`
        : esIphone
          ? html`<ol class="pasos">
               <li>Tocá el botón de <strong>Compartir</strong> (el cuadrito con la flecha para arriba).</li>
               <li>Bajá y elegí <strong>Agregar a inicio</strong>.</li>
             </ol>`
          : html`<ol class="pasos">
               <li>Tocá los <strong>tres puntitos</strong> de arriba a la derecha del navegador.</li>
               <li>Elegí <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla principal</strong>.</li>
             </ol>
             <p class="apunte">Si te aparece solo el aviso de Chrome, aceptalo y listo.</p>`}
    </section>
  `);

  const boton = seccion.getElementById("instalar");
  if (boton) {
    boton.addEventListener("click", async () => {
      const aviso = estado.instalador;
      if (!aviso) return;
      boton.disabled = true;
      aviso.prompt();
      await aviso.userChoice;
      estado.instalador = null;   // Android no lo deja usar dos veces
      estado.redibujar();
    });
  }
  return seccion;
}

/* El dia anterior, para cerrar el periodo de la categoria vieja sin superponerlo. */
function ayer(iso) {
  const fecha = new Date(`${iso}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() - 1);
  return fecha.toISOString().slice(0, 10);
}

const LINK_TOKEN =
  "https://github.com/settings/personal-access-tokens/new" +
  "?description=Como%20venimos" +
  "&target_name=juanandresotero";

export function dibujarAjustes(estado) {
  const trozo = document.createDocumentFragment();
  const yaTiene = Boolean(leerToken());

  trozo.append(nodo(html`
    <section style="margin-bottom:16px">
      <p class="etiqueta">Ajustes</p>
      <h1 class="titulo" style="font-size:27px;margin-top:4px">Permiso para guardar</h1>
    </section>

    <section class="tarjeta">
      <p class="apunte" style="margin-bottom:14px">
        La app necesita una <strong>llave</strong> para poder guardar tus cambios. Se crea
        una sola vez, sirve solo para este proyecto, y la podés anular cuando quieras.
      </p>
      <ol class="pasos">
        <li>Tocá el botón de abajo. Se abre GitHub.</li>
        <li>En <strong>Token name</strong> escribí <code>Como venimos</code>. GitHub no
            deja seguir si queda vacío.</li>
        <li>En <strong>Expiration</strong> elegí <strong>No expiration</strong>, así no
            tenés que rehacerla nunca.</li>
        <li>En <strong>Repository access</strong> elegí <strong>Only select
            repositories</strong> y marcá <strong>como-venimos</strong>.</li>
        <li>En <strong>Permissions → Repository permissions</strong>, buscá
            <strong>Contents</strong> y ponelo en <strong>Read and write</strong>.</li>
        <li>Abajo de todo, <strong>Generate token</strong>. Copiá el texto que aparece
            (empieza con <code>github_pat_</code>) y pegalo acá.</li>
      </ol>
      <a class="boton boton-primario" href="${LINK_TOKEN}" target="_blank" rel="noopener">
        Abrir GitHub para crear la llave
      </a>
    </section>

    <section class="tarjeta">
      <label class="etiqueta" for="campo-token">Pegá la llave acá</label>
      <input id="campo-token" class="campo" type="password" autocomplete="off"
             spellcheck="false" placeholder="${yaTiene ? "•••••• (ya hay una guardada)" : "github_pat_..."}">
      <div class="botonera">
        <button class="boton boton-primario" id="probar">Probar y guardar</button>
        ${yaTiene ? html`<button class="boton boton-borrar" id="borrar">Borrar la llave</button>` : ""}
      </div>
      <p id="resultado" class="apunte" style="margin-top:12px"></p>
    </section>

    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:8px">Qué puede hacer esta llave</h2>
      <p class="apunte">
        Solo leer y escribir archivos del repositorio <code>${REPO}</code>. No puede tocar
        nada más de tu cuenta. Queda guardada en este teléfono; si lo perdés, entrá a
        GitHub → Settings → Developer settings → Personal access tokens y borrala.
      </p>
    </section>
  `));

  trozo.append(instalar(estado));
  trozo.append(nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">¿Ves algo desactualizado?</h2>
      <p class="apunte" style="margin-bottom:12px">
        La app se pone al día sola. Si aun así ves algo viejo, esto borra la copia guardada
        en el teléfono y baja la última versión. No toca tus datos ni la llave.
      </p>
      <a class="boton" href="limpiar.html">Poner la app al día</a>
    </section>
  `));
  trozo.append(bajarPlanilla(estado));
  trozo.append(tuNegocio(estado));
  trozo.append(miTeam(estado));
  trozo.append(tuFirma(estado));
  trozo.append(cuentasParaCobrar(estado));

  const campo = trozo.getElementById("campo-token");
  const resultado = trozo.getElementById("resultado");

  trozo.getElementById("probar").addEventListener("click", async () => {
    const token = campo.value.trim() || leerToken();
    if (!token) {
      resultado.textContent = "Pegá la llave primero.";
      return;
    }
    resultado.textContent = "Probando…";
    const r = await probarToken(token);
    resultado.textContent = r.mensaje;
    resultado.style.color = r.ok ? "var(--azul)" : "var(--rojo-tinta)";
    if (r.ok) {
      guardarToken(token);
      campo.value = "";
      estado.token = token;
    }
  });

  const botonBorrar = trozo.getElementById("borrar");
  if (botonBorrar) {
    botonBorrar.addEventListener("click", () => {
      borrarToken();
      estado.token = "";
      resultado.textContent = "Llave borrada de este teléfono.";
    });
  }

  trozo.append(tuTelefono(estado));
  trozo.append(elDrive());
  trozo.append(laCopia(estado));
  return trozo;
}

/* ---------- La copia de seguridad ---------- */

/* Lo que se perdería si se borra la app, y cómo traerlo de vuelta.

   Los datos del negocio —cartera, negocios, ajustes, cálculos— viven en el repo y vuelven
   solos al reinstalar. Lo que NO vuelve es lo que nunca sale del teléfono: la firma, el
   historial de cartas oferta, las cuentas bancarias y los gastos personales.

   Juan lo preguntó con estas palabras: "me gustaría que si la borro esté todo respaldado,
   me refiero a mis datos de las propiedades; capaz claves y llaves no, pero sí todo lo
   demás". Las propiedades ya estaban cubiertas; esto es lo otro. */
function laCopia(estado) {
  const hay = respaldo.queHayGuardado();

  const seccion = nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:6px">Copia de seguridad</h2>
      <p class="apunte" style="margin-bottom:12px">
        Tus <strong>propiedades y negocios ya están respaldados</strong> en GitHub: si borrás
        la app y la volvés a instalar, vuelven solos. Esto es para lo que vive únicamente en
        este teléfono.
      </p>
      <div class="datos" id="copia-lista"></div>
      <div class="botonera" style="margin-top:14px">
        <button class="boton boton-primario" id="copia-bajar">Bajar una copia</button>
        <button class="boton" id="copia-cargar">Cargar una copia</button>
      </div>
      <p class="apunte" style="margin-top:12px">
        <strong>No entran</strong> ${escapar(respaldo.NO_ENTRA.join(", ").toLowerCase())}.
        Esas tres no son un dato: son una puerta. Con la llave se escribe en tu repo, con la
        firma se firma en tu nombre y con la cuenta se le dice a un cliente "transferí acá".
        Las tres se vuelven a cargar en un minuto.
      </p>
      <p class="apunte" style="margin-top:8px">
        Del historial de cartas se copia el registro pero <strong>no las firmas</strong> que
        lleva adentro.
      </p>
      <p class="apunte" style="margin-top:12px;color:var(--rojo-tinta)">
        Lo que sí va son tus gastos y tus saldos. Guardá ese archivo donde guardarías un
        resumen del banco.
      </p>
      <p class="apunte" id="copia-resultado" style="margin-top:10px"></p>
      <input type="file" id="copia-archivo" accept="application/json,.json" hidden>
    </section>
  `);

  const lista = seccion.getElementById("copia-lista");
  if (!hay.length) {
    lista.replaceWith(nodo(html`
      <p class="apunte">Todavía no hay nada guardado en este teléfono.</p>`));
  } else {
    /* Se muestra QUÉ hay antes de bajar nada: una copia que no se sabe qué trae adentro no
       tranquiliza a nadie. */
    lista.innerHTML = hay.map((x) => html`
      <div class="dato">
        <span class="dato-nombre">${escapar(x.nombre)}</span>
        <span class="dato-valor">${x.bytes > 1024
          ? `${Math.round(x.bytes / 1024)} KB`
          : `${x.bytes} B`}</span>
      </div>`).join("");
  }

  const resultado = seccion.getElementById("copia-resultado");

  seccion.getElementById("copia-bajar").addEventListener("click", async () => {
    const trozo = new Blob([respaldo.aTexto()], { type: "application/json" });
    await bajarArchivo(trozo, respaldo.nombreDelArchivo(estado.hoy));
  });

  const archivo = seccion.getElementById("copia-archivo");
  seccion.getElementById("copia-cargar").addEventListener("click", () => archivo.click());
  archivo.addEventListener("change", async () => {
    const elegido = archivo.files && archivo.files[0];
    if (!elegido) return;
    const puesto = respaldo.desdeTexto(await elegido.text());
    if (!puesto) {
      resultado.textContent = "Ese archivo no es una copia de esta app.";
      return;
    }
    resultado.textContent = `Listo: se restauraron ${puesto.claves.length} cosas. `
      + "Cerrá la app y volvé a abrirla para verlas.";
  });

  return seccion;
}

/* Las reglas del negocio, editables.

   La categoria lleva fecha de inicio a proposito: si pasa a ALTO en junio, los negocios
   de enero a mayo se tienen que seguir calculando al 45%. Sin eso, cambiar de categoria
   deforma todo el historico de un saque. */
function tuNegocio(estado) {
  const a = estado.datos.ajustes || {};
  const anio = estado.hoy.slice(0, 4);
  const objetivo = (a.objetivo_personal || {})[anio] || 0;
  const vigente = (a.categorias || []).find((c) => c.hasta === null) || {};
  const escalones = a.escalones || [];
  const prob = a.probabilidades_cierre || {};
  const defaults = a.defaults_comision || { venta: {}, alquiler: {} };

  const seccion = nodo(html`
    <section class="tarjeta" style="padding:0;overflow:hidden">
      <div class="campo-fila" style="background:var(--lienzo-2)">
        <label style="font-weight:700;color:var(--tinta)">Tu negocio</label>
      </div>
      <div id="campos-negocio"></div>
    </section>

    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px;margin-bottom:8px">Qué tan seguro es cada estado</h2>
      <p class="apunte" style="margin-bottom:12px">
        Con esto se calcula la capa 3 de Salud: cuánto vale hoy lo que tenés publicado.
        Cuando el robot junte unos meses de historia, estos números se van a poder medir
        en vez de estimar.
      </p>
      <div class="datos" id="campos-prob"></div>
    </section>
  `);

  const contenedor = seccion.getElementById("campos-negocio");
  const agregar = (etiqueta, tipo, valor, alCambiar, opciones, sufijo) => {
    const fila = document.createElement("div");
    fila.className = "campo-fila";
    const id = `aj-${etiqueta.replace(/\W+/g, "-").toLowerCase()}`;
    // Los montos van en un campo de texto para poder mostrarlos con los puntos de miles:
    // 65.000 se lee de un golpe y 65000 no, y <input type="number"> no admite el punto.
    const esMoneda = tipo === "moneda";
    fila.innerHTML = html`
      <label for="${id}">${etiqueta}${sufijo ? ` <span class="apunte">${sufijo}</span>` : ""}</label>
      ${opciones
        ? html`<select class="campo" id="${id}">
             ${opciones.map(([v, t]) => `<option value="${v}"${String(v) === String(valor) ? " selected" : ""}>${t}</option>`).join("")}
           </select>`
        : esMoneda
          ? html`<input class="campo" id="${id}" type="text" inputmode="decimal"
                   value="${valor === null || valor === undefined ? "" : plata(valor)}">`
          : html`<input class="campo" id="${id}" type="${tipo}" step="any" value="${valor ?? ""}">`}
    `;
    const control = fila.querySelector(".campo");
    // Los puntos de miles aparecen mientras se escribe, no al saltar de celda.
    if (esMoneda) formatearMientrasEscribe(control);
    control.addEventListener("change", () => {
      // El navegador avisa del cambio mientras se tipea el año. Una fecha a medio escribir
      // acá deja sin categoría vigente a todo el año y hace desaparecer la ganancia.
      if (tipo === "date" && !fechaRazonable(control.value)) return;
      if (esMoneda) alCambiar(numeroDesde(control.value));
      else alCambiar(tipo === "number" ? (control.value === "" ? null : Number(control.value)) : control.value);
      estado.redibujar();
    });
    contenedor.append(fila);
  };

  agregar(`Objetivo de facturación ${anio}`, "moneda", objetivo, (v) => {
    editarAjustes(estado, {
      objetivo_personal: { ...(a.objetivo_personal || {}), [anio]: v || 0 },
    });
  }, null, "USD");

  // Cambiar de categoria CIERRA la anterior en la fecha de hoy y abre la nueva. Si en vez
  // de eso se pisara la que habia, todos los negocios del año se recalcularian con la
  // tajada nueva y el historico quedaria deformado.
  agregar("Tu categoría hoy", null, vigente.categoria, (v) => {
    const escalon = escalones.find((e) => e.categoria === v);
    if (!escalon || escalon.categoria === vigente.categoria) return;
    const anteriores = (a.categorias || []).filter((c) => c.hasta !== null);
    if (vigente.categoria) anteriores.push({ ...vigente, hasta: ayer(estado.hoy) });
    editarAjustes(estado, {
      categorias: [...anteriores, {
        categoria: escalon.categoria,
        split_pct: escalon.split_pct,
        fee_mensual_usd: escalon.fee_mensual_usd,
        desde: estado.hoy,
        hasta: null,
      }],
    });
  }, escalones.map((e) => [e.categoria, `${e.categoria} · ${Math.round(e.split_pct * 100)}% · fee ${plata(e.fee_mensual_usd)}`]));

  // La fecha NO se carga a mano: la lleva la app sola. Cuando cambiás de categoría se
  // cierra la anterior en el día de hoy y se abre la nueva, así los negocios de antes
  // se siguen calculando con la tajada que tenías entonces. Pedirla a mano no aportaba
  // nada (siempre estuvo en RAP) y era la puerta por la que se coló el año 0001.

  const comision = (familia, puntas, etiqueta) =>
    agregar(etiqueta, "number", (defaults[familia] || {})[puntas], (v) => {
      editarAjustes(estado, {
        defaults_comision: {
          ...defaults,
          [familia]: { ...(defaults[familia] || {}), [puntas]: v },
        },
      });
    }, null, familia === "venta" ? "0,03 = 3% del precio" : "1 = un mes de alquiler");

  comision("venta", 1, "Venta, 1 punta");
  comision("venta", 2, "Venta, 2 puntas");
  comision("alquiler", 1, "Alquiler, 1 punta");
  comision("alquiler", 2, "Alquiler, 2 puntas");

  // Van firmando la ficha de renta que se le manda al cliente.
  const agente = a.agente || {};
  const datoAgente = (clave, etiqueta, tipo) =>
    agregar(etiqueta, tipo, agente[clave], (v) => {
      editarAjustes(estado, { agente: { ...agente, [clave]: v } });
    });

  datoAgente("nombre", "Tu nombre en la ficha del cliente", "text");
  datoAgente("oficina", "Tu oficina", "text");
  datoAgente("telefono", "Tu teléfono", "tel");

  const NOMBRE_ESTADO = {
    reservada: "Reservada",
    en_negociacion: "En negociación",
    publicada: "Publicada",
  };
  const contenedorProb = seccion.getElementById("campos-prob");
  for (const [clave, nombre] of Object.entries(NOMBRE_ESTADO)) {
    const fila = document.createElement("div");
    fila.className = "dato";
    fila.innerHTML = html`
      <span class="dato-nombre">${nombre}</span>
      <span class="dato-valor">
        <input class="campo" type="number" step="0.05" min="0" max="1"
               style="width:90px;margin:0;padding:6px 8px;text-align:right"
               value="${prob[clave] ?? ""}">
      </span>
    `;
    fila.querySelector("input").addEventListener("change", (evento) => {
      const valor = evento.target.value === "" ? 0 : Number(evento.target.value);
      editarAjustes(estado, {
        probabilidades_cierre: { ...prob, [clave]: valor },
      });
      estado.redibujar();
    });
    contenedorProb.append(fila);
  }

  // Si la fecha de la categoria deja al año en curso sin ninguna vigente, la ganancia de
  // todos los negocios de este año no se puede calcular. Se dice acá, donde se rompe.
  const alInicioDelAnio = `${anio}-01-01`;
  const hayVigente = (a.categorias || []).some(
    (c) => (!c.desde || c.desde <= estado.hoy) && (!c.hasta || c.hasta >= alInicioDelAnio)
  );
  if (!hayVigente) {
    const alarma = document.createElement("p");
    alarma.className = "aviso";
    alarma.style.margin = "0";
    alarma.textContent =
      `Con estas fechas, en ${anio} no tenés ninguna categoría vigente y tu ganancia no se `
      + `puede calcular. Revisá desde cuándo estás en la categoría de arriba.`;
    contenedor.append(alarma);
  }

  // Un resumen en criollo de lo que significan esos numeros juntos.
  const resumen = document.createElement("p");
  resumen.className = "apunte";
  resumen.style.padding = "12px 14px";
  resumen.style.margin = "0";
  resumen.style.background = "var(--lienzo)";
  const anteriores = (a.categorias || []).filter((c) => c.hasta !== null);
  resumen.textContent =
    `Hoy: ${vigente.categoria || "sin categoría"}, te quedás con ` +
    `${pct(vigente.split_pct || 0)} de lo que factura RE/MAX y pagás ` +
    `${plata(vigente.fee_mensual_usd || 0)} por mes de fee. `
    + (anteriores.length
      ? `Antes pasaste por ${anteriores.map((c) => c.categoria).join(", ")}; `
        + `esos negocios se siguen calculando con la tajada de entonces.`
      : `Si algún día cambiás, los negocios de antes se siguen calculando con el
         ${pct(vigente.split_pct || 0)} de ahora.`.replace(/\s+/g, " "));
  contenedor.append(resumen);

  return seccion;
}

/* ---------- Cuentas para cobrar ---------- */

/* Los datos bancarios NO van al repositorio.

   El repo de esta app es publico: cualquiera puede leer los archivos. Un objetivo de
   facturacion ahi adentro no le sirve a nadie, pero un numero de cuenta si — es la pieza
   que falta para hacerse pasar por el agente y mandarle a un cliente "cambio mi cuenta,
   transferi aca". Por eso se guardan en el telefono, como las preferencias de pantalla, y
   hay que cargarlas una vez en cada aparato. Para un dato bancario, es barato. */
/* El teléfono que va en la ficha del cliente y en la carta oferta.

   Vivía en `datos/ajustes.json`, que es público. Su teléfono solo no es un secreto —es el de
   trabajo— pero publicado JUNTO A sus cierres, sus comisiones y sus fechas es el material
   exacto para una estafa dirigida: alguien que lo llama sabiendo que cerró tal propiedad y
   por cuánto tiene la mitad del trabajo hecho. */
/* MI TEAM: quiénes son los tuyos.

   Se usa al referir una propiedad —"¿de qué oficina es?" → "Mi Team"— para no tener que
   buscar entre los 65 de tu oficina a los siete que ves todos los días.

   Se guarda por SLUG, que es la identidad estable de un agente en RE/MAX: "martin-sedes" no
   cambia porque alguien lo escriba con o sin tilde. Guardar nombres sueltos habría hecho que
   el team se rompiera solo el día que RE/MAX corrigiera un acento. */
/* Lo último que pasó con el team. Vive afuera de la función porque sumar o sacar a alguien
   redibuja la pantalla entera: si el mensaje viviera adentro, se borraría justo cuando hay
   que leerlo y sacar a alguien no daría ninguna señal de haber funcionado. */
let avisoDelTeam = "";

function miTeam(estado) {
  const guia = estado.datos.agentes_remax;
  const ajustes = estado.datos.ajustes || {};
  const mia = miOficina(guia, ajustes);
  const yo = miId(guia, ajustes);
  const equipo = elTeam(guia, ajustes);

  /* Se arranca mostrando TU oficina, que es de donde sale casi siempre. Las otras están
     igual: alguien se puede mudar de oficina y seguir siendo del equipo. */
  const oficinas = oficinasParaElegir(guia).filter(([v]) => v !== TEAM && v !== EXTERIOR);

  const seccion = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Mi Team</h2>
        <span class="apunte">${equipo.length} ${equipo.length === 1 ? "persona" : "personas"}</span>
      </div>
      <p class="apunte" style="margin-bottom:14px">
        Los que aparecen primero cuando referís una propiedad, para no buscarlos entre los
        cientos de agentes de RE/MAX.
      </p>
      <div class="lista" id="lista-team"></div>
      <div class="campo-fila" style="padding:12px 0 0">
        <label for="team-oficina">Agregar a alguien</label>
        <select class="campo" id="team-oficina">
          ${oficinas.map(([v, t]) =>
            `<option value="${escapar(v)}"${v === mia ? " selected" : ""}>${escapar(t)}</option>`).join("")}
        </select>
      </div>
      <div class="campo-fila" style="padding:6px 0 0">
        <select class="campo" id="team-agente"></select>
      </div>
      <div class="botonera" style="margin-top:10px">
        <button class="boton boton-primario" id="team-sumar">Sumar al team</button>
      </div>
      <p class="apunte" id="team-aviso" style="margin-top:10px">${escapar(avisoDelTeam)}</p>
    </section>
  `);

  const caja = seccion.getElementById("lista-team");
  const elegirOficina = seccion.getElementById("team-oficina");
  const elegirAgente = seccion.getElementById("team-agente");
  const aviso = seccion.getElementById("team-aviso");

  const guardar = (slugs, texto) => {
    editarAjustes(estado, { team: slugs });
    avisoDelTeam = texto;
    estado.redibujar();
  };

  if (!equipo.length) {
    caja.append(nodo(html`<p class="apunte">Todavía no hay nadie. Sumalos acá abajo.</p>`));
  }
  for (const a of equipo) {
    /* Vos podés estar en tu propio team —lo estás— pero no te aparecés como opción al referir
       una propiedad, porque no te la podés referir a vos mismo. Si no se dijera acá, la lista
       tendría un nombre más que la otra y parecería un error. */
    const sosVos = Boolean(yo) && a.id === yo;
    const fila = nodo(html`
      <div class="fila">
        <span class="fila-cuerpo">
          <span class="fila-titulo">${escapar(a.nombre)}${sosVos ? " · vos" : ""}</span>
          <span class="fila-sub">${sosVos
            ? "no aparecés al referir: no te la podés referir a vos mismo"
            : escapar(a.oficina || "")}</span>
        </span>
        <button class="filtro" data-sacar="${escapar(a.slug)}">Sacar</button>
      </div>
    `);
    fila.querySelector("[data-sacar]").addEventListener("click", () => {
      guardar(slugsDelTeam(ajustes).filter((s) => s !== a.slug), `${a.nombre} salió del team.`);
    });
    caja.append(fila);
  }

  /* Los que YA están no vuelven a ofrecerse: sumar dos veces a la misma persona la duplicaría
     en la lista de referidos. */
  const llenarAgentes = () => {
    const puestos = new Set(slugsDelTeam(ajustes));
    const libres = agentesDe(guia, elegirOficina.value, ajustes, yo)
      .filter((a) => !puestos.has(a.slug));
    elegirAgente.innerHTML = libres.length
      ? libres.map((a) => `<option value="${escapar(a.slug)}">${escapar(a.nombre)}</option>`).join("")
      : '<option value="">ya están todos</option>';
  };
  llenarAgentes();
  elegirOficina.addEventListener("change", llenarAgentes);

  seccion.getElementById("team-sumar").addEventListener("click", () => {
    const slug = elegirAgente.value;
    if (!slug) { aviso.textContent = "Elegí a alguien primero."; return; }
    // Sin esto, el mensaje anterior se queda pegado y contradice al nuevo.
    const nombre = elegirAgente.selectedOptions[0].textContent;
    guardar([...slugsDelTeam(ajustes), slug], `${nombre} entró al team.`);
  });

  return seccion;
}

/* EL PERMISO PARA SUBIR AL DRIVE. Hace falta para que los inventarios suban solos a
   INVENTARIOS, como los sube a mano hoy.

   Se guarda EN EL TELEFONO, no en el repositorio: no es un secreto —el ID de cliente de
   cualquier app web viaja a la vista en su HTML— pero es el número del proyecto de Google de
   Juan y este repositorio es público. */
function elDrive() {
  const puesto = googleId.leer();

  const seccion = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Subir al Drive</h2>
        <span class="apunte">solo en este aparato</span>
      </div>
      <p class="apunte" style="margin-bottom:14px">
        Para que los inventarios suban solos a tu carpeta <strong>INVENTARIOS</strong>, hay que
        crear un permiso una sola vez. Son diez minutos y no se paga nada.
      </p>
      <ol class="pasos">
        <li>Entrá a <strong>console.cloud.google.com</strong> con tu Gmail
            <code>juanandresotero@gmail.com</code>, no con la de RE/MAX: el permiso viejo
            estaba en un proyecto de RE/MAX Argentina y lo borraron (2026-12-22). Si te ofrece una prueba gratis de US$ 300,
            <strong>descartala</strong>: no hace falta.</li>
        <li>Arriba a la izquierda, donde dice el nombre del proyecto, tocá y elegí
            <strong>Proyecto nuevo</strong>. Ponele <strong>Como venimos</strong>, en
            Ubicación dejá <strong>Sin organización</strong> y creá.</li>
        <li>En el buscador de arriba escribí <strong>Google Drive API</strong>, entrá y tocá
            <strong>Habilitar</strong>.</li>
        <li>En el menú de la izquierda: <strong>APIs y servicios → Pantalla de
            consentimiento</strong>. Nombre de la app: <strong>Cómo venimos</strong>. En
            correo de asistencia y de contacto poné el tuyo. En
            <strong>Público / Audiencia</strong> elegí <strong>Externo</strong>. Después, en
            <strong>Público → Usuarios de prueba</strong>, agregá tu Gmail.</li>
        <li><strong>APIs y servicios → Credenciales → Crear credenciales → ID de cliente de
            OAuth</strong>. Tipo de aplicación: <strong>Aplicación web</strong>.</li>
        <li>En <strong>Orígenes autorizados de JavaScript</strong> tocá
            <strong>Agregar URI</strong> y pegá exactamente esto:<br>
            <code>https://juanandresotero.github.io</code><br>
            <strong>No</strong> hace falta llenar "URI de redireccionamiento".</li>
        <li>Tocá <strong>Crear</strong>. Te muestra un <strong>ID de cliente</strong> y un
            <strong>secreto</strong>. <strong>Copiá sólo el ID</strong> —el que termina en
            <code>.apps.googleusercontent.com</code>— y pegalo acá abajo. El secreto no lo
            necesitás y no lo pegues en ningún lado.</li>
      </ol>
      <div class="campo-fila" style="padding:0">
        <label for="google-cliente">ID de cliente</label>
        <input class="campo" id="google-cliente" type="text" spellcheck="false"
               placeholder="123456789-abc.apps.googleusercontent.com"
               value="${escapar(puesto)}">
      </div>
      <p class="apunte" id="google-aviso" style="margin-top:10px">${
        puesto
          ? (googleId.pareceValido(puesto) ? "Listo." : "Eso no parece un ID de cliente.")
          : ""}</p>
      <p class="apunte" id="google-guardado" style="margin-top:6px;word-break:break-all">${
        puesto ? `Guardado en este teléfono: ${escapar(puesto)}` : ""}</p>
      <p class="apunte" style="margin-top:12px">
        La app pide el permiso <strong>más chico que existe</strong>: sólo puede ver y tocar
        los archivos que ella misma crea. No puede ver el resto de tu Drive — ni los
        contratos, ni las carpetas de otros clientes.
      </p>
      <p class="apunte" style="margin-top:8px">
        La primera vez que subas algo, Google te va a preguntar si le das permiso a
        <strong>Cómo venimos</strong>. Decile que sí. El permiso dura una hora y se vuelve a
        pedir solo; no queda ninguna llave guardada en ningún lado.
      </p>
    </section>
  `);

  const campo = seccion.getElementById("google-cliente");
  const aviso = seccion.getElementById("google-aviso");
  const cualGuardo = seccion.getElementById("google-guardado");
  campo.addEventListener("change", () => {
    const guardado = googleId.guardar(campo.value);
    /* Se muestra entero: en el campo no entra, y un ID con una letra cambiada da
       "invalid_client" sin decir cuál. */
    cualGuardo.textContent =
      guardado ? `Guardado en este teléfono: ${guardado}` : "";
    if (!guardado) { aviso.textContent = "Sin ID: los inventarios no van a subir solos."; return; }
    aviso.textContent = googleId.pareceValido(guardado)
      ? "Listo. Probalo desde Herramientas → Inventarios."
      : "Eso no parece un ID de cliente. Tiene que terminar en .apps.googleusercontent.com";
  });
  return seccion;
}

function tuTelefono(estado) {
  const puesto = contacto.leer();
  const deAntes = ((estado.datos.ajustes || {}).agente || {}).telefono || "";

  const seccion = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Tu teléfono</h2>
        <span class="apunte">solo en este aparato</span>
      </div>
      <p class="apunte" style="margin-bottom:14px">
        El que sale en la ficha que le mandás a un cliente y al pie de la carta oferta.
        <strong>No se sube a GitHub</strong>: el repositorio es público, y tu teléfono ahí
        adentro junto a tus cierres y tus comisiones es lo que le falta a alguien para llamarte
        haciéndose pasar por el banco.
      </p>
      <div class="campo-fila" style="padding:0">
        <label for="mi-telefono">Teléfono</label>
        <input class="campo" id="mi-telefono" type="tel" inputmode="tel"
               placeholder="+598 99 616 633" value="${escapar(puesto.telefono || deAntes)}">
      </div>
      <p class="apunte" id="telefono-aviso" style="margin-top:10px"></p>
    </section>
  `);

  const campo = seccion.getElementById("mi-telefono");
  const aviso = seccion.getElementById("telefono-aviso");
  campo.addEventListener("change", () => {
    contacto.guardar({ telefono: campo.value.trim() });
    aviso.textContent = campo.value.trim() ? "Guardado en este teléfono." : "Sin teléfono.";
  });
  return seccion;
}

function cuentasParaCobrar(estado) {
  const guardadas = cuentas.leer();

  const seccion = nodo(html`
    <section class="tarjeta">
      <div class="tarjeta-titulo">
        <h2 class="titulo" style="font-size:17px">Cuentas para cobrar</h2>
        <span class="apunte">solo en este aparato</span>
      </div>
      <p class="apunte" style="margin-bottom:14px">
        Para adjuntarlas al texto que le mandás al cliente desde la calculadora de
        comisiones. <strong>No se suben a GitHub</strong>: el repositorio de esta app es
        público, y un número de cuenta ahí adentro es justo lo que le falta a alguien para
        mandarle a un cliente "cambió mi cuenta, transferí acá". Quedan en este teléfono,
        así que hay que cargarlas una vez en cada aparato.
      </p>
      <div id="cuentas"></div>
    </section>
  `);

  const contenedor = seccion.getElementById("cuentas");
  const CAMPOS = [
    ["titular", "A nombre de"],
    ["banco", "Banco"],
    ["pesos", "Cuenta en pesos"],
    ["dolares", "Cuenta en dólares"],
    ["nota", "Algo más (opcional)"],
  ];

  for (const [clave, nombre] of [["mia", "La tuya"], ["remax", "La de RE/MAX"]]) {
    const bloque = nodo(html`
      <p class="etiqueta" style="margin-top:14px">${escapar(nombre)}</p>
      <div class="lista" style="border-radius:12px" id="bloque-${clave}"></div>
    `);
    const caja = bloque.getElementById(`bloque-${clave}`);

    for (const [campo, etiqueta] of CAMPOS) {
      const fila = document.createElement("div");
      fila.className = "campo-fila";
      const id = `cuenta-${clave}-${campo}`;
      fila.innerHTML = html`
        <label for="${id}">${etiqueta}</label>
        <input class="campo" id="${id}" type="text"
               value="${escapar(guardadas[clave][campo] || "")}">
      `;
      fila.querySelector(".campo").addEventListener("change", (evento) => {
        const nuevas = cuentas.leer();
        nuevas[clave][campo] = evento.target.value;
        cuentas.guardar(nuevas);
        estado.redibujar();
      });
      caja.append(fila);
    }
    contenedor.append(bloque);
  }
  return seccion;
}

/* Tu firma, cargada UNA vez y usada en todas las cartas oferta.

   Vive en Ajustes y no adentro de la herramienta porque es un dato tuyo, no de una carta
   en particular. Antes solo se podia cargar la primera vez desde la carta oferta, y
   despues no habia forma de cambiarla: quedaba pegada la vieja para siempre.

   NUNCA sale del telefono. Es tu firma de puno y letra: no va al repositorio, que es
   publico, ni viaja en el enlace que se manda por WhatsApp. */
function tuFirma(estado) {
  const guardada = leerFirmaPropia();
  const firma = guardada ? deBytes(guardada.bytes) : null;

  const seccion = nodo(html`
    <section class="tarjeta">
      <h2 class="titulo" style="font-size:17px">Tu firma</h2>
      <p class="apunte" style="margin:4px 0 12px">Se usa en la carta oferta, en el renglón
        del DEPOSITARIO. La cargás una vez y queda.</p>

      <div class="caja-firma">
        <canvas class="caja-firma-lienzo" width="420" height="150"></canvas>
      </div>

      ${guardada && guardada.cuando
        ? `<p class="apunte" style="margin-top:6px">Cargada el ${escapar(guardada.cuando)}.</p>`
        : '<p class="apunte" style="margin-top:6px">Todavía no cargaste ninguna.</p>'}

      <div class="botonera">
        <button class="boton boton-chico boton-primario" id="firma-foto">
          ${firma ? "Cambiarla por una foto" : "Cargar desde una foto"}</button>
        <button class="boton boton-chico" id="firma-dedo">
          ${firma ? "Dibujarla de nuevo" : "Dibujarla con el dedo"}</button>
        ${firma ? '<button class="boton boton-chico boton-borrar" id="firma-borrar">Borrarla</button>' : ""}
      </div>

      <p class="apunte" style="margin-top:10px">Sirve una foto de tu firma en papel blanco
        —mejor con lapicera azul— o un PNG con el fondo transparente. Nunca sale de este
        teléfono: no se sube al repositorio ni viaja en el enlace que mandás.</p>
    </section>
  `);

  const lienzo = seccion.querySelector("canvas");
  const ctx = lienzo.getContext("2d");
  if (firma) {
    dibujarEn(ctx, firma, { x: 8, y: 8, ancho: lienzo.width - 16, alto: lienzo.height - 16 },
      { grosor: 4 });
  } else {
    ctx.strokeStyle = tintaDePantalla(lienzo);
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, lienzo.height - 28);
    ctx.lineTo(lienzo.width - 20, lienzo.height - 28);
    ctx.stroke();
  }

  const quedarse = (bytes) => {
    guardarFirmaPropia(bytes, estado.hoy);
    estado.redibujar();
  };

  seccion.getElementById("firma-foto").addEventListener("click",
    () => pedirFirmaDeFoto({ alFirmar: quedarse }));

  seccion.getElementById("firma-dedo").addEventListener("click",
    () => pedirFirma({ titulo: "Tu firma", pie: "La que va en el renglón del DEPOSITARIO", alFirmar: quedarse }));

  const borrar = seccion.getElementById("firma-borrar");
  if (borrar) {
    borrar.addEventListener("click", () => {
      if (!window.confirm("¿Borrar tu firma guardada?")) return;
      olvidarFirmaPropia();
      estado.redibujar();
    });
  }

  return seccion;
}
