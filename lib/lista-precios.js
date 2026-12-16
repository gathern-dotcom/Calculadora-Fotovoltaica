// =========================================================================
// Lista de precios del proveedor: leer lo que se pega desde Excel o un CSV,
// compararlo con lo que hay y exportarlo. Funciones puras.
// =========================================================================

import { aNumero } from './factura.js';

export const CATEGORIAS = ['Paneles', 'Inversores', 'Baterías', 'Estructura', 'Cable', 'Cajas combinadoras', 'Protecciones', 'Monitoreo', 'Otros'];

const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function categoriaDe(descripcion) {
  const d = sinTildes(descripcion);
  if (/caja combinadora|combiner/.test(d)) return 'Cajas combinadoras';
  if (/monitoreo|wifi/.test(d)) return 'Monitoreo';
  // estructura antes que paneles: "soporte para panel" es estructura
  if (/riel|rail|clamp|soporte|foot|hanger|perno|tornillo|clip|gancho|hook|brazo|empalme|splice/.test(d)) return 'Estructura';
  if (/\bpanel/.test(d)) return 'Paneles';
  if (/bateri/.test(d)) return 'Baterías';
  if (/inversor/.test(d)) return 'Inversores';
  if (/cable/.test(d)) return 'Cable';
  if (/breaker|fusible|dps|interruptor|seccionador|proteccion/.test(d)) return 'Protecciones';
  return 'Otros';
}

// Divide una línea respetando comillas ("1,2"; "texto; con punto y coma")
function dividir(linea, sep) {
  const celdas = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (c === '"') {
      if (comillas && linea[i + 1] === '"') { actual += '"'; i++; } else comillas = !comillas;
    } else if (c === sep && !comillas) {
      celdas.push(actual.trim());
      actual = '';
    } else actual += c;
  }
  celdas.push(actual.trim());
  return celdas;
}

const ES_CODIGO = /^[A-Za-z]{1,5}-?\d{1,6}[A-Za-z]?$/;
const ES_DINERO = v => /^\$?\s*-?[\d.,\s]+$/.test(String(v).trim()) && /\d/.test(v);

/**
 * Lee texto pegado de Excel (tabulado) o un CSV (; o ,).
 * Con encabezados reconoce: código, descripción, categoría, precio (sin IVA), precio con IVA.
 * Sin encabezados: el primer código tipo FO338, la primera descripción y los dos primeros valores = precio y con IVA.
 * @returns {{ filas: Array<{codigo, descripcion, categoria, precio, precio_iva}>, errores: string[] }}
 */
