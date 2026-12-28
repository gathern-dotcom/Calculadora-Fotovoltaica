// =========================================================================
// Propuesta comercial (Doc. 02, D02-V2-2026): arma los campos variables del
// borrador a partir del cotizador 2027 y, si existe, del diseño aprobado por
// Ingeniería. Funciones puras: sin React ni base de datos.
// =========================================================================

// --------------------------------------------------------- valor en letras
const UNIDADES = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function hasta999(n) {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100);
  const r = n % 100;
  let t = '';
  if (r < 30) t = UNIDADES[r];
  else {
    const d = Math.floor(r / 10);
    const u = r % 10;
    t = DECENAS[d] + (u ? ` y ${UNIDADES[u]}` : '');
  }
  return [CENTENAS[c], t].filter(Boolean).join(' ');
}

/** Número entero en letras (español de Colombia), ej. 22010000 → "veintidós millones diez mil". */
export function numeroEnLetras(valor) {
  let n = Math.round(Math.abs(Number(valor) || 0));
  if (n === 0) return 'cero';
  const partes = [];
  const billones = Math.floor(n / 1e12);
  n %= 1e12;
  const millones = Math.floor(n / 1e6);
  n %= 1e6;
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  if (billones) partes.push(billones === 1 ? 'un billón' : `${numeroEnLetras(billones)} billones`);
  if (millones) partes.push(millones === 1 ? 'un millón' : `${conMiles(millones)} millones`);
  if (miles) partes.push(miles === 1 ? 'mil' : `${hasta999(miles)} mil`);
  if (resto) partes.push(hasta999(resto));
  return partes.join(' ');
}
// millones puede pasar de 999 (ej. 1.500 millones)
function conMiles(n) {
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  return [miles ? (miles === 1 ? 'mil' : `${hasta999(miles)} mil`) : '', hasta999(resto)].filter(Boolean).join(' ');
}

/** "Veintidós millones diez mil pesos" (con "de" cuando termina en millón/millones). */
export function pesosEnLetras(valor) {
  const t = numeroEnLetras(valor);
  const conDe = /(millón|millones|billón|billones)$/.test(t);
  const frase = `${t}${conDe ? ' de' : ''} pesos`;
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

// ------------------------------------------------------------- formatos
const num = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
export const pesos = v => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** "16 de diciembre de 2026" desde YYYY-MM-DD */
export function fechaLarga(iso) {
  const [a, m, d] = String(iso).split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}
export function sumarDias(iso, dias) {
  const [a, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d) + dias * 86400000).toISOString().slice(0, 10);
}

// ------------------------------------------------- equipos (marca y referencia)
// Garantías del borrador: paneles 15 años, Sosen 5, FOC Energy 3, baterías 5.
export const MODELOS = {
  'LNVU-585N': { tipo: 'panel', marca: 'Luxen', ref: 'LNVU-585N', w: 585 },
  'LNVU-590N': { tipo: 'panel', marca: 'Luxen', ref: 'LNVU-590N', w: 590 },
  'LNDT-605N': { tipo: 'panel', marca: 'Luxen', ref: 'LNDT-605N', w: 605 },
  'LNDT-610N': { tipo: 'panel', marca: 'Luxen', ref: 'LNDT-610N', w: 610 },
  'LNDT-615N': { tipo: 'panel', marca: 'Luxen', ref: 'LNDT-615N', w: 615 },
  'LNDT-620N': { tipo: 'panel', marca: 'Luxen', ref: 'LNDT-620N', w: 620 },
  'LNDT-625N': { tipo: 'panel', marca: 'Luxen', ref: 'LNDT-625N', w: 625 },
  'FOC-3K-24': { tipo: 'inversor', hibrido: false, marca: 'FOC Energy', ref: 'FOC Energy 3 kW, 24 V, 120/240 V', kw: 3, garantia: 3 },
  'FOC-5K-48': { tipo: 'inversor', hibrido: false, marca: 'FOC Energy', ref: 'FOC Energy 5 kW, 48 V, 120/240 V', kw: 5, garantia: 3 },
  'FOC-6.4K-48': { tipo: 'inversor', hibrido: false, marca: 'FOC Energy', ref: 'FOC Energy 6,4 kW, 48 V, 120/240 V', kw: 6.4, garantia: 3 },
  'SSE-HL8K-P2SA': { tipo: 'inversor', hibrido: true, marca: 'Sosen', ref: 'Sosen SSE-HL8K-P2SA, 48 V, 120/240 V', kw: 8, garantia: 5 },
  'SSE-HL10K-P2SA': { tipo: 'inversor', hibrido: true, marca: 'Sosen', ref: 'Sosen SSE-HL10K-P2SA, 48 V, 120/240 V', kw: 10, garantia: 5 },
  'SSE-HL12K-P2SA': { tipo: 'inversor', hibrido: true, marca: 'Sosen', ref: 'Sosen SSE-HL12K-P2SA, 48 V, 120/240 V', kw: 12, garantia: 5 },
  'SSE-HL15K-P2SA': { tipo: 'inversor', hibrido: true, marca: 'Sosen', ref: 'Sosen SSE-HL15K-P2SA, 48 V, 120/240 V', kw: 15, garantia: 5 },
  'SUN-12K-SG02LP2-US-AM3': { tipo: 'inversor', hibrido: true, marca: 'Deye', ref: 'Deye SUN-12K-SG02LP2, 48 V, 120/240 V', kw: 12, garantia: 5 },
  'FOC-12V-200AH': { tipo: 'bateria', marca: 'FOC Energy', ref: 'FOC Energy 12,8 V, 200 Ah', kwh: 2.56 },
  'FOC-12V-300AH': { tipo: 'bateria', marca: 'FOC Energy', ref: 'FOC Energy 12,8 V, 300 Ah', kwh: 3.84 },
  'LC230-512': { tipo: 'bateria', marca: 'FOC Energy', ref: 'FOC Energy 51,2 V, 230 Ah', kwh: 11.7 },
  'LC300-512-314': { tipo: 'bateria', marca: 'FOC Energy', ref: 'FOC Energy 51,2 V, 314 Ah', kwh: 16 }
};
export const GARANTIA_PANEL = 15;
export const GARANTIA_BATERIA = 5;

