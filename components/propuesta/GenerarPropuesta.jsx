'use client';

import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { armarPropuesta, nombreArchivoPropuesta } from '../../lib/propuesta';
import { hoyBogota } from '../../lib/fechas';

const CLAVE_CELULAR = 'sinergy.asesor.celular';
const leerLocal = k => {
  try {
    return window.localStorage.getItem(k) || '';
  } catch {
    return '';
  }
};
const guardarLocal = (k, v) => {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
};

// Genera el PDF en el navegador; la librería solo se descarga al usarla
async function generarPdf(datos) {
  const base = window.location.origin;
  const [{ pdf }, mod, { numerarPaginas }, fuente] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./PropuestaPdf'),
    import('./numerar'),
    fetch(`${base}/fonts/URWGothic-Book.ttf`).then(r => r.arrayBuffer())
  ]);
  mod.registrarFuentes(base);
  const sinNumerar = await pdf(createElement(mod.default, { d: datos })).toBlob();
  const numerado = await numerarPaginas(await sinNumerar.arrayBuffer(), fuente);
  return new Blob([numerado], { type: 'application/pdf' });
}

function notaSugerida(r) {
  const define = String(r?.defineTamano || '').toLowerCase();
  if (define.includes('inversor')) return 'La generación supera el consumo porque el inversor que piden sus equipos (en especial el arranque de motores o la potencia simultánea) corresponde a un sistema de mayor tamaño. El excedente queda como reserva para días de baja radiación.';
  if (define.includes('bater')) return 'La generación supera el consumo porque la energía que debe guardarse en las baterías para la noche corresponde a un sistema de mayor tamaño. El excedente queda como reserva para días de baja radiación.';
  return 'La generación supera el consumo para dejar reserva en días de baja radiación y atender los arranques de los equipos.';
}

export default function GenerarPropuesta({ entrada, resultado, kitCotizado, precio, oferta, ingenieria, projectMeta, setProjectMeta, perfil }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className="w-full border border-[#1E2A40] text-[#1E2A40] text-[13px] font-semibold px-3 py-2.5 rounded-lg hover:bg-[#F4F6FA]" data-testid="abrir-propuesta">
        Propuesta comercial (PDF)
      </button>
      {abierto && (
        <Formulario
          onCerrar={() => setAbierto(false)}
          {...{ entrada, resultado, kitCotizado, precio, oferta, ingenieria, projectMeta, setProjectMeta, perfil }}
        />
      )}
    </>
  );
}

