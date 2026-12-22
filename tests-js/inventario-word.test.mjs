/* El inventario en Word, para cuando se lo piden para editar.

   Juan: "si me piden el inventario para editar solo les puedo mandar hoy el pdf". El Word es
   una copia para que otro lo toque: lleva el mismo texto que el PDF, sin fotos (las fotos
   están en el link del Drive) y NO se sube al Drive. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, armarZip } from "../lib/zip.js";
import { armarWord, nombreArchivoWord } from "../lib/inventario-word.js";
import { nuevoAmbiente, nuevoItem } from "../lib/inventario.js";

/* Lee un zip SIN compresión, que es lo único que arma la app. Alcanza para mirar adentro. */
function leerZip(bytes) {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const archivos = {};
  let i = 0;
  while (vista.getUint32(i, true) === 0x04034b50) {
    const tamano = vista.getUint32(i + 18, true);
    const largoNombre = vista.getUint16(i + 26, true);
    const largoExtra = vista.getUint16(i + 28, true);
    const nombre = new TextDecoder().decode(bytes.subarray(i + 30, i + 30 + largoNombre));
    const desde = i + 30 + largoNombre + largoExtra;
    const datos = bytes.subarray(desde, desde + tamano);
    assert.equal(vista.getUint32(i + 14, true), crc32(datos), `CRC de ${nombre}`);
    archivos[nombre] = new TextDecoder().decode(datos);
    i = desde + tamano;
  }
  return archivos;
}

test("el CRC es el de siempre", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("el zip guarda cada archivo tal cual y cierra con el índice", () => {
  const zip = armarZip([
    { nombre: "a.txt", datos: "hola" },
    { nombre: "carpeta/b.xml", datos: "<x>ñ</x>" },
  ]);
  const adentro = leerZip(zip);
  assert.deepEqual(Object.keys(adentro), ["a.txt", "carpeta/b.xml"]);
  assert.equal(adentro["carpeta/b.xml"], "<x>ñ</x>");
  // El final del zip: la marca del índice, con los dos archivos contados.
  const vista = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(vista.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(vista.getUint16(zip.length - 12, true), 2);
});

const unInventario = () => {
  const living = nuevoAmbiente("living", "Living");
  living.items = [
    { ...nuevoItem("Paredes") },
    { ...nuevoItem("Ventanal"), estado: "detalles", detalle: "rayita < 2cm & mancha" },
    { ...nuevoItem("Silla"), cantidad: 4 },
  ];
  const vacio = nuevoAmbiente("cocina", "Cocina");
  vacio.items = [];
  return {
    id: "inv-x", fecha: "22.12.2026", direccion: "Camino Ariel 5088", unidad: "", barrio: "",
    edificio: "", link_fotos: "https://drive.google.com/drive/folders/abc?x=1&y=2",
    observaciones: "Todo bien.", firmas_arrendador: 2, firmas_arrendatario: 1,
    clausulas: ["Primera.", "Este inventario está formado por {HOJAS} hojas.", "  "],
    ambientes: [living, vacio],
  };
};

test("el Word es un .docx que Word reconoce", () => {
  const archivos = leerZip(armarWord(unInventario()));
  for (const parte of ["[Content_Types].xml", "_rels/.rels", "word/document.xml",
    "word/styles.xml", "word/_rels/document.xml.rels"]) {
    assert.ok(archivos[parte], `falta ${parte}`);
  }
  assert.match(archivos["[Content_Types].xml"], /wordprocessingml\.document\.main\+xml/);
});

test("lleva el mismo texto que el PDF, escapado, y sin los ambientes vacíos", () => {
  const doc = leerZip(armarWord(unInventario()))["word/document.xml"];
  assert.match(doc, /Inventario del inmueble/);
  assert.match(doc, /Camino Ariel 5088/);
  assert.match(doc, /Realizado el 22\.12\.2026/);
  assert.match(doc, /LIVING/);
  assert.doesNotMatch(doc, /COCINA/);
  assert.match(doc, /Silla x4/);
  assert.match(doc, /rayita &lt; 2cm &amp; mancha/);
  assert.match(doc, /Todo bien\./);
});

test("la cantidad de hojas la cuenta Word solo, y las cláusulas vacías no salen", () => {
  const doc = leerZip(armarWord(unInventario()))["word/document.xml"];
  assert.doesNotMatch(doc, /\{HOJAS\}/);
  assert.match(doc, /NUMPAGES/);
  assert.match(doc, /1\)/);
  assert.match(doc, /2\)/);
  assert.doesNotMatch(doc, /3\)/);
});

test("el link de las fotos se puede tocar, y las firmas son las que se pidieron", () => {
  const archivos = leerZip(armarWord(unInventario()));
  assert.match(archivos["word/_rels/document.xml.rels"],
    /Target="https:\/\/drive\.google\.com\/drive\/folders\/abc\?x=1&amp;y=2" TargetMode="External"/);
  assert.match(archivos["word/document.xml"], /<w:hyperlink r:id="rIdLink"/);
  const doc = archivos["word/document.xml"];
  assert.equal(doc.match(/Firma y aclaración/g).length, 3);
});

test("sin link no queda un link roto", () => {
  const archivos = leerZip(armarWord({ ...unInventario(), link_fotos: "" }));
  assert.doesNotMatch(archivos["word/document.xml"], /hyperlink/);
  assert.doesNotMatch(archivos["word/_rels/document.xml.rels"], /rIdLink/);
});

test("el archivo se llama como el PDF pero .docx", () => {
  assert.equal(nombreArchivoWord(unInventario()), "Inventario Camino Ariel 5088 22.12.2026.docx");
});
