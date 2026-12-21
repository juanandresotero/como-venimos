/* Convierte los avisos de los negocios y los eventos del robot en una bandeja ordenada.

   El orden importa: lo primero que se ve al abrir la app tiene que ser lo que puede
   significar plata (un cierre detectado), no lo que es puro trabajo administrativo. */

import { PRECIO_NEGOCIADO_VISIBLE } from "./cartera.js";
import { PIDEN_VISTO_BUENO } from "./motor.js";
import { negocioAnteriorSinContestar } from "./cruce.js";

export const GRUPOS = {
  // Lo primero de todo: un negocio cuya propiedad ya se fue de RE/MAX. Es plata que hay
  // que terminar de cargar, no trabajo administrativo.
  cerrar_negocio: { nombre: "Negocios para cerrar: la propiedad ya no está publicada", orden: 0, urgente: true },
  /* Ya contesto que se vendio y la plata ya cuenta. Queda revisar que este todo bien y dar la
     ficha por completa: es el final del trabajo con ese negocio, no algo urgente. */
  cierre_por_revisar: { nombre: "Ya cobrados: revisá y dalos por completos", orden: 0.5, urgente: false },
  negocio_duplicado: { nombre: "Dos negocios abiertos sobre la misma propiedad", orden: 1, urgente: true },
  baja: { nombre: "Propiedades que se fueron de tu cartera", orden: 1, urgente: true },
  ficha_reabierta: { nombre: "La propiedad avanzó: hay datos nuevos para cargar", orden: 2, urgente: true },
  falta_precio_negociacion: { nombre: "En negociación: falta a qué precio", orden: 2, urgente: true },
  /* Va arriba y en rojo porque es plata mal contada, no un dato administrativo: un negocio
     con dos puntas cuando es una proyecta el doble de lo que va a entrar. */
  revisar_puntas: { nombre: "Confirmá si es una punta o dos", orden: 2.5, urgente: true },
  /* LO QUE LA APP HIZO SOLA: dio un negocio por caido, lo revivio, o abrio uno nuevo. Va
     arriba y en rojo porque son cambios de PLATA hechos sin preguntar, y se apagan con el
     "Esta bien" — antes el de caerse no se apagaba nunca. Lo pidio Juan: "que la app haga el
     cambio, pero que quede en avisos para yo darle el check bueno". */
  lo_hice_solo: { nombre: "Cambios que hice solo — dale el visto bueno", orden: 2.6, urgente: true },
  /* UNA DIRECCION QUE VUELVE A PUBLICARSE DESPUES DE UN NEGOCIO CERRADO. Es un negocio
     distinto, pero algo paso con el anterior y la app no lo puede saber: se pregunta. Rojo
     porque es una pregunta tuya, no una noticia. (Juan, 2026-11-18, Pastor 1200.) */
  que_paso_antes: { nombre: "¿Qué pasó con el negocio anterior?", orden: 2.7, urgente: true },
  firma_inventada: { nombre: "Dados por cobrados, pero la propiedad sigue viva", orden: 3, urgente: true },
  firma_futura: { nombre: "Con fecha de firma en el futuro", orden: 4, urgente: true },
  recalculo_distinto: { nombre: "La cuenta nueva no coincide con tu Excel", orden: 4, urgente: true },
  comision_absurda: { nombre: "Porcentaje de comisión imposible", orden: 5, urgente: true },
  separador_decimal: { nombre: "Coma decimal perdida en el Excel", orden: 6, urgente: true },
  aritmetica_no_cierra: { nombre: "La cuenta no cierra: ¿descuento o error?", orden: 7, urgente: false },
  fechas_al_reves: { nombre: "Fechas dadas vuelta", orden: 8, urgente: false },
  posible_cruce: { nombre: "Puede ser una propiedad de tu cartera", orden: 9, urgente: false },
  /* No es un error: es un negocio abierto del lado del comprador. Va en la bandeja porque
     una busqueda no figura en ninguna otra pantalla —la propiedad no es tuya— y es lo
     unico que se puede olvidar sin que nada lo recuerde. */
  busqueda_en_curso: { nombre: "Búsquedas en curso", orden: 9.5, urgente: false },
  /* Igual que una busqueda: no figura en ninguna otra pantalla salvo Cartera, y es lo unico
     que se puede olvidar sin que nada lo recuerde. */
  referida_en_curso: { nombre: "Propiedades que referiste", orden: 9.6, urgente: false },
  /* Una suplencia sin cobrar NO va a la bandeja: vive en Cartera, debajo de las busquedas y
     las referidas. Lo pidio Juan asi — "sacala de hoy y dejala solo en cartera" — porque
     estando en los dos lados la misma suplencia se cuenta dos veces y Hoy se llena de cosas
     que no hay que hacer HOY: una suplencia se cobra cuando el colega paga, no cuando la app
     lo recuerda.

     El aviso igual existe: se sigue viendo en "Qué falta acá" al abrir la ficha, que es
     donde vas cuando querés saber qué le falta a ESE negocio. Ver FUERA_DE_LA_BANDEJA. */
  suplencia_sin_cobrar: { nombre: "Suplencias sin cobrar", orden: 9.7, urgente: false },
  /* LO QUE PASA CON LO QUE REFERISTE. El robot le mira la cartera al colega —el no te cuenta
     como viene la cosa— y estos cuatro avisos son lo que encuentra. Van arriba de casi todo
     porque son plata en manos de otro: si no te enterás acá, no te enterás. */
  referida_candidata: { nombre: "¿Es la que le referiste?", orden: 4.1, urgente: false },
  referida_avanzo: { nombre: "Avanzó una que referiste", orden: 4.2, urgente: false },
  referida_se_fue: { nombre: "¿Cómo terminó la que referiste?", orden: 4.3, urgente: true },
  referida_cambio_precio: { nombre: "Le cambiaron el precio a una que referiste", orden: 9.8, urgente: false },
  alta: { nombre: "Propiedades nuevas sin origen", orden: 10, urgente: false },
  carga_inicial: { nombre: "Propiedades que hay que completar", orden: 11, urgente: false },
  posible_duplicado: { nombre: "¿Publicaste la misma propiedad dos veces?", orden: 12, urgente: false },
  origen_sin_clasificar: { nombre: "Sin clasificar de dónde salió", orden: 13, urgente: false },
  faltan_agentes: { nombre: "Sin agente vendedor ni comprador", orden: 14, urgente: false },
  sin_fecha_fin: { nombre: "Sin fecha de firma", orden: 15, urgente: false },
  falta_fecha_boleto: { nombre: "Sin fecha de boleto", orden: 16, urgente: false },
  falta_fecha_inicio: { nombre: "Sin fecha de inicio", orden: 17, urgente: false },
  falta_direccion: { nombre: "Sin dirección", orden: 18, urgente: false },
  falta_barrio: { nombre: "Sin barrio", orden: 19, urgente: false },
};

