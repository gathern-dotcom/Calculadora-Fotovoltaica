// Ficha para WhatsApp (1080 × 1350, formato 4:5): poca información y muy visible.
// Se dibuja en canvas con la letra corporativa (URW Gothic) y la foto de instalación de la propuesta.

const W = 1080;
const H = 1350;
const C = {
  azul: '#12305A',
  azulMedio: '#1C4F8C',
  azulLogo: '#0E4C8E',
  naranja: '#F08A00',
  naranjaClaro: '#F89633',
  amarillo: '#FFC93C',
  texto: '#12305A',
  gris: '#5B6B82',
  cielo: '#EAF3FC'
};
const LETRA = 'URWGothicFicha';

let recursos = null;
function cargarImagen(src) {
  return new Promise((ok, mal) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => mal(new Error(`No se pudo cargar ${src}`));
    im.src = src;
  });
}
async function cargarRecursos() {
  if (recursos) return recursos;
  const fuentes = [
    new FontFace(LETRA, 'url(/fonts/URWGothic-Book.ttf)', { weight: '400' }),
    new FontFace(LETRA, 'url(/fonts/URWGothic-Demi.ttf)', { weight: '700' }),
    new FontFace(LETRA, 'url(/fonts/URWGothic-DemiOblique.ttf)', { weight: '700', style: 'italic' })
  ];
  const cargadas = await Promise.all(fuentes.map(f => f.load().catch(() => null)));
  cargadas.filter(Boolean).forEach(f => document.fonts.add(f));
  const [foto, logo] = await Promise.all([cargarImagen('/propuesta/portada.jpg'), cargarImagen('/logo-sinergy.webp')]);
  recursos = { foto, logo, conLetra: cargadas.some(Boolean) };
  return recursos;
}

const f = (peso, tam, italica = false) => `${italica ? 'italic ' : ''}${peso} ${tam}px ${LETRA}, 'Century Gothic', 'Segoe UI', sans-serif`;
const numero = (v, dec = 0) => Number(v).toLocaleString('es-CO', { maximumFractionDigits: dec });

function rect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Ajusta el tamaño de letra para que el texto quepa en el ancho
function ajustar(ctx, texto, peso, tam, ancho, minimo = 20) {
  let t = tam;
  ctx.font = f(peso, t);
  while (t > minimo && ctx.measureText(texto).width > ancho) {
    t -= 2;
    ctx.font = f(peso, t);
  }
  return t;
}

// Parte un nombre largo en dos líneas
function lineasNombre(ctx, texto, ancho) {
  ctx.font = f(700, 76);
  if (ctx.measureText(texto).width <= ancho) return [texto];
  const palabras = texto.split(/\s+/);
  let mejor = [texto];
  let peor = Infinity;
  for (let i = 1; i < palabras.length; i++) {
    const a = palabras.slice(0, i).join(' ');
    const b = palabras.slice(i).join(' ');
    const m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
    if (m < peor) {
      peor = m;
      mejor = [a, b];
    }
  }
  return mejor;
}

