// Estampa "D02-V2-2026 · Página X de Y" al pie de cada hoja, centrado y en naranja,
// cuando ya se conoce el total de páginas. (El número dinámico de @react-pdf/renderer
// desordena la paginación de este documento.)
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const NARANJA = rgb(0xd0 / 255, 0x6a / 255, 0x0c / 255);

/**
 * @param {ArrayBuffer|Uint8Array} pdfBytes  PDF sin numerar
 * @param {ArrayBuffer|Uint8Array} fuenteBytes  TTF de la fuente (URW Gothic Book)
 * @returns {Promise<Uint8Array>} PDF numerado
 */
export async function numerarPaginas(pdfBytes, fuenteBytes, codigo = 'D02-V2-2026') {
  const doc = await PDFDocument.load(pdfBytes);
  doc.registerFontkit(fontkit);
  const fuente = await doc.embedFont(fuenteBytes, { subset: true });
  const paginas = doc.getPages();
  const total = paginas.length;
  const tam = 7;
  paginas.forEach((p, i) => {
    const texto = `${codigo} · Página ${i + 1} de ${total}`;
    const ancho = fuente.widthOfTextAtSize(texto, tam);
    p.drawText(texto, { x: (p.getWidth() - ancho) / 2, y: 22, size: tam, font: fuente, color: NARANJA });
  });
  return doc.save();
}