/* SOLO PARA MIRAR, no para hacer: cambios de precio, cambios de estado y reapariciones.

   El robot los detecta y quedan en el historial de la propiedad, pero NO van a la bandeja:
   ahi va lo que hay que hacer, y estos no piden nada. Juan: "que no me avise si hay cambios
   de precio, estado o reapariciones si es solo para chequeo".

   Lo que sí llega igual es lo que ESOS cambios destapan: si pasa a negociacion, aparece
   "falta a que precio" y "una punta o dos"; si vuelve al mercado, el negocio se da por caido
   y se avisa. El cambio en si no hace falta contarlo dos veces. */
const SOLO_PARA_MIRAR = new Set(["cambio_precio", "cambio_estado", "reaparecio"]);

/* Avisos de un negocio que se ven en su ficha pero NO en la bandeja de Hoy.

   Hoy es "qué hago hoy". Una suplencia sin cobrar no se resuelve hoy: se cobra el día que el
   colega paga. Y ya tiene su lugar en Cartera, debajo de las búsquedas y las referidas, que
   es donde Juan la buscó. Tenerla en los dos lados es contar lo mismo dos veces. */
const FUERA_DE_LA_BANDEJA = new Set(["suplencia_sin_cobrar"]);

const OTRO = { nombre: "Otros", orden: 99, urgente: false };

