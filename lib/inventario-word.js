/* El inventario en Word (.docx), para cuando se lo piden para editar.

   Juan: "si me piden el inventario para editar solo les puedo mandar hoy el pdf". El PDF es
   el que se firma; este es una COPIA PARA TOCAR. Por eso:

     - Lleva el mismo texto que el PDF, en el mismo orden: encabezado, una tabla por ambiente,
       observaciones, cláusulas, el link de las fotos y las rayas de firma.
     - No lleva las fotos: cien fotos adentro de un Word lo vuelven inmanejable para mandar, y
       ya están en el link del Drive, que va en el documento.
     - La cantidad de hojas (el {HOJAS} de las cláusulas) la cuenta Word solo, con un campo:
       si el otro le agrega texto, el número sigue siendo el de verdad.
     - No se sube al Drive. Se baja o se manda desde el teléfono y listo. */

import { armarZip } from "./zip.js";
import { comoSeLee, conCantidad, numerar, comoSeLlama, loQueSeImprime } from "./inventario.js";
import { cuantasFirmas, nombreArchivo } from "./inventario-pdf.js";

const AZUL = "002970";
const GRIS = "737373";
const FONDO = "EDF2FA";

// Medidas de Word: veinteavos de punto. A4 con 2 cm de margen.
const MARGEN = 1134;
const ANCHO = 11906 - MARGEN * 2;
const COL_ITEM = 2830;

/* Lo que no es texto válido en un XML (caracteres de control que se cuelan al pegar) rompe
   el archivo entero: Word dice "no se puede abrir". Se sacan antes de escapar. */
const escapar = (texto) => String(texto ?? "")
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* Un pedazo de texto con su formato. Los saltos de línea que escribió Juan se respetan. */
function run(texto, { negrita = false, tamano = 0, color = "", subrayado = false } = {}) {
  const formato = [
    negrita ? "<w:b/>" : "",
    color ? `<w:color w:val="${color}"/>` : "",
    tamano ? `<w:sz w:val="${tamano * 2}"/>` : "",
    subrayado ? `<w:u w:val="single"/>` : "",
  ].join("");
  const rPr = formato ? `<w:rPr>${formato}</w:rPr>` : "";
  const renglones = String(texto ?? "").split(/\r?\n/);
  return renglones.map((r, i) =>
    `<w:r>${rPr}${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${escapar(r)}</w:t></w:r>`).join("");
}

const parrafo = (contenido, { antes = 0, despues = 80, sangria = 0, conLoQueSigue = false } = {}) =>
  `<w:p><w:pPr>${conLoQueSigue ? "<w:keepNext/>" : ""}<w:spacing w:before="${antes}" w:after="${despues}"/>${
    sangria ? `<w:ind w:left="${sangria}" w:hanging="${sangria}"/>` : ""}</w:pPr>${contenido}</w:p>`;