// --- Íconos sencillos dibujados a mano ---
function iconoCasa(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#F4E9D8';
  ctx.fillRect(-34, 2, 68, 38);
  ctx.fillStyle = C.azulMedio;
  ctx.fillRect(-22, 14, 14, 26);
  ctx.fillRect(6, 14, 16, 12);
  ctx.fillStyle = C.azul;
  ctx.beginPath();
  ctx.moveTo(-44, 6);
  ctx.lineTo(0, -34);
  ctx.lineTo(44, 6);
  ctx.lineTo(36, 6);
  ctx.lineTo(0, -24);
  ctx.lineTo(-36, 6);
  ctx.closePath();
  ctx.fill();
  // panel en el techo
  ctx.fillStyle = '#2B6BC4';
  ctx.beginPath();
  ctx.moveTo(4, -22);
  ctx.lineTo(30, 0);
  ctx.lineTo(14, 0);
  ctx.lineTo(-10, -20);
  ctx.closePath();
  ctx.fill();
  // hoja
  ctx.fillStyle = '#5FB540';
  ctx.beginPath();
  ctx.ellipse(40, 26, 9, 17, 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
function iconoRayo(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const g = ctx.createLinearGradient(0, -40, 0, 40);
  g.addColorStop(0, C.amarillo);
  g.addColorStop(1, C.naranja);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(8, -40);
  ctx.lineTo(-22, 6);
  ctx.lineTo(-2, 6);
  ctx.lineTo(-10, 40);
  ctx.lineTo(22, -8);
  ctx.lineTo(2, -8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
function iconoPanel(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const p = [[-30, -30], [42, -30], [30, 30], [-42, 30]];
  ctx.fillStyle = '#1E57B0';
  ctx.beginPath();
  p.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#BFD6F5';
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    const t = i / 4;
    ctx.beginPath();
    ctx.moveTo(-30 + 72 * t, -30);
    ctx.lineTo(-42 + 72 * t, 30);
    ctx.stroke();
  }
  for (let j = 1; j < 3; j++) {
    const t = j / 3;
    ctx.beginPath();
    ctx.moveTo(-30 - 12 * t, -30 + 60 * t);
    ctx.lineTo(42 - 12 * t, -30 + 60 * t);
    ctx.stroke();
  }
  ctx.restore();
}
function iconoInversion(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(0, -22, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = f(700, 34);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('$', 0, -20);
  // mano
  ctx.beginPath();
  ctx.moveTo(-54, 28);
  ctx.lineTo(-30, 18);
  ctx.quadraticCurveTo(-14, 14, 0, 22);
  ctx.lineTo(14, 22);
  ctx.moveTo(-6, 34);
  ctx.lineTo(22, 34);
  ctx.quadraticCurveTo(36, 30, 52, 14);
  ctx.moveTo(-54, 52);
  ctx.lineTo(-34, 44);
  ctx.lineTo(16, 48);
  ctx.quadraticCurveTo(30, 46, 52, 14);
  ctx.stroke();
  ctx.restore();
}
function iconoUbicacion(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = C.naranja;
  ctx.beginPath();
  ctx.arc(0, -8, 15, Math.PI, 0);
  ctx.quadraticCurveTo(15, 6, 0, 22);
  ctx.quadraticCurveTo(-15, 6, -15, -8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, -8, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * datos: { cliente, ubicacion, kitCodigo, kitNombre, inversorKw, inversorMarca, paneles, panelW,
 *          baterias, kwhBateria, precio, etiquetaPrecio, validada }
 */
export async function dibujarFicha(datos) {
  const { foto, logo } = await cargarRecursos();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Fondo cielo claro
  const fondo = ctx.createLinearGradient(0, 0, 0, H);
  fondo.addColorStop(0, '#FFFFFF');
  fondo.addColorStop(0.55, C.cielo);
  fondo.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, W, H);

  // Foto de instalación a sangre, con borde inferior en curva (se omite la franja con el sello de la foto)
  const fotoY = 0;
  const fotoH = 640;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, fotoY);
  ctx.lineTo(W, fotoY);
  ctx.lineTo(W, fotoH - 70);
  ctx.bezierCurveTo(W * 0.7, fotoH + 10, W * 0.35, fotoH - 40, 0, fotoH - 10);
  ctx.closePath();
  ctx.clip();
  const sh = foto.height * 0.92;
  const escala = Math.max(W / foto.width, fotoH / sh);
  const dw = foto.width * escala;
  const dh = sh * escala;
  ctx.drawImage(foto, 0, 0, foto.width, sh, (W - dw) / 2, fotoY + (fotoH - dh), dw, dh);
  // Velo arriba para el logo y abajo-izquierda para el nombre
  const velo = ctx.createLinearGradient(0, 0, 0, fotoH);
  velo.addColorStop(0, 'rgba(255,255,255,0.97)');
  velo.addColorStop(0.2, 'rgba(255,255,255,0.75)');
  velo.addColorStop(0.36, 'rgba(255,255,255,0)');
  velo.addColorStop(0.45, 'rgba(18,48,90,0)');
  velo.addColorStop(1, 'rgba(18,48,90,0.92)');
  ctx.fillStyle = velo;
  ctx.fillRect(0, 0, W, fotoH);
  ctx.restore();
  // Franja naranja que sigue la curva
  ctx.strokeStyle = C.naranja;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(W, fotoH - 70);
  ctx.bezierCurveTo(W * 0.7, fotoH + 10, W * 0.35, fotoH - 40, 0, fotoH - 10);
  ctx.stroke();

  // Logo
  const lh = 104;
  const lw = (logo.width / logo.height) * lh;
  ctx.drawImage(logo, 56, 40, lw, lh);

  // Estado de la propuesta
  const estado = datos.validada ? '✓ Validado por Ingeniería' : 'Propuesta preliminar';
  ctx.font = f(700, 24);
  const ew = ctx.measureText(estado).width + 44;
  rect(ctx, W - 56 - ew, 64, ew, 52, 26);
  ctx.fillStyle = datos.validada ? '#149E60' : C.azul;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(estado, W - 56 - ew + 22, 91);

  // Cliente y ubicación sobre la foto
  ctx.textBaseline = 'alphabetic';
  const nombre = (datos.cliente || '').trim() || 'Su hogar con energía solar';
  const lineas = lineasNombre(ctx, nombre, W - 130);
  const tNombre = Math.min(...lineas.map(l => ajustar(ctx, l, 700, 76, W - 130, 44)));
  ctx.font = f(700, tNombre);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12;
  const baseNombre = fotoH - 120 - (datos.ubicacion ? 40 : 0);
  lineas.forEach((l, i) => ctx.fillText(l, 60, baseNombre - (lineas.length - 1 - i) * (tNombre + 8)));
  if (datos.ubicacion) {
    iconoUbicacion(ctx, 76, baseNombre + 52);
    ctx.font = f(700, 34);
    ctx.fillText(datos.ubicacion, 104, baseNombre + 62);
  }
  ctx.shadowBlur = 0;
  ctx.font = f(400, 17);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.textAlign = 'right';
  ctx.fillText('Imagen ilustrativa', W - 40, fotoH - 100);
  ctx.textAlign = 'left';

  // Tarjeta de 3 datos
  const ty = 662;
  const th = 250;
  ctx.shadowColor = 'rgba(18,48,90,0.18)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  rect(ctx, 40, ty, W - 80, th, 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowOffsetY = 0;
  const col = (W - 80) / 3;
  ctx.strokeStyle = '#C9D6E8';
  ctx.lineWidth = 3;
  [1, 2].forEach(i => {
    ctx.beginPath();
    ctx.moveTo(40 + col * i, ty + 40);
    ctx.lineTo(40 + col * i, ty + th - 40);
    ctx.stroke();
  });
  const celdas = [
    { icono: iconoCasa, grande: `Kit ${datos.kitCodigo}`, chico: datos.kitNombre },
    { icono: iconoRayo, grande: `${numero(datos.inversorKw, 1)} kW`, chico: datos.inversorMarca || 'Inversor' },
    { icono: iconoPanel, grande: `${datos.paneles} paneles`, chico: `de ${numero(datos.panelW)} W` }
  ];
  ctx.textAlign = 'center';
  celdas.forEach((c, i) => {
    const cx = 40 + col * i + col / 2;
    c.icono(ctx, cx, ty + 70, 1.0);
    ctx.fillStyle = C.texto;
    ajustar(ctx, c.grande, 700, 54, col - 40, 30);
    ctx.fillText(c.grande, cx, ty + 165);
    ajustar(ctx, c.chico || '', 700, 28, col - 36, 18);
    ctx.fillStyle = C.gris;
    ctx.fillText(c.chico || '', cx, ty + 207);
  });

  // Baterías (si el kit las trae), en una línea corta bajo la tarjeta
  let py = ty + th + 30;
  if (datos.baterias > 0) {
    const txt = `+ ${datos.baterias} ${datos.baterias === 1 ? 'batería' : 'baterías'} de litio de ${numero(datos.kwhBateria, 1)} kWh`;
    ctx.font = f(700, 30);
    ctx.fillStyle = C.azulMedio;
    ctx.fillText(txt, W / 2, py + 18);
    py += 50;
  } else py += 10;

  // Banda de precio
  const by = Math.max(py, 968);
  const bh = 184;
  rect(ctx, 40, by, W - 80, bh, 34);
  ctx.fillStyle = C.naranjaClaro;
  ctx.fill();
  rect(ctx, 47, by + 7, W - 94, bh - 14, 29);
  const banda = ctx.createLinearGradient(0, by, 0, by + bh);
  banda.addColorStop(0, C.azulMedio);
  banda.addColorStop(1, C.azul);
  ctx.fillStyle = banda;
  ctx.fill();
  iconoInversion(ctx, 150, by + bh / 2 + 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(250, by + 40);
  ctx.lineTo(250, by + bh - 40);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = f(700, 34);
  ctx.fillText(datos.etiquetaPrecio || 'Inversión', 286, by + 68);
  const precio = datos.precio ? `$${numero(datos.precio)}` : 'A cotizar';
  const tPrecio = ajustar(ctx, precio, 700, 84, W - 286 - 210, 50);
  ctx.font = f(700, tPrecio);
  ctx.fillText(precio, 286, by + 148);
  if (datos.precio) {
    const px = 286 + ctx.measureText(precio).width + 20;
    rect(ctx, px, by + 98, 116, 58, 29);
    ctx.fillStyle = C.amarillo;
    ctx.fill();
    ctx.fillStyle = C.azul;
    ctx.font = f(700, 32);
    ctx.textAlign = 'center';
    ctx.fillText('COP', px + 58, by + 139);
  }

  // Lema
  const ly = by + bh + 86;
  ctx.textAlign = 'center';
  ctx.font = f(700, 52, true);
  const a = 'Energía que ';
  const b = 'transforma';
  const wa = ctx.measureText(a).width;
  const wb = ctx.measureText(b).width;
  const x0 = W / 2 - (wa + wb) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = C.azul;
  ctx.fillText(a, x0, ly);
  ctx.fillStyle = C.naranja;
  ctx.fillText(b, x0 + wa, ly);
  ctx.strokeStyle = C.naranja;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0 + wa, ly + 18);
  ctx.quadraticCurveTo(x0 + wa + wb / 2, ly + 8, x0 + wa + wb + 6, ly + 14);
  ctx.stroke();

  // Pie
  ctx.textAlign = 'center';
  ctx.font = f(400, 24);
  ctx.fillStyle = C.gris;
  ctx.fillText('Llave en mano · WhatsApp 320 423 0843 · Pitalito, Huila', W / 2, H - 30);

  return canvas;
}

export async function descargarFicha(datos) {
  const canvas = await dibujarFicha(datos);
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
  const seguro = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const nombre = `Ficha_Sinergy_${seguro(datos.cliente) || 'Cliente'}_Kit_${seguro(datos.kitCodigo)}.png`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.download = nombre;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return nombre;
}