/* Los avisos que se muestran aunque el negocio este dado por completo. Ver el porque abajo,
   donde se usan. Que sea una lista y no un `if` suelto es para que el proximo caso se
   agregue aca y no repartido por el archivo. */
/* "¿Se vendio o se cayo?" tambien: sin contestarla, esa venta no suma en ningun lado. Y lo
   que la app hizo sola, por la misma razon: no es un dato que falte, es plata que se movio. */
const ATRAVIESAN_FICHA_COMPLETA = new Set(
  ["revisar_puntas", "lo_hice_solo", "comision_absurda", "cerrar_negocio", "firma_inventada"]);

function comoSeLlama(negocio) {
  return negocio.direccion || negocio.barrio || `Negocio ${negocio.id}`;
}

/* Los eventos que TODAVIA hay que atender.

   Vivia copiada en dos lados —`app.js` para el globito del contador y `vistas/hoy.js` para la
   lista— y eso ya se cobro una: al cambiar la regla en uno, el otro siguio con la vieja y la
   bandeja mostraba una cosa distinta del numero de al lado. Ahora esta una sola vez.

   LO DESPACHADO NO VUELVE. Antes un aviso que pedia el origen volvia si el origen seguia
   vacio, porque se despachaba con un boton suelto sin pensarlo. Desde 2026-12-21 se despacha
   guardando la ficha y contestando "sí, estoy seguro" a "esto queda como está": volver a
   pedirlo seria desobedecer esa respuesta. Los parametros extra quedan por compatibilidad. */
export function sinAtender(eventos, misDatos, _cartera) {
  const atendidos = new Set((misDatos || {}).eventos_atendidos || []);
  return (eventos || []).filter((e) => !atendidos.has(e.id));
}

/* Un aviso de un negocio que Juan dejo como esta. Se guarda el TEXTO del aviso: si la
   situacion cambia, el texto cambia y el aviso vuelve, porque ya es otra cosa. */
const quedoComoEsta = (negocio, aviso) =>
  ((negocio.avisos_como_estan || {})[aviso.tipo] ?? null) === aviso.detalle;