// Modelo del catálogo para un kit del portafolio
export function panelDeKit(w) {
  const x = Number(w);
  if (x >= 623) return 'LNDT-625N';
  if (x >= 600) return `LNDT-${Math.round(x / 5) * 5}N`;
  return x >= 588 ? 'LNVU-590N' : 'LNVU-585N';
}
export function inversorDeKit(texto = '', kw) {
  const t = String(texto).toLowerCase();
  const k = Number(kw) || Number((t.match(/(\d+(?:[.,]\d+)?)\s*kw/) || [])[1]?.replace(',', '.')) || 0;
  if (t.includes('sosen')) return `SSE-HL${Math.round(k)}K-P2SA`;
  if (t.includes('deye')) return 'SUN-12K-SG02LP2-US-AM3';
  if (k >= 6) return 'FOC-6.4K-48';
  return k >= 5 ? 'FOC-5K-48' : 'FOC-3K-24';
}
export function bateriaDeKit(kwh) {
  const x = Number(kwh);
  if (x >= 15) return 'LC300-512-314';
  if (x >= 10) return 'LC230-512';
  return x >= 3.5 ? 'FOC-12V-300AH' : 'FOC-12V-200AH';
}

/** ¿El diseño de Ingeniería tiene los mismos equipos que el kit? (mismo panel, inversor, baterías y cantidades) */
export function disenoIgualAlKit(d, kit) {
  if (!d || !kit) return false;
  const nInv = Math.max(1, Number(d.nInversores) || 1);
  const conBat = Number(kit.baterias) > 0;
  return (
    d.panel === panelDeKit(kit.panel_w) &&
    d.inversor === inversorDeKit(kit.inversor, kit.inversor_kw) &&
    Number(d.nPaneles) === Number(kit.paneles) &&
    nInv === 1 &&
    (conBat ? d.bateria === bateriaDeKit(kit.kwh_bateria) && Number(d.nBaterias) === Number(kit.baterias) : !d.bateria || !Number(d.nBaterias))
  );
}

const TIPO_PREDIO = {
  hogar: { texto: 'hogar' },
  conjunto: { texto: 'conjunto' },
  finca: { texto: 'predio' },
  empresa: { texto: 'negocio' }
};

/**
 * Todos los campos variables de la propuesta.
 * @param {object} d
 *   resultado     salida de dimensionarV5 (consumo, cobertura, kits…)
 *   kit           kit cotizado (derivado) o null
 *   precio        precioOferta del kit cotizado (precioVenta, lista, financiado) o null
 *   oferta        { formaPago, descuento }
 *   ingenieria    parametros.ingenieria del proyecto (si está aprobado se usa su diseño y su precio)
 *   cliente       { cliente, cedula, telefono, ubicacion }
 *   entrada       entrada del cotizador (tipoSistema, servicio)
 *   formulario    lo que llena el asesor al generar (tipoCliente, tratamiento, representante, predio, ciudad, tipoPredio, vigenciaDias, notaGeneracion, asesor, celular, correo)
 *   hoy           YYYY-MM-DD (Bogotá)
 * @returns {{ ok: boolean, faltan: string[], datos?: object }}
 */