export function parsearLista(texto) {
  const lineas = String(texto || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const errores = [];
  if (!lineas.length) return { filas: [], errores: ['No hay datos.'] };
  const sep = lineas.some(l => l.includes('\t')) ? '\t' : lineas[0].split(';').length >= lineas[0].split(',').length ? ';' : ',';
  const tabla = lineas.map(l => dividir(l, sep));

  // ¿Hay encabezados?
  const enc = tabla[0].map(sinTildes);
  const col = nombres => enc.findIndex(h => nombres.some(n => h === n || h.startsWith(n)));
  let mapa = null;
  if (enc.some(h => /^codigo|^cod\b|^ref/.test(h))) {
    const iva = enc.findIndex(h => /iva/.test(h) && !/sin/.test(h)); // "precio con IVA", no "precio sin IVA"
    mapa = {
      codigo: col(['codigo', 'cod', 'referencia', 'ref']),
      descripcion: col(['descripcion', 'nombre', 'producto', 'item']),
      categoria: col(['categoria', 'grupo', 'tipo']),
      precio: enc.findIndex((h, i) => i !== iva && /precio|valor|costo/.test(h)),
      precio_iva: iva
    };
    tabla.shift();
  }

  const vistos = new Set();
  const filas = [];
  tabla.forEach((celdas, n) => {
    const linea = n + (mapa ? 2 : 1);
    let codigo, descripcion, categoria, precioTxt, ivaTxt;
    if (mapa) {
      codigo = celdas[mapa.codigo];
      descripcion = mapa.descripcion >= 0 ? celdas[mapa.descripcion] : '';
      categoria = mapa.categoria >= 0 ? celdas[mapa.categoria] : '';
      precioTxt = mapa.precio >= 0 ? celdas[mapa.precio] : '';
      ivaTxt = mapa.precio_iva >= 0 ? celdas[mapa.precio_iva] : '';
    } else {
      const iCod = celdas.findIndex(c => ES_CODIGO.test(c));
      if (iCod < 0) return; // filas de título o vacías
      codigo = celdas[iCod];
      const resto = celdas.slice(iCod + 1).filter(c => c !== '' && c !== '$');
      descripcion = resto.find(c => !ES_DINERO(c)) || '';
      const valores = resto.filter(c => ES_DINERO(c));
      [precioTxt, ivaTxt] = valores;
    }
    codigo = String(codigo || '').trim().toUpperCase();
    if (!codigo) return;
    if (!ES_CODIGO.test(codigo)) return errores.push(`Línea ${linea}: "${codigo}" no parece un código (ej. FO338).`);
    if (vistos.has(codigo)) return errores.push(`Línea ${linea}: el código ${codigo} está repetido.`);
    vistos.add(codigo);
    const precio = precioTxt ? aNumero(precioTxt) : null;
    const precioIva = ivaTxt ? aNumero(ivaTxt) : null;
    if ((precioTxt && (precio === null || precio < 0)) || (ivaTxt && (precioIva === null || precioIva < 0))) {
      return errores.push(`Línea ${linea} (${codigo}): precio no válido.`);
    }
    if (precio !== null && precioIva !== null && precioIva < precio) {
      return errores.push(`Línea ${linea} (${codigo}): el precio con IVA ($${precioIva.toLocaleString('es-CO')}) es menor que sin IVA ($${precio.toLocaleString('es-CO')}). ¿Columnas invertidas?`);
    }
    const desc = String(descripcion || '').replace(/\s+/g, ' ').trim();
    const cat = CATEGORIAS.find(c => sinTildes(c) === sinTildes(categoria)) || categoriaDe(desc);
    filas.push({ codigo, descripcion: desc, categoria: cat, precio, precio_iva: precioIva });
  });
  if (!filas.length && !errores.length) errores.push('No se encontraron filas con código (ej. FO338).');
  return { filas, errores };
}

/** Compara lo leído con la lista actual. No borra nada: lo que no viene se informa. */
export function compararLista(filas, actuales) {
  const porCodigo = new Map((actuales || []).map(a => [a.codigo, a]));
  const nuevos = [];
  const cambiados = [];
  let iguales = 0;
  for (const f of filas) {
    const a = porCodigo.get(f.codigo);
    if (!a) {
      if (!f.descripcion) continue; // un código nuevo necesita descripción
      nuevos.push(f);
      continue;
    }
    const cambios = {};
    if (f.precio !== null && Number(a.precio) !== f.precio) cambios.precio = [a.precio === null ? null : Number(a.precio), f.precio];
    if (f.precio_iva !== null && Number(a.precio_iva) !== f.precio_iva) cambios.precio_iva = [a.precio_iva === null ? null : Number(a.precio_iva), f.precio_iva];
    if (f.descripcion && f.descripcion !== a.descripcion) cambios.descripcion = [a.descripcion, f.descripcion];
    if (Object.keys(cambios).length) cambiados.push({ codigo: f.codigo, cambios });
    else iguales++;
  }
  const leidos = new Set(filas.map(f => f.codigo));
  const noVienen = (actuales || []).filter(a => !leidos.has(a.codigo)).map(a => a.codigo);
  const sinDescripcion = filas.filter(f => !porCodigo.has(f.codigo) && !f.descripcion).map(f => f.codigo);
  return { nuevos, cambiados, iguales, noVienen, sinDescripcion };
}

/** CSV con ; (abre bien en Excel en español) */
export function exportarCSV(lista) {
  const esc = v => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const filas = [['codigo', 'descripcion', 'categoria', 'precio_sin_iva', 'precio_con_iva', 'activo', 'costo_proveedor', 'utilidad', 'lleva_iva', 'adicional']];
  for (const p of lista) {
    filas.push([p.codigo, p.descripcion, p.categoria, p.precio ?? '', p.precio_iva ?? '', p.activo === false ? 'no' : 'si', p.costo_proveedor ?? '', p.utilidad ?? '', p.lleva_iva ? 'si' : 'no', p.adicional ?? '']);
  }
  return '﻿' + filas.map(f => f.map(esc).join(';')).join('\r\n');
}