export function derivar(negocios, eventos, hoy, cartera) {
  const mapa = new Map();

  const agregar = (clave, item) => {
    const config = GRUPOS[clave] || OTRO;
    /* El item se lleva su grupo: sin eso, `accionesDe` no puede saber si este aviso pide un
       dato o es una noticia, y el boton diria lo mismo en los dos casos. */
    item.clave = clave;
    if (!mapa.has(clave)) {
      mapa.set(clave, {
        clave,
        nombre: config.nombre,
        orden: config.orden,
        urgente: config.urgente,
        items: [],
      });
    }
    mapa.get(clave).items.push(item);
  };

  /* Dos negocios ABIERTOS sobre la misma propiedad casi siempre es un duplicado: se toco
     "cargar otro negocio" sobre uno que ya existia. Que se alquile cinco veces al año es
     normal, pero esos negocios se van cerrando; dos abiertos a la vez, no.

     Esto se mira aca y no en `revisar()` porque hay que ver todos los negocios juntos. */
  const abiertosPorPropiedad = new Map();
  for (const negocio of negocios || []) {
    /* Un caido no es un negocio abierto: no puede hacer que otro figure como duplicado. */
    if (!negocio.entity_id_cartera) continue;
    if (negocio.estado === "cerrado" || negocio.estado === "caido") continue;
    const juntos = abiertosPorPropiedad.get(negocio.entity_id_cartera) || [];
    juntos.push(negocio);
    abiertosPorPropiedad.set(negocio.entity_id_cartera, juntos);
  }

  for (const negocio of negocios || []) {
    /* "Ficha completa" es la forma de decir "ya se, no me avises mas" — pero vale solo
       mientras la propiedad no se mueva. `ficha_vigente` lo tiene en cuenta. */
    if (negocio.ficha_vigente ?? negocio.ficha_completa) {
      /* SALVO los que no son "falta un dato" sino "este numero puede estar mal y vale
         plata". "Ficha completa" quiere decir "ya cargue todo lo que se puede cargar hoy",
         y las puntas no faltan: estan puestas con un valor por defecto que puede duplicar
         la ganancia proyectada sin que se note.

         Cuatro de los seis negocios en curso de Juan estaban asi el dia que se agrego este
         aviso: dados por completos, con dos puntas puestas solas y sin confirmar. Si esto
         respetara la marca, no habria visto ninguno. */
      for (const aviso of negocio.avisos || []) {
        if (!ATRAVIESAN_FICHA_COMPLETA.has(aviso.tipo)) continue;
        if (quedoComoEsta(negocio, aviso)) continue;
        agregar(aviso.tipo, {
          negocio_id: negocio.id,
          titulo: comoSeLlama(negocio),
          detalle: aviso.detalle,
        });
      }
      continue;
    }

    const hermanos = abiertosPorPropiedad.get(negocio.entity_id_cartera) || [];
    if (hermanos.length > 1) {
      agregar("negocio_duplicado", {
        negocio_id: negocio.id,
        titulo: comoSeLlama(negocio),
        detalle: `Hay ${hermanos.length} negocios abiertos sobre esta misma propiedad. `
          + `Si es uno solo, borrá el que sobra desde su ficha.`,
        fecha: negocio.fecha_fin,
      });
    }

    for (const aviso of negocio.avisos || []) {
      if (FUERA_DE_LA_BANDEJA.has(aviso.tipo)) continue;
      if (quedoComoEsta(negocio, aviso)) continue;
      agregar(aviso.tipo, {
        negocio_id: negocio.id,
        titulo: comoSeLlama(negocio),
        detalle: aviso.detalle,
        fecha: negocio.fecha_fin,
      });
    }
  }

  /* Una propiedad que entro en negociacion sin decir a que precio.

     El robot ve que paso a negociacion y anota la fecha, pero el precio que conoce es el
     PUBLICADO — y una oferta aceptada casi nunca es por ese numero. Mientras no se cargue,
     la proyeccion de lo que esta por cerrarse se calcula sobre un precio que ya no existe,
     que es justo donde mas duele equivocarse: es lo que esta mas cerca de entrar. */
  for (const propiedad of Object.values(cartera || {})) {
    if (!propiedad.activa || !PRECIO_NEGOCIADO_VISIBLE.has(propiedad.estado)) continue;
    if (propiedad.precio_negociacion) continue;
    // Lo dejó como está para ESTE paso. Si avanza (negociación → reservada), se pregunta de nuevo.
    if (propiedad.precio_como_esta === propiedad.estado) continue;
    const reservada = propiedad.estado === "reservada";
    const desde = reservada ? propiedad.fecha_reservada : propiedad.fecha_negociacion;
    agregar("falta_precio_negociacion", {
      entity_id: propiedad.entity_id,
      titulo: propiedad.direccion || "Propiedad sin dirección",
      detalle: `${reservada ? "Está reservada" : "Está en negociación"}`
        + `${desde ? ` desde el ${desde}` : ""}`
        + `. Publicada en ${Math.round(propiedad.precio || 0).toLocaleString("es-UY")}`
        + `. ¿A qué precio se está cerrando?`,
      fecha: propiedad.fecha_negociacion || null,
    });
  }

  /* Un aviso que PIDE algo tiene que callarse cuando ese algo ya esta cargado.

     Paso de verdad: Jose Batlle y Ordoñes 2500 seguia pidiendo el origen de la captacion
     con "Ref. Martin" ya puesto, y el usuario tuvo que tocar "Ya lo resolvi" para sacarse
     de encima un aviso que no correspondia. Los avisos del robot se agregaban sin mirar
     nunca si lo que pedian seguia faltando.

     Los otros avisos (cambio de precio, cambio de estado, baja) NO se resuelven solos:
     son noticias, y hay que darlas por vistas a mano. */
  const YA_NO_CORRESPONDE = {
    alta: (p) => Boolean(p && p.origen_captacion),
    carga_inicial: (p) => Boolean(p && p.origen_captacion),
    origen_sin_clasificar: (p) => Boolean(p && p.origen_captacion),
  };

  for (const evento of eventos || []) {
    if (evento.atendido) continue;
    /* Los que son sólo para mirar no entran: quedan en el historial de la propiedad y en la
       pantalla de la ficha, pero la bandeja es lo que hay que HACER. */
    if (SOLO_PARA_MIRAR.has(evento.tipo)) continue;
    /* LA BAJA DE UNA PROPIEDAD CON UN NEGOCIO ABIERTO YA LA PREGUNTA EL NEGOCIO. Es la misma
       pregunta —¿se vendio o se cayo?— y llegaba en dos tarjetas (San Fructuoso,
       2026-09-11). Al contestarla en el negocio, la baja queda despachada sola: ver
       `editarPropiedad`. Sin negocio abierto, o con uno ya cerrado de otra vuelta, la baja
       es la unica que pregunta y se queda. */
    if (evento.tipo === "baja" && abiertosPorPropiedad.has(evento.entity_id)) continue;
    const seResolvio = YA_NO_CORRESPONDE[evento.tipo];
    if (seResolvio && seResolvio((cartera || {})[evento.entity_id])) continue;
    agregar(evento.tipo, {
      eventos: [evento.id],
      entity_id: evento.entity_id,
      /* Los avisos de una REFERIDA no hablan de una propiedad de tu cartera sino de un
         NEGOCIO tuyo en la cartera de otro. Sin esto el botón no sabría a qué ficha ir. */
      negocio_id: evento.negocio_id || null,
      titulo: evento.direccion || evento.titulo || "Propiedad",
      detalle: describirEvento(evento),
      fecha: evento.fecha,
    });
  }

  /* Una propiedad nueva en una direccion donde ya hubo un negocio cerrado: se pregunta que
     paso. Una sola vez por propiedad; ver `negocioAnteriorSinContestar`. */
  for (const propiedad of Object.values(cartera || {})) {
    if (propiedad.que_paso_como_esta) continue;
    const anterior = negocioAnteriorSinContestar(propiedad, negocios, cartera);
    if (!anterior) continue;
    agregar("que_paso_antes", {
      entity_id: propiedad.entity_id,
      titulo: propiedad.direccion || "Propiedad sin dirección",
      detalle: `Esta dirección ya tuvo un negocio cerrado (${comoSeLlama(anterior)}, `
        + `${anterior.fecha_fin}).`,
      fecha: propiedad.visto_primera_vez,
    });
  }

  return [...mapa.values()].sort((a, b) => a.orden - b.orden);
}