export function armarPropuesta({ resultado: r, kit, precio, oferta = {}, ingenieria, cliente = {}, entrada = {}, formulario: f = {}, hoy }) {
  const faltan = [];
  const ing = ingenieria?.estado === 'aprobado' ? ingenieria : null;
  const usarIng = Boolean(ing && ing.panel && ing.inversor && Number(ing.nPaneles) > 0);

  // ---- equipos
  let panel;
  let nPaneles;
  let inversor;
  let nInversores;
  let bateria;
  let nBaterias;
  if (usarIng) {
    panel = MODELOS[ing.panel] || { marca: '', ref: ing.panel, w: 0 };
    nPaneles = Number(ing.resumen?.totalPaneles || ing.nPaneles);
    inversor = MODELOS[ing.inversor] || { ref: ing.inversor, kw: 0, garantia: null, hibrido: true };
    nInversores = Math.max(1, Number(ing.nInversores) || 1);
    bateria = ing.bateria ? MODELOS[ing.bateria] || { ref: ing.bateria, kwh: 0 } : null;
    nBaterias = bateria ? Number(ing.nBaterias) || 0 : 0;
  } else if (kit) {
    panel = MODELOS[panelDeKit(kit.panel_w)];
    nPaneles = Number(kit.paneles);
    inversor = MODELOS[inversorDeKit(kit.inversor, kit.inversor_kw)];
    nInversores = 1;
    bateria = Number(kit.baterias) > 0 ? { ...MODELOS[bateriaDeKit(kit.kwh_bateria)], kwh: Number(kit.kwh_bateria) } : null;
    nBaterias = Number(kit.baterias) || 0;
  } else {
    faltan.push('un kit del portafolio o el diseño aprobado por Ingeniería');
  }

  // ---- precio: el de Ingeniería si aprobó con precio; si no, el del kit (contado, con descuento autorizado)
  let valor = null;
  let origenPrecio = null;
  if (ing?.precio?.contado > 0) {
    valor = Number(ing.precio.contado);
    origenPrecio = 'ingenieria';
  } else if (kit && precio) {
    valor = oferta.formaPago === 'Financiado' ? Number(precio.lista) : Number(precio.precioVenta);
    origenPrecio = 'kit';
  }
  if (!(valor > 0)) faltan.push('el precio (kit disponible o precio aprobado por Ingeniería)');

  if (!String(cliente.cliente || '').trim()) faltan.push('el nombre del cliente');
  if (!String(cliente.cedula || '').trim()) faltan.push('la cédula o el NIT');
  if (!String(f.predio || '').trim()) faltan.push('el predio');
  if (!String(f.ciudad || '').trim()) faltan.push('la ciudad y el departamento');
  if (f.tipoCliente && f.tipoCliente !== 'natural' && !String(f.representante || '').trim()) faltan.push('el representante legal');
  if ((f.tipoCliente || 'natural') === 'natural' && !f.tratamiento) faltan.push('el trato en la carta (Señor o Señora)');
  if (!String(f.asesor || '').trim()) faltan.push('el nombre del asesor');
  if (!String(f.celular || '').trim()) faltan.push('el celular del asesor');
  if (!panel || faltan.length) return { ok: false, faltan };

  // ---- cifras técnicas
  const kwp = usarIng && ing.resumen?.kwp ? Number(ing.resumen.kwp) : (nPaneles * panel.w) / 1000;
  const ref = kit || r?.kits?.find(k => k.kwp > 0);
  const genPorKwp = ref ? ref.generacion_mes / ref.kwp : 105.6;
  const areaPorPanel = ref ? ref.area_m2 / ref.paneles : 3;
  const generacion = kit && !usarIng ? kit.generacion_mes : kwp * genPorKwp;
  const area = kit && !usarIng ? kit.area_m2 : nPaneles * areaPorPanel;
  const kwhBateria = bateria ? Number(bateria.kwh) || 0 : 0;
  const almacenamiento = kwhBateria * nBaterias;
  const consumoMes = Number(r?.consumoDisenoMes) || 0;
  const consumoDia = Number(r?.consumoDisenoDia) || consumoMes / 30;
  const cobertura = consumoMes > 0 ? generacion / consumoMes : null;

  // Con diseño de Ingeniería, sigue siendo el kit solo si los equipos son los mismos
  const igualAlKit =
    usarIng &&
    kit &&
    ing.panel === panelDeKit(kit.panel_w) &&
    ing.inversor === inversorDeKit(kit.inversor, kit.inversor_kw) &&
    nPaneles === Number(kit.paneles) &&
    nInversores === 1 &&
    nBaterias === Number(kit.baterias) &&
    (!bateria || ing.bateria === bateriaDeKit(kit.kwh_bateria));
  const nombreSolucion = usarIng ? (igualAlKit ? kit.nombre_completo : 'Proyecto a la medida') : kit.nombre_completo;
  const tipoCliente = f.tipoCliente || 'natural';
  const tratamiento = f.tratamiento || 'Señores';
  const sinRed = entrada.servicio === 'Sin red';

  const inversorTexto = `${inversor.hibrido ? 'Inversor híbrido' : 'Inversor'}${nInversores > 1 ? (ing?.trifasico ? 'es (trifásico)' : 'es en paralelo') : ''}`;
  const panelRef = `${panel.marca} ${panel.ref} ${panel.w} W`.trim();
  const bateriaRef = bateria ? `${bateria.ref}, con BMS` : '';

  const datos = {
    // portada
    cliente: cliente.cliente.trim(),
    documento: cliente.cedula.trim(),
    tipoCliente,
    representante: tipoCliente === 'natural' ? null : f.representante.trim(),
    esPropiedadHorizontal: tipoCliente === 'ph',
    predio: f.predio.trim(),
    ciudad: f.ciudad.trim(),
    fecha: fechaLarga(hoy),
    vigencia: fechaLarga(sumarDias(hoy, Number(f.vigenciaDias) || 15)),
    solucion: nombreSolucion,
    tipoPredio: (TIPO_PREDIO[f.tipoPredio] || TIPO_PREDIO.hogar).texto,
    saludo: `${tratamiento} ${cliente.cliente.trim()}${f.atencion?.trim() ? `, a la atención de ${f.atencion.trim()}` : ''}`,
    sinRed,
    validadaIngenieria: Boolean(ing),
    // cifras
    kwp,
    kwpTexto: num(kwp, 2),
    generacionTexto: num(generacion, 0),
    almacenamientoTexto: num(almacenamiento, 1),
    consumoDiaTexto: num(consumoDia, 1),
    consumoMesTexto: num(consumoMes, 0),
    coberturaTexto: cobertura !== null ? num(cobertura * 100, 0) : '—',
    capacidadTexto: bateria ? `${num(almacenamiento, 1)} kWh (${nBaterias} ${nBaterias === 1 ? 'batería' : 'baterías'} de ${num(kwhBateria, 1)} kWh)` : 'Sin baterías',
    areaTexto: num(Math.ceil(area), 0),
    notaGeneracion: cobertura !== null && cobertura > 1.3 ? String(f.notaGeneracion || '').trim() || null : null,
    // equipos
    equipos: [
      { componente: 'Paneles solares', ref: panelRef, cant: nPaneles, espec: `${num(kwp, 2)} kWp en total`, garantia: `${GARANTIA_PANEL} años (fabricante)` },
      { componente: inversorTexto, ref: inversor.ref, cant: nInversores, espec: `${num(inversor.kw, inversor.kw % 1 ? 1 : 0)} kW${nInversores > 1 ? ' c/u' : ''}`, garantia: inversor.garantia ? `${inversor.garantia} años (fabricante)` : 'Según fabricante' },
      ...(bateria
        ? [{ componente: 'Baterías de litio (LFP)', ref: bateriaRef, cant: nBaterias, espec: `${num(kwhBateria, 1)} kWh c/u; ${num(almacenamiento, 1)} kWh en total`, garantia: `${GARANTIA_BATERIA} años (fabricante)` }]
        : []),
      { componente: 'Gestión y protección eléctrica', ref: 'Caja combinadora DC y protecciones AC', cant: 1, espec: 'Según diseño', garantia: '1 año' },
      { componente: 'Instalación', ref: 'Mano de obra Sinergy, estructura y cableado', cant: 1, espec: 'Según diseño', garantia: '1 año (Sinergy)' }
    ],
    // inversión
    inversion: [
      { texto: `Paneles solares ${panel.marca} ${panel.w} W`, cant: nPaneles },
      { texto: `${inversorTexto} ${inversor.marca || ''} ${num(inversor.kw, inversor.kw % 1 ? 1 : 0)} kW`.replace(/\s+/g, ' '), cant: nInversores },
      ...(bateria ? [{ texto: `Baterías de litio ${bateria.marca} ${num(kwhBateria, 1)} kWh`, cant: nBaterias }] : []),
      { texto: 'Estructura de montaje, protecciones, cableado, materiales, instalación y puesta en marcha', cant: 1 }
    ],
    valor,
    valorTexto: pesos(valor),
    valorLetras: pesosEnLetras(valor),
    origenPrecio,
    // asesor
    asesor: f.asesor.trim(),
    celular: f.celular.trim(),
    correo: String(f.correo || '').trim()
  };
  return { ok: true, faltan: [], datos };
}

/** Nombre del archivo: letras, números, espacios y guiones. */
export function nombreArchivoPropuesta(cliente, hoy) {
  const limpio = String(cliente || 'cliente')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 -]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);
  return `Propuesta Sinergy - ${limpio || 'cliente'} - ${hoy}.pdf`;
}
