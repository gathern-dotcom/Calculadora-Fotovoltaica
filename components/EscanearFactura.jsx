'use client';

import { useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { LIMITES_FACTURA, aNumero, mesesParaCotizador, resumenFactura } from '../lib/factura';

const INPUT = 'w-full border border-border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-brand-blue';
const MAX_LADO = 3000; // px: números pequeños legibles (tirillas) sin pasarse del límite de envío
const MAX_BASE64 = 3_800_000; // total de la petición: Vercel corta en 4,5 MB
const MAX_PDF = 2.8 * 1024 * 1024; // en base64 crece ~33 %: debe quedar bajo el límite del servidor
const num = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: 2 }));

const leerBase64 = archivo =>
  new Promise((ok, mal) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).replace(/^data:[^,]*,/, ''));
    fr.onerror = () => mal(new Error('No se pudo leer el archivo.'));
    fr.readAsDataURL(archivo);
  });

// Reduce y pasa a JPEG la foto del celular; si el navegador no la puede abrir (p. ej. HEIC), la manda tal cual
async function prepararImagen(archivo, presupuesto) {
  try {
    const url = URL.createObjectURL(archivo);
    const img = await new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = mal;
      i.src = url;
    });
    let escala = Math.min(1, MAX_LADO / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    let datos = '';
    // baja primero la calidad y luego el tamaño hasta que quepa
    for (let i = 0; i < 6; i++) {
      canvas.width = Math.round(img.naturalWidth * escala);
      canvas.height = Math.round(img.naturalHeight * escala);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      datos = canvas.toDataURL('image/jpeg', i === 0 ? 0.88 : 0.78).split(',')[1];
      if (datos.length <= presupuesto) break;
      if (i > 0) escala *= 0.8;
    }
    URL.revokeObjectURL(url);
    return { mime: 'image/jpeg', datos };
  } catch {
    return { mime: archivo.type || 'image/jpeg', datos: await leerBase64(archivo) };
  }
}

async function prepararArchivo(archivo, presupuesto) {
  if (archivo.type === 'application/pdf') {
    if (archivo.size > MAX_PDF) throw new Error('El PDF pesa más de 2,8 MB. Tome una foto de la factura en su lugar.');
    return { mime: 'application/pdf', datos: await leerBase64(archivo) };
  }
  if (!archivo.type.startsWith('image/')) throw new Error('Use una foto o un PDF de la factura.');
  return prepararImagen(archivo, presupuesto);
}