/* UNA TARJETA POR PROPIEDAD.

   `derivar` devuelve un pendiente por problema, agrupado por tipo. Eso es lo que se prueba y no
   cambia. Juan pidio que una propiedad con varias novedades llegue en UNA sola notificacion
   —"si tiene que preguntar varias cosas, todas dentro de la misma"— y que lo que le toca a el
   vaya en rojo. Esto re-agrupa esos mismos pendientes:

   - un aviso con `entity_id` pertenece a esa propiedad;
   - un aviso de un NEGOCIO pertenece a la propiedad a la que esta enganchado (antes eran
     claves distintas, `n:` y `p:`, y por eso una propiedad y su negocio llegaban por separado);
   - una REFERIDA trae a la vez su negocio y la propiedad DEL COLEGA: manda el negocio;
   - un negocio sin propiedad en la cartera (busqueda, suplencia, uno viejo) es su propia tarjeta.

   Es presentacion, no dato: por eso vive aparte y no adentro de `derivar`. */
const estaAbierto = (n) => n.estado !== "cerrado" && n.estado !== "caido";

/* Los avisos que PIDEN un dato concreto (el origen de la captacion). Van en ROJO como todo lo
   que pide un cambio: lo pidio Juan, "las cosas que requieren cambios que esten escritas de
   color rojo" (2026-12-21). */
const PIDEN_UN_DATO = new Set(["alta", "carga_inicial", "origen_sin_clasificar"]);

