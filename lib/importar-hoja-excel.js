// =========================================================================
// Importa una hoja de vida en Excel (formato IF-HV-FO-001 v1.2) al modelo de
// la app. No inventa datos: lo que falta o no cuadra queda como aviso para que
// Preventa lo revise antes de guardar.
//   avisos: { nivel: 'error' | 'alerta' | 'info', texto }
//   Un "error" impide importar hasta corregirlo (por ejemplo, una intervención
//   con fecha anterior a la instalación).
// =========================================================================
import { leerXlsx } from './xlsx-lector.js';
import { fechaCorta, garantiaPorDefecto, nuevoId } from './hoja-vida.js';

const normal = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const vacio = v => v === null || v === undefined || String(v).trim() === '';
const texto = v => (vacio(v) ? null : String(v).replace(/\s+/g, ' ').trim());
function numero(v) {
  if (vacio(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  const m = String(v).replace(/\s/g, '').match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : null;
}
const iso = (a, m, d) => {
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : null;
};
/** Fecha de Excel (número de serie) o texto dd/mm/aaaa · aaaa-mm-dd. Devuelve { fecha, eraTexto } */
export function fechaExcel(v) {
  if (vacio(v)) return { fecha: null };
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return { fecha: null };
    return { fecha: new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10) };
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return { fecha: iso(Number(m[3]), Number(m[2]), Number(m[1])), eraTexto: true };
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return { fecha: iso(Number(m[1]), Number(m[2]), Number(m[3])), eraTexto: true };
  return { fecha: null, eraTexto: true };
}
// "Nuevo  [X]   Usado  [   ]" · "Si (x)" · "[x] baterias"
const marcado = v => /[[(]\s*[xX✓✔]\s*[\])]/.test(String(v ?? ''));
function opcionMarcada(v, opciones) {
  const s = String(v ?? '');
  for (const [clave, etiqueta] of opciones) {
    const re = new RegExp(`${etiqueta}[^[(]*[[(]\\s*[xX✓✔]\\s*[\\])]`, 'i');
    if (re.test(s)) return clave;
  }
  return null;
}
const condicion = v => opcionMarcada(v, [['nuevo', 'Nuevo'], ['usado', 'Usado'], ['usuario', 'Aprovisionado']]);
function categoriasFalla(v) {
  const s = normal(String(v ?? '').replace(/[[(]\s*[xX✓✔]\s*[\])]/g, ' '));
  const cats = [];
  if (/bater/.test(s)) cats.push('baterias');
  if (/inversor/.test(s)) cats.push('inversor');
  if (/panel|modulo/.test(s)) cats.push('paneles');
  if (/cable|conector|mc4/.test(s)) cats.push('cableado');
  if (/protec|breaker|totalizador|fusible|dps/.test(s)) cats.push('protecciones');
  if (/estructura|riel|soporte/.test(s)) cats.push('estructura');
  return cats.length ? cats : ['otro'];
}

const colNum = c => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colLetra = n => {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

const SECCIONES_GENERAL = {
  general: 'informacion general',
  strings: 'paneles solares instalados',
  estructura: 'estructuras y soportes',
  cableado: 'cableado y protecciones',
  inversores: 'informacion de los inversores',
  baterias: 'informacion de las baterias',
  intervenciones: 'intervenciones',
  evidencias: 'evidencias'
};

function buscarHoja(libro, nombre) {
  const k = Object.keys(libro.hojas).find(n => normal(n) === normal(nombre));
  return k ? libro.hojas[k] : null;
}
function filasDeSecciones(celdas, secciones) {
  const filas = {};
  for (const [ref, v] of Object.entries(celdas)) {
    const m = ref.match(/^B(\d+)$/);
    if (!m || typeof v !== 'string') continue;
    const n = normal(v);
    for (const [clave, rotulo] of Object.entries(secciones)) if (n === rotulo && !filas[clave]) filas[clave] = Number(m[1]);
  }
  return filas;
}
/** Columnas de una fila de encabezados: { clave: 'B' } según el texto del encabezado */
function columnas(celdas, fila, mapa) {
  const enc = Object.entries(celdas)
    .map(([ref, v]) => [ref.match(/^([A-Z]+)(\d+)$/), v])
    .filter(([m]) => m && Number(m[2]) === fila)
    .map(([m, v]) => [m[1], normal(v)])
    .sort((a, b) => colNum(a[0]) - colNum(b[0]));
  const out = {};
  for (const [clave, patron] of Object.entries(mapa)) {
    const hit = enc.find(([, t]) => (patron instanceof RegExp ? patron.test(t) : t.startsWith(patron)));
    if (hit) out[clave] = hit[0];
  }
  return out;
}

/**
 * Interpreta un libro ya leído. opciones: { archivo, clientesExistentes: [nombres] }
 */
export function interpretarHojaVida(libro, { archivo = '', clientesExistentes = [] } = {}) {
  const avisos = [];
  const av = (nivel, t) => avisos.push({ nivel, texto: t });
  const gen = buscarHoja(libro, 'General');
  if (!gen) throw new Error('No tiene la hoja "General" del formato IF-HV-FO-001.');
  const C = gen.celdas;
  const version = Object.values(C).find(v => typeof v === 'string' && /^versi[oó]n:/i.test(v.trim()));
  if (version && !/1\.2/.test(version)) av('alerta', `El archivo dice "${String(version).trim()}"; el importador está hecho para la versión 1.2. Revise los datos con cuidado.`);
  const filas = filasDeSecciones(C, SECCIONES_GENERAL);
  const faltan = Object.keys(SECCIONES_GENERAL).filter(k => !filas[k]);
  if (faltan.includes('general')) throw new Error('No se encontró "Información General": el archivo no tiene el formato IF-HV-FO-001 v1.2.');
  if (faltan.length) av('alerta', `No se encontraron las secciones: ${faltan.join(', ')}.`);
  const orden = Object.values(filas).sort((a, b) => a - b);
  const finDe = desde => (orden.find(r => r > desde) || desde + 60) - 1;
  const celda = (col, fila) => (col ? C[`${col}${fila}`] : undefined);
  const filaVacia = (fila, cols) => cols.every(c => vacio(celda(c, fila)));

  // --- Información general
  const g = columnas(C, filas.general + 1, {
    usuario: 'usuario',
    direccion: 'direccion',
    paneles: /^n.? ?paneles/,
    strings: /^n.? ?strings/,
    visita: 'ultima visita',
    instalacion: 'fecha instalacion',
    capacidad: 'capacidad'
  });
  const fg = filas.general + 2;
  const cliente = texto(celda(g.usuario, fg));
  const direccion = texto(celda(g.direccion, fg));
  const fi = fechaExcel(celda(g.instalacion, fg));
  const uv = fechaExcel(celda(g.visita, fg));
  const nPanelesGeneral = numero(celda(g.paneles, fg));
  const nStringsGeneral = numero(celda(g.strings, fg));
  const capacidad = numero(celda(g.capacidad, fg));
  if (!cliente) av('error', 'No tiene el nombre del usuario (cliente).');
  if (!fi.fecha) av('error', 'No tiene una fecha de instalación válida.');
  if (fi.eraTexto && fi.fecha) av('info', `La fecha de instalación estaba escrita como texto; se leyó como ${fechaCorta(fi.fecha)}.`);
  if (clientesExistentes.some(n => normal(n) === normal(cliente))) av('alerta', `Ya existe una hoja de vida para "${cliente}". Revise que no sea el mismo sistema.`);

  // --- Strings (paneles solares instalados)
  const strings = [];
  if (filas.strings) {
    const s = columnas(C, filas.strings + 1, { n: /^n.? ?string/, tension: 'tension', corriente: 'corriente', paneles: /^n.? ?paneles/, vida: 'vida util', rad: 'rad', temp: 'temp', equipo: 'equipo' });
    for (let f = filas.strings + 2; f <= finDe(filas.strings); f++) {
      if (filaVacia(f, [s.n, s.tension, s.corriente, s.paneles, s.rad, s.temp])) continue;
      strings.push({
        id: nuevoId(),
        n: numero(celda(s.n, f)) ?? strings.length + 1,
        inversor: 1,
        mppt: null,
        paneles: numero(celda(s.paneles, f)),
        tension_v: numero(celda(s.tension, f)),
        corriente_a: numero(celda(s.corriente, f)),
        radiacion: numero(celda(s.rad, f)),
        temperatura: numero(celda(s.temp, f)),
        condicion: condicion(celda(s.equipo, f)) || 'nuevo'
      });
    }
  }
  const sumaPaneles = strings.reduce((t, x) => t + (x.paneles || 0), 0);
  const nPaneles = nPanelesGeneral ?? (sumaPaneles || null);
  if (nStringsGeneral && strings.length && nStringsGeneral !== strings.length) av('alerta', `Dice ${nStringsGeneral} strings pero hay ${strings.length} filas de strings.`);
  if (nPanelesGeneral && sumaPaneles && nPanelesGeneral !== sumaPaneles) av('alerta', `Dice ${nPanelesGeneral} paneles pero los strings suman ${sumaPaneles}.`);
  let potencia = null;
  if (capacidad && nPaneles) {
    potencia = Math.round(capacidad / nPaneles);
    av('info', `Potencia por panel calculada: ${capacidad.toLocaleString('es-CO')} W ÷ ${nPaneles} paneles = ${potencia} W.`);
  }

  // --- Estructura
  const estructura = [];
  if (filas.estructura) {
    const e = columnas(C, filas.estructura + 1, { tipo: 'tipo', material: 'material', cantidad: 'cantidad', fabricante: 'fabricante', equipo: 'equipo' });
    for (let f = filas.estructura + 2; f <= finDe(filas.estructura); f++) {
      // Las filas con solo el material por defecto del formato no son ítems
      if (filaVacia(f, [e.tipo, e.cantidad, e.fabricante])) continue;
      estructura.push({
        id: nuevoId(),
        tipo: texto(celda(e.tipo, f)) || 'Sin tipo',
        material: texto(celda(e.material, f)),
        cantidad: numero(celda(e.cantidad, f)),
        fabricante: texto(celda(e.fabricante, f)),
        condicion: condicion(celda(e.equipo, f)) || 'nuevo'
      });
    }
  }

  // --- Cableado y protecciones
  const cableado = [];
  if (filas.cableado) {
    const c = columnas(C, filas.cableado + 1, { tipo: 'tipo', calibre: 'calibre', capacidad: 'capacidad', norma: /^certificacion|^norma/, longitud: 'longitud', cantidad: 'cantidad', equipo: 'equipo' });
    for (let f = filas.cableado + 2; f <= finDe(filas.cableado); f++) {
      if (filaVacia(f, [c.tipo, c.calibre, c.capacidad, c.norma, c.longitud, c.cantidad])) continue;
      const cal = celda(c.calibre, f);
      cableado.push({
        id: nuevoId(),
        tipo: texto(celda(c.tipo, f)) || 'Sin tipo',
        calibre: cal === undefined ? null : typeof cal === 'number' ? String(cal) : texto(cal),
        capacidad: texto(celda(c.capacidad, f)),
        norma: texto(celda(c.norma, f)),
        longitud: numero(celda(c.longitud, f)),
        cantidad: numero(celda(c.cantidad, f)),
        condicion: condicion(celda(c.equipo, f)) || 'nuevo'
      });
    }
  }

  // --- Inversores: columnas fijas del formato (dos filas de encabezado)
  const inversores = [];
  if (filas.inversores) {
    const enc = normal(celda('C', filas.inversores + 2));
    if (!enc.startsWith('tension dc')) av('alerta', 'La sección de inversores no tiene el orden de columnas de la v1.2; revise los valores.');
    let actual = null;
    for (let f = filas.inversores + 3; f <= finDe(filas.inversores); f++) {
      if (normal(celda('C', f)).startsWith('tension dc')) continue; // bloques de encabezado repetidos
      const fila = {
        n: numero(celda('B', f)),
        dc_v: numero(celda('C', f)),
        dc_a: numero(celda('E', f)),
        ac_in_v: numero(celda('H', f)),
        ac_in_a: numero(celda('J', f)),
        ac_out_v: numero(celda('M', f)),
        ac_out_a: numero(celda('O', f)),
        serial: texto(celda('R', f)),
        condicion: condicion(celda('Y', f))
      };
      const conDatos = ['dc_v', 'dc_a', 'ac_in_v', 'ac_in_a', 'ac_out_v', 'ac_out_a', 'serial', 'n'].some(k => fila[k] !== null);
      if (!conDatos) continue;
      if (actual && fila.n === null && !fila.serial) {
        // Fila sin N° ni serial: otra entrada DC (otro string) del mismo inversor
        actual.entradas.push({ fila: f, dc_v: fila.dc_v, dc_a: fila.dc_a });
        av('info', `La fila ${f} de inversores no tiene N° ni serial: se tomó como otra entrada DC del inversor ${inversores.length}.`);
        continue;
      }
      actual = { id: nuevoId(), marca: null, modelo: null, potencia_kw: null, ...fila, condicion: fila.condicion || 'nuevo', entradas: [{ fila: f, dc_v: fila.dc_v, dc_a: fila.dc_a }] };
      delete actual.n;
      inversores.push(actual);
    }
    // Las entradas DC son las medidas de cada string; se pasan a los strings que no las tengan
    const entradas = inversores.flatMap((x, i) => x.entradas.map(e => ({ ...e, inversor: i + 1 })));
    let usadas = 0;
    strings.forEach((s, i) => {
      const e = entradas[i];
      if (!e) return;
      s.inversor = e.inversor;
      if (s.tension_v === null && s.corriente_a === null && (e.dc_v !== null || e.dc_a !== null)) {
        s.tension_v = e.dc_v;
        s.corriente_a = e.dc_a;
        usadas++;
      }
    });
    if (usadas) av('info', `Los strings no tenían tensión ni corriente: se tomaron de las entradas DC del inversor (${usadas} ${usadas === 1 ? 'string' : 'strings'}).`);
    inversores.forEach(x => delete x.entradas);
    inversores.forEach((x, i) => {
      if (!x.serial) av('alerta', `El inversor ${i + 1} no tiene número de serie.`);
    });
  }

  // --- Baterías
  const baterias = [];
  if (filas.baterias) {
    const b = columnas(C, filas.baterias + 1, { n: /^n.?$/, tension: 'tension', ah: /capacidad \(ah/, kwh: /capacidad \(kwh/, ciclos: 'ciclos', tecnologia: 'tecnologia', serial: /^n.? ?serie/, vida: 'vida util', equipo: 'equipo' });
    for (let f = filas.baterias + 2; f <= finDe(filas.baterias); f++) {
      if (filaVacia(f, [b.tension, b.ah, b.kwh, b.serial, b.tecnologia])) continue;
      baterias.push({
        id: nuevoId(),
        marca: null,
        modelo: null,
        tension_v: numero(celda(b.tension, f)),
        ah: numero(celda(b.ah, f)),
        kwh: numero(celda(b.kwh, f)),
        tecnologia: texto(celda(b.tecnologia, f)),
        serial: texto(celda(b.serial, f)),
        ciclos: numero(celda(b.ciclos, f)),
        vida_util: numero(celda(b.vida, f)),
        condicion: condicion(celda(b.equipo, f)) || 'nuevo'
      });
    }
    baterias.forEach((x, i) => {
      if (!x.serial) av('alerta', `La batería ${i + 1} no tiene número de serie.`);
    });
  }

  // --- Intervenciones
  const intervenciones = [];
  if (filas.intervenciones) {
    const fe = filas.intervenciones + 1;
    // Columnas del formato: Fecha B · Tipo E · Observación J · Falló Sí O / No S · Temp T · Rad V · Duración X · Apagó Sí Z / No AB
    const k = columnas(C, fe, { fecha: 'fecha', tipo: 'tipo', obs: 'observacion', fallo: 'fallo', temp: 'temp', rad: 'rad', duracion: 'duracion', apago: 'se apago' });
    const colNo = (desde, n) => colLetra(colNum(desde) + n);
    for (let f = fe + 2; f <= finDe(filas.intervenciones); f++) {
      const fecha = celda(k.fecha || 'B', f);
      const obs = texto(celda(k.obs || 'J', f));
      const tipoTxt = normal(celda(k.tipo || 'E', f));
      if (vacio(fecha) && !obs && !tipoTxt) continue;
      const falloSi = celda(k.fallo || 'O', f);
      const falloNo = celda(colNo(k.fallo || 'O', 4), f);
      const apagoSi = celda(k.apago || 'Z', f);
      const fallo = marcado(falloSi) ? true : marcado(falloNo) ? false : false;
      const { fecha: f2, eraTexto } = fechaExcel(fecha);
      const iv = {
        id: nuevoId(),
        fila: f,
        fecha: f2,
        fechaOriginal: vacio(fecha) ? null : typeof fecha === 'number' ? null : String(fecha),
        tipo: /prevent/.test(tipoTxt) ? 'preventivo' : /correct/.test(tipoTxt) ? 'correctivo' : fallo ? 'correctivo' : 'preventivo',
        observacion: obs || 'Sin observación en el Excel',
        fallo,
        que_fallo: fallo ? categoriasFalla(falloSi) : [],
        sistema_apagado: fallo && marcado(apagoSi),
        resuelta: true,
        temperatura: numero(celda(k.temp || 'T', f)),
        radiacion: numero(celda(k.rad || 'V', f)),
        duracion_h: numero(celda(k.duracion || 'X', f)),
        importar: true,
        problema: null
      };
      if (!f2) iv.problema = `Fecha no válida ("${vacio(fecha) ? 'vacía' : fecha}").`;
      else if (fi.fecha && f2 < fi.fecha) iv.problema = `Es anterior a la instalación (${fechaCorta(fi.fecha)}).`;
      else if (eraTexto) av('info', `La fecha de la intervención de la fila ${f} estaba como texto; se leyó como ${fechaCorta(f2)}.`);
      intervenciones.push(iv);
    }
  }
  intervenciones.filter(x => x.problema).forEach(x => av('error', `Intervención de la fila ${x.fila} ("${x.observacion}"): ${x.problema} Corrija la fecha o no la importe.`));
  const ultima = intervenciones.map(x => x.fecha).filter(Boolean).sort().pop();
  if (uv.fecha && ultima && uv.fecha !== ultima && uv.fecha < ultima) av('info', `La última visita dice ${fechaCorta(uv.fecha)}, pero hay una intervención del ${fechaCorta(ultima)}.`);

  // --- Seriales de paneles (hoja "Seriales")
  const seriales = [];
  const hs = buscarHoja(libro, 'Seriales');
  if (hs) {
    const S = hs.celdas;
    const ini = filasDeSecciones(S, { strings: 'paneles solares instalados' }).strings;
    if (ini) {
      for (let f = ini + 2; f <= ini + 300; f++) {
        const serial = texto(S[`E${f}`]);
        if (!serial) continue;
        seriales.push({
          id: nuevoId(),
          string: numero(S[`B${f}`]),
          serial,
          proveedor: texto(S[`K${f}`]),
          rayones: marcado(S[`Q${f}`]) ? true : marcado(S[`S${f}`]) ? false : null,
          condicion: condicion(S[`U${f}`]) || 'nuevo',
          nombre: texto(S[`C${f}`])
        });
      }
    }
  }
  if (!seriales.length && nPaneles) av('info', 'La hoja "Seriales" no tiene seriales de paneles: quedarán pendientes.');

  // --- Evidencias: imágenes ancladas debajo de "Evidencias" (el logo del encabezado no cuenta)
  const imagenes = (gen.imagenes || [])
    .filter(im => filas.evidencias && im.fila > filas.evidencias)
    .map((im, i) => ({ ...im, descripcion: texto(C[`B${im.fila}`]) || `Evidencia ${i + 1} (Excel)` }));

  const tieneBaterias = baterias.length > 0;
  return {
    archivo,
    cliente,
    ubicacion: direccion,
    direccion: null,
    fecha_instalacion: fi.fecha,
    ultima_visita: uv.fecha,
    tipo_sistema: tieneBaterias ? 'Híbrido (con red)' : 'On-grid (sin baterías)',
    paneles: { marca: null, modelo: null, potencia_w: potencia, cantidad: nPaneles, garantia_anos: null },
    strings,
    inversores,
    baterias,
    estructura,
    cableado,
    seriales,
    intervenciones,
    imagenes,
    avisos
  };
}

export function leerHojaVidaExcel(buffer, opciones) {
  return interpretarHojaVida(leerXlsx(buffer), opciones);
}

/** Marcas elegidas en la revisión → garantías por defecto de Sinergy */
export function aplicarMarcas(datos, { panel, inversor, bateria, modeloInversor, potenciaInversorKw, modeloBateria } = {}) {
  const d = structuredClone(datos);
  if (panel !== undefined) {
    d.paneles.marca = panel || null;
    d.paneles.garantia_anos = garantiaPorDefecto('panel', panel);
  }
  d.inversores = d.inversores.map(x => ({
    ...x,
    marca: inversor !== undefined ? inversor || null : x.marca,
    modelo: modeloInversor !== undefined ? modeloInversor || null : x.modelo,
    potencia_kw: potenciaInversorKw !== undefined ? potenciaInversorKw : x.potencia_kw,
    garantia_anos: garantiaPorDefecto('inversor', inversor !== undefined ? inversor : x.marca)
  }));
  d.baterias = d.baterias.map(x => ({
    ...x,
    marca: bateria !== undefined ? bateria || null : x.marca,
    modelo: modeloBateria !== undefined ? modeloBateria || null : x.modelo,
    garantia_anos: garantiaPorDefecto('bateria', bateria !== undefined ? bateria : x.marca)
  }));
  return d;
}

/** ¿Se puede importar? (sin errores pendientes) */
export function erroresPendientes(datos) {
  const e = [];
  if (!datos.cliente) e.push('Falta el nombre del cliente.');
  if (!datos.fecha_instalacion) e.push('Falta la fecha de instalación.');
  for (const x of datos.intervenciones.filter(i => i.importar)) {
    if (!x.fecha) e.push(`Intervención "${x.observacion}": fecha no válida.`);
    else if (datos.fecha_instalacion && x.fecha < datos.fecha_instalacion) e.push(`Intervención "${x.observacion}": fecha anterior a la instalación.`);
  }
  return e;
}