export default function EscanearFactura({ entrada, setEntrada }) {
  const camaraRef = useRef(null);
  const archivoRef = useRef(null);
  const [estado, setEstado] = useState(null); // {tipo, mensaje}
  const [leida, setLeida] = useState(null); // factura normalizada
  const [valores, setValores] = useState([]); // kWh editables
  const [cambiarServicio, setCambiarServicio] = useState(true);

  // Si hay factura hay red: si la factura no dice la conexión, se propone monofásico (lo más común en vivienda)
  const sugerido = leida ? leida.servicioSugerido || (entrada.servicio === 'Sin red' ? 'Monofásico 120 V' : null) : null;
  const mesesEscritos = (entrada.meses || []).filter(m => String(m).trim() !== '').length;

  const analizar = async lista => {
    const archivos = Array.from(lista || []).slice(0, 3);
    if (!archivos.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setEstado({ tipo: 'danger', mensaje: 'Leer la factura necesita internet. Escriba los kWh a mano o inténtelo cuando tenga señal.' });
      return;
    }
    setLeida(null);
    setEstado({ tipo: 'muted', mensaje: 'Leyendo la factura… puede tardar hasta un minuto.' });
    try {
      const presupuesto = Math.floor(MAX_BASE64 / archivos.length);
      const preparados = await Promise.all(archivos.map(a => prepararArchivo(a, presupuesto)));
      const resp = await apiFetch('/api/analizar-factura', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archivos: preparados })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || (resp.status === 413 ? 'El archivo es muy pesado.' : 'No se pudo leer la factura.'));
      setLeida(data.factura);
      setValores(data.factura.meses.map(m => String(m.kwh)));
      setCambiarServicio(true);
      setEstado(null);
    } catch (err) {
      setEstado({ tipo: 'danger', mensaje: err.message || 'No se pudo leer la factura.' });
    } finally {
      if (camaraRef.current) camaraRef.current.value = '';
      if (archivoRef.current) archivoRef.current.value = '';
    }
  };

  const usar = () => {
    const meses = mesesParaCotizador(valores);
    const usados = meses.filter(Boolean).length;
    const servicio = cambiarServicio && sugerido ? sugerido : null;
    setEntrada(e => ({ ...e, meses, factura: resumenFactura(leida, usados), ...(servicio ? { servicio } : {}) }));
    setEstado({ tipo: 'success', mensaje: `Se pasaron ${usados} mes(es) de la factura${servicio && servicio !== entrada.servicio ? ` y el servicio quedó en "${servicio}"` : ''}. Puede corregir cualquier valor abajo.` });
    setLeida(null);
  };

  const quitarDatos = () => {
    setEntrada(e => ({ ...e, factura: null }));
    setEstado(null);
  };

  const f = leida;
  const grupos = f ? ['corregir', 'confirmar', 'info'].map(n => ({ n, items: f.avisos.filter(a => a.nivel === n) })).filter(g => g.items.length) : [];
  const estiloAviso = { corregir: 'border-red-300 bg-red-50 text-red-800', confirmar: 'border-amber-300 bg-amber-50 text-amber-900', info: 'border-gray-200 bg-gray-50 text-gray-700' };
  const tituloAviso = { corregir: 'Corregir', confirmar: 'Confirmar', info: 'Para tener en cuenta' };
  const servicioDistinto = sugerido && sugerido !== entrada.servicio;

  return (
    <div className="mb-3">
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => camaraRef.current?.click()} className="text-sm font-semibold px-3 py-2 rounded-lg bg-brand-blue text-white">
          📷 Escanear factura
        </button>
        <button type="button" onClick={() => archivoRef.current?.click()} className="text-sm font-semibold px-3 py-2 rounded-lg border border-border text-brand-blue bg-white">
          Subir foto o PDF
        </button>
        <span className="text-xs text-brand-muted">La IA lee los kWh y el historial; usted revisa antes de usarlos.</span>
        <span className="basis-full text-xs text-brand-muted">
          📸 Para que lea a la primera: que la factura llene la pantalla, derecha, con buena luz y sin sombras. Si es tirilla larga, enfoque la parte de consumos y liquidación.
        </span>
        <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" data-testid="factura-camara" onChange={e => analizar(e.target.files)} />
        <input ref={archivoRef} type="file" accept="image/*,application/pdf" multiple className="hidden" data-testid="factura-archivo" onChange={e => analizar(e.target.files)} />
      </div>

      {estado && (
        <p className={`text-xs mt-2 mb-0 ${estado.tipo === 'danger' ? 'text-brand-danger' : estado.tipo === 'success' ? 'text-green-700' : 'text-brand-muted'}`} role="status">
          {estado.mensaje}
        </p>
      )}

      {!f && entrada.factura && (
        <p className="text-xs text-brand-text mt-2 mb-0">
          Factura leída: <strong>{entrada.factura.operador || 'operador sin leer'}</strong>
          {entrada.factura.estrato ? ` · estrato ${entrada.factura.estrato}` : ''}
          {entrada.factura.tarifa ? ` · $${num(entrada.factura.tarifa)}/kWh` : ''}
          {entrada.factura.periodo?.hasta ? ` · periodo hasta ${entrada.factura.periodo.hasta}` : ''}{' '}
          <button type="button" onClick={quitarDatos} className="text-brand-blue underline">quitar</button>
        </p>
      )}

      {f && (
        <div className="mt-3 border border-brand-blue/40 rounded-xl p-3 bg-white" data-testid="revision-factura">
          <p className="text-sm font-semibold text-brand-text m-0">Esto leyó la IA: revíselo con la factura en la mano</p>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1 text-xs mt-2 mb-0">
            <Dato k="Operador" v={f.operador} />
            <Dato k="Cuenta / NIU" v={f.cuenta} />
            <Dato k="Estrato" v={f.estrato} />
            <Dato k="Clase" v={[f.clase, f.zona].filter(Boolean).join(' · ') || null} />
            <Dato k="Periodo" v={f.periodo.desde || f.periodo.hasta ? `${f.periodo.desde || '?'} a ${f.periodo.hasta || '?'}` : null} />
            <Dato k="Facturación" v={f.periodicidad === 'bimestral' ? `Cada 2 meses${f.dias ? ` (${f.dias} días)` : ''}` : `Mensual${f.dias ? ` (${f.dias} días)` : ''}`} />
            <Dato k="Costo unitario" v={f.costoUnitario ? `$${num(f.costoUnitario)}/kWh` : null} />
            <Dato k={f.subsidio ? 'Paga por kWh (con subsidio)' : f.contribucion ? 'Paga por kWh (con contribución)' : 'Paga por kWh'} v={f.tarifa ? `$${num(f.tarifa)}` : null} dudoso={f.avisos.some(a => a.campo === 'tarifa_kwh')} />
            <Dato k="Total a pagar" v={f.valorTotal ? `$${num(f.valorTotal)}` : null} />
          </dl>

          {f.meses.length > 0 ? (
            <>
              <p className="text-xs font-semibold text-brand-text mt-3 mb-1">
                Consumo por mes (kWh){f.periodicidad === 'bimestral' ? ', ya dividido entre 2 porque la factura es de dos meses' : ''} · amarillo: confirmar · rojo: corregir
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {f.meses.map((m, i) => {
                  const pesos = (aNumero(valores[i]) ?? 0) >= LIMITES_FACTURA.kwhPesos;
                  return (
                  <label key={i} className="block">
                    <span className="block text-[11px] leading-tight min-h-[1.75rem] text-brand-muted">{m.etiqueta}{m.fuente === 'actual' ? <><br />mes actual</> : ''}</span>
                    <input
                      aria-invalid={pesos || undefined}
                      className={`${INPUT} ${pesos ? 'bg-red-100 border-red-400 text-red-800' : m.dudoso ? 'bg-amber-100 border-amber-400' : 'bg-[#FFFDE7]'}`}
                      inputMode="decimal"
                      value={valores[i] ?? ''}
                      onChange={e => setValores(v => v.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                  </label>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-xs text-brand-danger mt-3 mb-0">No se leyó ningún consumo. Escriba los kWh a mano en las casillas de abajo.</p>
          )}

          {grupos.map(g => (
            <div key={g.n} className={`mt-3 border rounded-lg px-3 py-2 text-xs ${estiloAviso[g.n]}`}>
              <strong>{tituloAviso[g.n]}</strong>
              <ul className="m-0 mt-1 pl-4">{g.items.map((a, i) => <li key={i}>{a.texto}</li>)}</ul>
            </div>
          ))}

          {servicioDistinto && (
            <label className="flex items-start gap-2 text-xs mt-3">
              <input type="checkbox" className="mt-0.5" checked={cambiarServicio} onChange={e => setCambiarServicio(e.target.checked)} />
              <span>{entrada.servicio === 'Sin red' ? 'La factura muestra que el predio sí tiene red: cambiar' : 'Cambiar'} el servicio del predio a <strong>{sugerido}</strong> (ahora dice "{entrada.servicio}")</span>
            </label>
          )}

          <div className="flex flex-wrap gap-2 mt-3">
            {f.meses.length > 0 && (
              <button type="button" onClick={usar} className="text-sm font-semibold px-3 py-2 rounded-lg bg-brand-blue text-white">
                {mesesEscritos > 0 ? `Usar estos datos (reemplaza los ${mesesEscritos} meses escritos)` : 'Usar estos datos'}
              </button>
            )}
            <button type="button" onClick={() => setLeida(null)} className="text-sm font-semibold px-3 py-2 rounded-lg border border-border text-brand-muted bg-white">
              Descartar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Dato({ k, v, dudoso }) {
  return (
    <div>
      <dt className="text-brand-muted">{k}</dt>
      <dd className={`m-0 font-medium ${dudoso ? 'text-amber-700' : 'text-brand-text'}`}>{v ?? '—'}</dd>
    </div>
  );
}