export function tarjetas(grupos, negocios) {
  const porId = new Map((negocios || []).map((n) => [n.id, n]));
  const abiertoDe = new Map();
  for (const n of negocios || []) {
    if (n.entity_id_cartera && estaAbierto(n) && !abiertoDe.has(n.entity_id_cartera)) {
      abiertoDe.set(n.entity_id_cartera, n.id);
    }
  }

  const mapa = new Map();
  for (const grupo of grupos) {
    for (const item of grupo.items) {
      const negocio = item.negocio_id ? porId.get(item.negocio_id) : null;
      let clave;
      let propiedad = null;
      if (item.negocio_id && item.entity_id) {
        clave = `n:${item.negocio_id}`;
      } else if (item.entity_id) {
        propiedad = item.entity_id;
        clave = `p:${propiedad}`;
      } else if (negocio && negocio.entity_id_cartera) {
        propiedad = negocio.entity_id_cartera;
        clave = `p:${propiedad}`;
      } else {
        clave = `n:${item.negocio_id}`;
      }

      if (!mapa.has(clave)) {
        mapa.set(clave, {
          clave,
          titulo: item.titulo,
          entity_id: propiedad,
          negocio_id: propiedad ? (abiertoDe.get(propiedad) || null) : item.negocio_id,
          orden: grupo.orden,
          urgente: false,
          lineas: [],
        });
      }
      const tarjeta = mapa.get(clave);
      // Sin negocio abierto, el toque abre el negocio cuyo aviso hay que revisar.
      if (!tarjeta.negocio_id && item.negocio_id) tarjeta.negocio_id = item.negocio_id;
      const rojo = grupo.urgente || PIDEN_UN_DATO.has(item.clave);
      tarjeta.lineas.push({ ...item, grupo: grupo.nombre, urgente: rojo });
      if (rojo) tarjeta.urgente = true;
      tarjeta.orden = Math.min(tarjeta.orden, grupo.orden);
    }
  }

  const lista = [...mapa.values()];
  // Adentro: lo rojo primero. `sort` es estable, asi que se conserva el orden de los grupos.
  for (const t of lista) t.lineas.sort((a, b) => Number(b.urgente) - Number(a.urgente));
  // Afuera: las rojas primero; despues, por el aviso mas urgente que traen.
  return lista.sort((a, b) =>
    (Number(b.urgente) - Number(a.urgente)) || (a.orden - b.orden)
    || String(a.titulo).localeCompare(String(b.titulo)));
}

/* La bandeja tal cual se muestra. Es la unica puerta: nadie llama a `derivar` por su
   cuenta.

   Existe porque el globito rojo del menu y el "⚠ Atencion N" del titulo contaban lo
   mismo por caminos separados y se terminaron separando. */
export function bandeja(negocios, eventos, hoy, cartera) {
  return tarjetas(derivar(negocios, eventos, hoy, cartera), negocios);
}

// Se cuentan tarjetas, no avisos: una propiedad con tres novedades es una sola cosa para revisar.
/* Lo que la bandeja le pide a UNA ficha: las lineas de las tarjetas de ese negocio o de esa
   propiedad. La ficha de un negocio ve tambien lo de su propiedad (el precio al que se cierra,
   el origen), porque Juan carga todo desde ahi. */
export function lineasDe(lista, { negocio_id = null, entity_id = null } = {}) {
  return lista
    .filter((t) => (negocio_id && t.negocio_id === negocio_id) || (entity_id && t.entity_id === entity_id))
    .flatMap((t) => t.lineas);
}

export function cuantosPendientes(lista) {
  return lista.length;
}

/* Que se puede hacer con un pendiente.

   Devuelve una LISTA, no una sola accion. Existe por un error concreto: la pantalla
   elegia el boton con un if/else de tres ramas, y un aviso del robot trae sus eventos
   Y TAMBIEN `entity_id`. Como el evento se preguntaba primero, esos avisos ofrecian
   unicamente "Ya lo resolvi" y no habia forma de abrir la propiedad para arreglar lo
   que el aviso estaba senalando. Se veia como un boton que no hace nada.

   Un pendiente puede habilitar dos cosas a la vez: ir a arreglarlo y darlo por visto.
   Son cosas distintas y ninguna reemplaza a la otra. */
/* Los avisos que PIDEN un dato concreto. En estos, "Ya lo resolví" es una mentira posible:
   apaga el aviso aunque el dato siga faltando, y despues nadie lo vuelve a pedir nunca.

   Paso de verdad: Juan despacho quince avisos, y dos de ellos —Juana de Ibarbourou 200 y
   Minas 1600— quedaron sin el origen de la captacion. De ese dato sale la regla de comision,
   asi que esas dos propiedades proyectaban plata con una regla inventada y la app ya no se lo
   iba a pedir mas.

   Para estos, el boton dice lo que de verdad hace. */
