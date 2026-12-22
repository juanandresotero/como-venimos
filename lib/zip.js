/* Un zip sin comprimir, hecho a mano.

   Un .docx es un zip con unos XML adentro. Para armarlo no hace falta una librería: alcanza
   con guardar cada archivo tal cual ("stored", sin compresión), que Word acepta. El texto de
   un inventario pesa unos pocos KB, así que comprimirlo no cambia nada. */

const TABLA = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = TABLA[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* Una fecha fija y válida (1/1/2026): con 0 algunos programas dicen que el zip está roto. */
const FECHA = ((2026 - 1980) << 9) | (1 << 5) | 1;

/* archivos: [{ nombre, datos }], con `datos` en texto o en bytes. Devuelve los bytes del zip. */
export function armarZip(archivos) {
  const texto = new TextEncoder();
  const partes = [];
  const indice = [];
  let lugar = 0;

  for (const { nombre, datos } of archivos) {
    const n = texto.encode(nombre);
    const d = typeof datos === "string" ? texto.encode(datos) : datos;
    const crc = crc32(d);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);          // versión necesaria
    local.setUint16(6, 0x0800, true);      // los nombres van en UTF-8
    local.setUint16(8, 0, true);           // sin comprimir
    local.setUint16(12, FECHA, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, d.length, true);
    local.setUint32(22, d.length, true);
    local.setUint16(26, n.length, true);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(14, FECHA, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, d.length, true);
    central.setUint32(24, d.length, true);
    central.setUint16(28, n.length, true);
    central.setUint32(42, lugar, true);

    partes.push(new Uint8Array(local.buffer), n, d);
    indice.push(new Uint8Array(central.buffer), n);
    lugar += 30 + n.length + d.length;
  }

  const largoIndice = indice.reduce((t, p) => t + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, largoIndice, true);
  fin.setUint32(16, lugar, true);

  const todo = [...partes, ...indice, new Uint8Array(fin.buffer)];
  const salida = new Uint8Array(todo.reduce((t, p) => t + p.length, 0));
  let i = 0;
  for (const p of todo) { salida.set(p, i); i += p.length; }
  return salida;
}