const celda = (ancho, contenido, { fondo = "", juntas = 1 } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${juntas > 1 ? `<w:gridSpan w:val="${juntas}"/>` : ""}${
    fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fondo}"/>` : ""}</w:tcPr>${
    parrafo(contenido, { despues: 0 })}</w:tc>`;

/* Una tabla por ambiente. El título del ambiente es la primera fila y se repite arriba de
   cada hoja (como en el PDF), y ninguna fila se parte entre dos hojas. */
function tablaDeAmbiente(ambiente) {
  const borde = (lado) => `<w:${lado} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
  const filas = (ambiente.items || []).map((item) =>
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${
      celda(COL_ITEM, run(conCantidad(item), { negrita: true }))}${
      celda(ANCHO - COL_ITEM, run(comoSeLee(item)))}</w:tr>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/><w:tblLayout w:type="fixed"/>`
    + `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(borde).join("")}</w:tblBorders>`
    + `<w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>`
    + `</w:tblPr><w:tblGrid><w:gridCol w:w="${COL_ITEM}"/><w:gridCol w:w="${ANCHO - COL_ITEM}"/></w:tblGrid>`
    + `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${
      celda(ANCHO, run(ambiente.nombre.toUpperCase(), { negrita: true, color: AZUL }),
        { fondo: FONDO, juntas: 2 })}</w:tr>`
    + `${filas}</w:tbl>${parrafo("", { despues: 120 })}`;
}

/* La cláusula de las hojas: donde decía {HOJAS} va un campo que Word llena solo. */
function textoDeClausula(clausula) {
  const [antes, ...despues] = clausula.split("{HOJAS}");
  if (!despues.length) return run(clausula);
  return run(antes)
    + `<w:fldSimple w:instr=" NUMPAGES "><w:r><w:t>1</w:t></w:r></w:fldSimple>`
    + run(despues.join("{HOJAS}"));
}

function firmas(titulo, cuantas, { cierra = false } = {}) {
  const n = cuantasFirmas(cuantas);
  const rayas = Array.from({ length: n }, (_, i) =>
    parrafo(run("_________________________________"), { antes: 480, despues: 0, conLoQueSigue: true })
    + parrafo(run("Firma y aclaración", { tamano: 8, color: GRIS }),
      { despues: 0, conLoQueSigue: !(cierra && i === n - 1) })).join("");
  return parrafo(run(titulo, { negrita: true }), { antes: 240, despues: 0, conLoQueSigue: true }) + rayas;
}

function cuerpo(inventario, conLink) {
  const inv = { ...inventario, ambientes: numerar(loQueSeImprime(inventario)) };
  const partes = [
    parrafo(run("Inventario del inmueble", { negrita: true, tamano: 15, color: AZUL }), { despues: 60 }),
    parrafo(run(comoSeLlama(inv), { negrita: true, tamano: 12 }), { despues: 40 }),
    parrafo(run(`Realizado el ${inv.fecha || "—"}`, { color: GRIS })),
  ];
  if ((inv.aviso_reclamo || "").trim()) {
    partes.push(parrafo(run(inv.aviso_reclamo, { tamano: 8, color: GRIS }), { despues: 200 }));
  }

  for (const ambiente of inv.ambientes) partes.push(tablaDeAmbiente(ambiente));

  /* TODO EL FINAL VA JUNTO: observaciones, cláusulas, link y firmas, como en el PDF. Juan no
     quiere las firmas solas en una hoja: una hoja que dice sólo "Firma ____" no se entiende
     sola. Cada párrafo le pide a Word quedar en la misma hoja que el siguiente; si el bloque
     no entra ni en una hoja vacía, Word lo parte igual. */
  if ((inv.observaciones || "").trim()) {
    partes.push(parrafo(run("Observaciones", { negrita: true, tamano: 11 }), { antes: 120, conLoQueSigue: true }));
    partes.push(parrafo(run(inv.observaciones), { despues: 200, conLoQueSigue: true }));
  }

  (inv.clausulas || []).filter((c) => (c || "").trim()).forEach((clausula, i) => {
    const numero = `<w:r><w:rPr><w:b/></w:rPr><w:t>${i + 1})</w:t><w:tab/></w:r>`;
    partes.push(parrafo(numero + textoDeClausula(clausula),
      { sangria: 400, despues: 100, conLoQueSigue: true }));
  });

  if (conLink) {
    partes.push(parrafo(run("Las fotos en tamaño original:", { negrita: true }), { antes: 120, despues: 20, conLoQueSigue: true }));
    partes.push(parrafo(`<w:hyperlink r:id="rIdLink">${
      run(inv.link_fotos.trim(), { tamano: 8, color: "1A4DB3", subrayado: true })}</w:hyperlink>`,
      { conLoQueSigue: true }));
  }

  partes.push(firmas("Arrendador/a", inv.firmas_arrendador));
  partes.push(firmas("Arrendatario/a", inv.firmas_arrendatario, { cierra: true }));
  return partes.join("");
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";

/* Devuelve los bytes del .docx. */
export function armarWord(inventario) {
  const link = String(inventario.link_fotos || "").trim();
  const documento = `${XML}<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${cuerpo(inventario, Boolean(link))}`
    + `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${MARGEN}" w:right="${MARGEN}" `
    + `w:bottom="${MARGEN}" w:left="${MARGEN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`
    + `</w:body></w:document>`;

  const estilos = `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr>`
    + `<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="19"/>`
    + `<w:lang w:val="es-UY"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" `
    + `w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>`
    + `</w:styles>`;

  const relaciones = `${XML}<Relationships xmlns="${REL}">`
    + `<Relationship Id="rIdStyles" Type="${R}/styles" Target="styles.xml"/>`
    + (link ? `<Relationship Id="rIdLink" Type="${R}/hyperlink" Target="${escapar(link)}" TargetMode="External"/>` : "")
    + `</Relationships>`;

  return armarZip([
    {
      nombre: "[Content_Types].xml",
      datos: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
        + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
        + `<Default Extension="xml" ContentType="application/xml"/>`
        + `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>`
        + `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`
        + `</Types>`,
    },
    {
      nombre: "_rels/.rels",
      datos: `${XML}<Relationships xmlns="${REL}"><Relationship Id="rId1" `
        + `Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    { nombre: "word/document.xml", datos: documento },
    { nombre: "word/styles.xml", datos: estilos },
    { nombre: "word/_rels/document.xml.rels", datos: relaciones },
  ]);
}

export const TIPO_WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const nombreArchivoWord = (inv) => nombreArchivo(inv).replace(/\.pdf$/, ".docx");