export function accionesDe(item) {
  /* LOS QUE SE CONTESTAN CON "ESTA BIEN": lo que la app hizo sola, y un cierre que el portal
     todavia no confirma. En los dos el hecho YA ocurrio —no es un dato que falte— asi que el
     boton que resuelve no abre nada, lo aprueba. Abrirlo queda de segunda, por si lo quiere
     mirar o deshacer desde la ficha. */
  const campo = PIDEN_VISTO_BUENO[item.clave];
  if (campo && item.negocio_id) {
    return [
      { tipo: "visto-bueno", destino: item.negocio_id, campo, texto: "Está bien" },
      { tipo: "ficha", destino: item.negocio_id, texto: "Abrir" },
    ];
  }

  const acciones = [];
  if (item.negocio_id) {
    acciones.push({ tipo: "ficha", destino: item.negocio_id, texto: "Abrir y completar" });
  } else if (item.entity_id) {
    acciones.push({ tipo: "propiedad", destino: item.entity_id, texto: "Ver y editar" });
  }
  /* UN DUPLICADO SE CONTESTA CON SI O NO, y de eso depende la plata que proyecta.

     El robot, al detectarlo, ya lo saca de la proyeccion: es lo prudente, porque contar dos
     veces la misma propiedad infla los numeros. Pero si son DOS distintas —pasa: dos unidades
     en el mismo edificio al mismo precio— hay que poder devolverla. */
  /* "¿ES LA QUE LE REFERISTE?" SE CONTESTA CON SI O NO, y nada más — el que sabe es el
     colega, así que Juan le pregunta y vuelve con la respuesta.

     Con un SÍ quedan enganchadas y de ahí en adelante la app le sigue el rastro sola. Con un
     NO esa propiedad queda descartada para siempre: preguntar dos veces lo mismo es hacerle
     llamar al colega dos veces. */
  if (item.clave === "referida_candidata" && item.negocio_id && item.entity_id) {
    return [
      { tipo: "es-la-referida", destino: item, texto: "Sí, es esa" },
      { tipo: "no-es-la-referida", destino: item, texto: "No" },
    ];
  }

  if (item.clave === "posible_duplicado" && item.entity_id) {
    return [
      { tipo: "cuenta", destino: item.entity_id, texto: "Son dos distintas" },
      { tipo: "no-cuenta", destino: item.entity_id, texto: "Es la misma" },
    ];
  }
  if (item.eventos && item.eventos.length) {
    acciones.push({
      tipo: "atendido",
      destino: item.eventos,
      texto: PIDEN_UN_DATO.has(item.clave) ? "No lo voy a cargar" : "Ya lo resolví",
    });
  }
  return acciones;
}

function describirEvento(evento) {
  const d = evento.detalle || {};
  switch (evento.tipo) {
    case "baja":
      return d.desenlace_propuesto === "vendida"
        ? "Estaba reservada y desapareció. Lo más probable es que se haya vendido."
        : "Desapareció de RE/MAX. ¿Se cayó o se vendió igual?";
    case "cambio_precio":
      return `${Math.round(d.antes).toLocaleString("es-UY")} → ${Math.round(d.ahora).toLocaleString("es-UY")} ${d.moneda || ""}`.trim();
    case "cambio_estado":
      return `Pasó de ${(d.antes || "").replace("_", " ")} a ${(d.ahora || "").replace("_", " ")}`;
    case "posible_duplicado":
      return "Misma dirección y mismo precio que otra. ¿Es la misma publicada dos veces?";
    case "carga_inicial":
    case "alta":
      return "Falta cargar de dónde salió la captación.";
    /* Los del robot que miran la cartera del colega ya vienen con el texto escrito: ahí el
       detalle es una frase, no un objeto de datos, porque lo que hay que decir depende de lo
       que vio ese día y no de un molde fijo. */
    case "referida_candidata":
    case "referida_avanzo":
    case "referida_se_fue":
    case "referida_cambio_precio":
      return typeof d === "string" ? d : (evento.detalle || "");
    default:
      return evento.titulo || "";
  }
}
