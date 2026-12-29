// Lector mínimo de .xlsx (solo valores de celdas e imágenes ancladas), sin
// dependencias pesadas: un .xlsx es un zip de XML. Corre en el navegador y en Node.
import { unzipSync, strFromU8 } from 'fflate';

const decodificar = s =>
  String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

const textos = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decodificar(m[1])).join('');

function rutaRelativa(base, destino) {
  if (destino.startsWith('/')) return destino.slice(1);
  const partes = base.split('/').slice(0, -1);
  for (const p of destino.split('/')) {
    if (p === '..') partes.pop();
    else if (p !== '.') partes.push(p);
  }
  return partes.join('/');
}
function relaciones(archivos, parte) {
  const i = parte.lastIndexOf('/');
  const rels = `${parte.slice(0, i)}/_rels/${parte.slice(i + 1)}.rels`;
  const xml = archivos[rels] ? strFromU8(archivos[rels]) : '';
  return Object.fromEntries(
    [...xml.matchAll(/<Relationship\b([^>]*)\/?>/g)].map(m => {
      const id = m[1].match(/Id="([^"]+)"/)?.[1];
      const destino = m[1].match(/Target="([^"]+)"/)?.[1];
      return [id, rutaRelativa(parte, decodificar(destino || ''))];
    })
  );
}

/**
 * Lee un libro de Excel.
 * Devuelve { hojas: { [nombre]: { celdas: { B13: valor }, imagenes: [{ fila, columna, nombre, tipo, datos }] } } }
 * Las fechas quedan como número de serie de Excel (se convierten donde se sabe que son fechas).
 */
export function leerXlsx(buffer) {
  const archivos = unzipSync(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer));
  const leer = p => (archivos[p] ? strFromU8(archivos[p]) : null);
  if (!leer('xl/workbook.xml')) throw new Error('El archivo no es un libro de Excel (.xlsx) válido.');

  const compartidos = [...(leer('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textos(m[1]));
  const relLibro = relaciones(archivos, 'xl/workbook.xml');
  const hojas = {};
  for (const m of leer('xl/workbook.xml').matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const nombre = decodificar(m[1].match(/name="([^"]*)"/)?.[1] || '').trim();
    const rid = m[1].match(/r:id="([^"]+)"/)?.[1];
    const parte = relLibro[rid];
    const xml = parte && leer(parte);
    if (!xml) continue;
    const celdas = {};
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+\d+)"/)?.[1];
      if (!ref || !c[2]) continue;
      const tipo = c[1].match(/\bt="([^"]+)"/)?.[1];
      const v = c[2].match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let valor = null;
      if (tipo === 's') valor = compartidos[Number(v)] ?? null;
      else if (tipo === 'inlineStr') valor = textos(c[2]);
      else if (tipo === 'str') valor = v === undefined ? null : decodificar(v);
      else if (tipo === 'b') valor = v === '1';
      else if (tipo === 'e') valor = null;
      else if (v !== undefined && v !== '') valor = Number(v);
      if (valor !== null && valor !== '') celdas[ref] = valor;
    }
    // Imágenes ancladas en la hoja (dibujos)
    const imagenes = [];
    const relHoja = relaciones(archivos, parte);
    for (const d of xml.matchAll(/<drawing\b[^>]*r:id="([^"]+)"/g)) {
      const parteDib = relHoja[d[1]];
      const dib = parteDib && leer(parteDib);
      if (!dib) continue;
      const relDib = relaciones(archivos, parteDib);
      // Con o sin prefijo de espacio de nombres (Excel escribe xdr:, otras herramientas no)
      for (const a of dib.matchAll(/<(?:\w+:)?(oneCellAnchor|twoCellAnchor|absoluteAnchor)\b[\s\S]*?<\/(?:\w+:)?\1>/g)) {
        const fila = Number(a[0].match(/<(?:\w+:)?from>[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/)?.[1] ?? -1) + 1;
        const columna = Number(a[0].match(/<(?:\w+:)?from>[\s\S]*?<(?:\w+:)?col>(\d+)<\/(?:\w+:)?col>/)?.[1] ?? -1);
        const rid2 = a[0].match(/r:embed="([^"]+)"/)?.[1];
        const ruta = rid2 && relDib[rid2];
        if (!ruta || !archivos[ruta]) continue;
        const ext = ruta.split('.').pop().toLowerCase();
        imagenes.push({ fila, columna, nombre: ruta.split('/').pop(), tipo: ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : 'image/jpeg', datos: archivos[ruta] });
      }
    }
    hojas[nombre] = { celdas, imagenes };
  }
  return { hojas };
}