function Formulario({ onCerrar, entrada, resultado, kitCotizado, precio, oferta, ingenieria, projectMeta, setProjectMeta, perfil }) {
  const hoy = useMemo(() => hoyBogota(), []);
  const ciudadInicial = useMemo(() => {
    const u = String(projectMeta?.ubicacion || '').trim();
    if (!u) return 'Pitalito (Huila)';
    const primero = u.split(',')[0].trim();
    return /\(/.test(primero) ? primero : `${primero} (Huila)`;
  }, [projectMeta?.ubicacion]);
  const [f, setF] = useState(() => ({
    tipoCliente: 'natural',
    tratamiento: '',
    representante: '',
    atencion: '',
    predio: projectMeta?.ubicacion || '',
    ciudad: ciudadInicial,
    tipoPredio: 'hogar',
    vigenciaDias: 15,
    notaGeneracion: notaSugerida(resultado),
    asesor: perfil?.nombre || '',
    celular: leerLocal(CLAVE_CELULAR),
    correo: perfil?.email || ''
  }));
  const [estado, setEstado] = useState(null); // {tipo, texto}
  const [archivo, setArchivo] = useState(null); // { url, file }
  const cerrarRef = useRef(null);
  const set = (k, v) => {
    setF(x => ({ ...x, [k]: v }));
    setArchivo(null);
  };

  useEffect(() => {
    cerrarRef.current?.focus();
    const tecla = e => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = previo;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => archivo?.url && URL.revokeObjectURL(archivo.url), [archivo]);

  const cliente = { cliente: projectMeta?.cliente || '', cedula: projectMeta?.cedula || '' };
  const prueba = armarPropuesta({ resultado, kit: kitCotizado?.disponible ? kitCotizado : null, precio, oferta, ingenieria, cliente, entrada, formulario: f, hoy });
  // ¿Genera bastante más de lo que consume? Entonces la propuesta explica por qué
  const generacion = ingenieria?.estado === 'aprobado' && ingenieria?.resumen?.kwp && kitCotizado?.kwp
    ? ingenieria.resumen.kwp * (kitCotizado.generacion_mes / kitCotizado.kwp)
    : kitCotizado?.generacion_mes || 0;
  const coberturaAlta = resultado?.consumoDisenoMes > 0 && generacion / resultado.consumoDisenoMes > 1.3;

  const generar = async () => {
    if (!prueba.ok) {
      setEstado({ tipo: 'error', texto: `Falta ${prueba.faltan.join(', ')}.` });
      return;
    }
    setEstado({ tipo: 'trabajando', texto: 'Generando el PDF…' });
    try {
      guardarLocal(CLAVE_CELULAR, f.celular.trim());
      const blob = await generarPdf(prueba.datos);
      const nombre = nombreArchivoPropuesta(prueba.datos.cliente, hoy);
      const file = typeof File === 'function' ? new File([blob], nombre, { type: 'application/pdf' }) : null;
      const url = URL.createObjectURL(blob);
      setArchivo({ url, file, nombre });
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setEstado({ tipo: 'ok', texto: 'Propuesta generada. Revísela antes de enviarla al cliente.' });
    } catch (err) {
      setEstado({ tipo: 'error', texto: `No se pudo generar el PDF: ${err.message}` });
    }
  };

  const puedeCompartir = archivo?.file && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [archivo.file] });
  const compartir = async () => {
    try {
      await navigator.share({ files: [archivo.file], title: 'Propuesta comercial Sinergy' });
    } catch {
      /* el asesor canceló */
    }
  };

  const L = 'block text-[12.5px] font-semibold text-[#3A4558]';
  const opcion = (activa, extra = '') => `px-3 py-2 rounded-lg border text-[13px] font-semibold ${activa ? 'border-[#1E2A40] bg-[#1E2A40] text-white' : 'border-border bg-white text-[#1E2A40] hover:border-[#9AA6B8]'} ${extra}`;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="propuesta-titulo">
      <button type="button" aria-label="Cerrar" tabIndex={-1} className="absolute inset-0 bg-[#1E2A40]/40 cursor-default" onClick={onCerrar} />
      <div className="relative w-full md:w-[500px] h-full bg-[#F4F6FA] overflow-y-auto shadow-2xl" data-testid="formulario-propuesta">
        <div className="sticky top-0 z-10 bg-white border-b border-border px-5 py-3.5 flex items-start gap-3">
          <div className="flex-1">
            <h2 id="propuesta-titulo" className="text-[17px] font-bold text-[#1E2A40] m-0">Propuesta comercial</h2>
            <p className="text-[12.5px] text-brand-muted m-0 mt-0.5">PDF con el formato corporativo D02-V2-2026.</p>
          </div>
          <button ref={cerrarRef} type="button" onClick={onCerrar} aria-label="Cerrar" className="w-9 h-9 -mr-2 rounded-lg text-[18px] text-brand-muted hover:bg-[#EEF2F8]">✕</button>
        </div>

        <div className="p-4 space-y-3.5">
          {!ingenieria || ingenieria.estado !== 'aprobado' ? (
            <p className="text-[12.5px] text-[#5C4300] bg-[#FFF1B8] rounded-lg px-3 py-2 m-0">
              Sale con el kit cotizado, sin validar por Ingeniería. El documento aclara que el dimensionamiento se confirma en la visita técnica.
            </p>
          ) : (
            <p className="text-[12.5px] text-[#0B5E3B] bg-[#D6F5E5] rounded-lg px-3 py-2 m-0">Sale con el diseño y el precio aprobados por Ingeniería.</p>
          )}

          <section className="hoja !p-4 space-y-3">
            <h3 className="text-[13px] font-bold text-[#1E2A40] m-0">Cliente</h3>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Tipo de cliente">
              {[['natural', 'Persona'], ['empresa', 'Empresa'], ['ph', 'Propiedad horizontal']].map(([id, t]) => (
                <button key={id} type="button" role="radio" aria-checked={f.tipoCliente === id} className={opcion(f.tipoCliente === id, 'leading-tight')}
                  onClick={() => setF(x => ({ ...x, tipoCliente: id, tratamiento: id === 'natural' ? (x.tratamiento === 'Señores' ? '' : x.tratamiento) : 'Señores', tipoPredio: id === 'ph' ? 'conjunto' : id === 'empresa' ? 'empresa' : x.tipoPredio }))}>
                  {t}
                </button>
              ))}
            </div>
            <label className={L}>Nombre o razón social
              <input className="campo mt-1.5" value={cliente.cliente} onChange={e => setProjectMeta?.(m => ({ ...m, cliente: e.target.value }))} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={L}>{f.tipoCliente === 'natural' ? 'Cédula' : 'NIT'}
                <input className="campo mt-1.5" value={cliente.cedula} onChange={e => setProjectMeta?.(m => ({ ...m, cedula: e.target.value }))} />
              </label>
              <label className={L}>Trato en la carta
                <select className="campo mt-1.5" value={f.tratamiento} onChange={e => set('tratamiento', e.target.value)}>
                  <option value="">Elija…</option>
                  <option>Señor</option>
                  <option>Señora</option>
                  <option>Señores</option>
                </select>
              </label>
            </div>
            {f.tipoCliente !== 'natural' && (
              <>
                <label className={L}>Representante legal (nombre y C.C.)
                  <input className="campo mt-1.5" placeholder="Ej. Carlos Ruiz, C.C. 7.700.000" value={f.representante} onChange={e => set('representante', e.target.value)} />
                </label>
                <label className={L}>A la atención de (opcional)
                  <input className="campo mt-1.5" placeholder="Ej. la Administración" value={f.atencion} onChange={e => set('atencion', e.target.value)} />
                </label>
              </>
            )}
          </section>

          <section className="hoja !p-4 space-y-3">
            <h3 className="text-[13px] font-bold text-[#1E2A40] m-0">Predio</h3>
            <label className={L}>Dirección o nombre del predio
              <input className="campo mt-1.5" value={f.predio} onChange={e => set('predio', e.target.value)} />
            </label>
            <label className={L}>Ciudad y departamento
              <input className="campo mt-1.5" value={f.ciudad} onChange={e => set('ciudad', e.target.value)} />
            </label>
            <div>
              <span className={L}>Tipo de predio</span>
              <div className="grid grid-cols-4 gap-1.5 mt-1.5">
                {[['hogar', 'Hogar'], ['conjunto', 'Conjunto'], ['finca', 'Finca'], ['empresa', 'Negocio']].map(([id, t]) => (
                  <button key={id} type="button" aria-pressed={f.tipoPredio === id} className={opcion(f.tipoPredio === id, '!px-2')} onClick={() => set('tipoPredio', id)}>{t}</button>
                ))}
              </div>
            </div>
            {coberturaAlta && (
              <label className={L}>Por qué genera más de lo que consume (va en el estudio previo)
                <textarea className="campo mt-1.5 min-h-[88px] font-normal" value={f.notaGeneracion} onChange={e => set('notaGeneracion', e.target.value)} />
              </label>
            )}
          </section>

          <section className="hoja !p-4 space-y-3">
            <h3 className="text-[13px] font-bold text-[#1E2A40] m-0">Vigencia y asesor</h3>
            <div>
              <span className={L}>Vigencia de la propuesta</span>
              <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                {[8, 15, 30].map(dias => (
                  <button key={dias} type="button" aria-pressed={Number(f.vigenciaDias) === dias} className={opcion(Number(f.vigenciaDias) === dias)} onClick={() => set('vigenciaDias', dias)}>{dias} días</button>
                ))}
              </div>
            </div>
            <label className={L}>Asesor que la proyecta
              <input className="campo mt-1.5" value={f.asesor} onChange={e => set('asesor', e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={L}>Celular y WhatsApp
                <input className="campo mt-1.5" inputMode="tel" value={f.celular} onChange={e => set('celular', e.target.value)} />
              </label>
              <label className={L}>Correo
                <input className="campo mt-1.5" inputMode="email" value={f.correo} onChange={e => set('correo', e.target.value)} />
              </label>
            </div>
          </section>

          {!prueba.ok && (
            <p className="text-[12.5px] text-brand-muted m-0" data-testid="faltan-propuesta">Para generarla falta {prueba.faltan.join(', ')}.</p>
          )}
          {prueba.ok && (
            <p className="text-[12.5px] text-brand-muted m-0">
              {prueba.datos.solucion}, {prueba.datos.kwpTexto} kWp, valor total <strong className="text-[#1E2A40]">{prueba.datos.valorTexto}</strong>
              {prueba.datos.origenPrecio === 'ingenieria' ? ' (precio de Ingeniería)' : oferta?.formaPago === 'Financiado' ? ' (precio de contado; la financiación se pacta en el Anexo de Financiación)' : ''}.
            </p>
          )}

          <button type="button" onClick={generar} disabled={estado?.tipo === 'trabajando'} className="w-full px-4 py-3 rounded-lg text-[14px] font-semibold bg-brand-blue text-white hover:bg-brand-blue-dark disabled:opacity-60" data-testid="generar-propuesta">
            {estado?.tipo === 'trabajando' ? 'Generando…' : 'Generar PDF'}
          </button>
          {estado && estado.tipo !== 'trabajando' && (
            <p role="status" className={`text-[12.5px] m-0 ${estado.tipo === 'error' ? 'text-brand-danger' : 'text-brand-success font-semibold'}`}>{estado.texto}</p>
          )}
          {archivo && (
            <div className="grid grid-cols-2 gap-2">
              <a href={archivo.url} download={archivo.nombre} className="text-center px-3 py-2.5 rounded-lg text-[13px] font-semibold border border-brand-blue text-brand-blue bg-white" data-testid="descargar-propuesta">Descargar de nuevo</a>
              {puedeCompartir ? (
                <button type="button" onClick={compartir} className="px-3 py-2.5 rounded-lg text-[13px] font-semibold bg-[#128C4B] text-white">Compartir</button>
              ) : (
                <a href={archivo.url} target="_blank" rel="noopener noreferrer" className="text-center px-3 py-2.5 rounded-lg text-[13px] font-semibold border border-border bg-white text-[#1E2A40]">Ver PDF</a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
