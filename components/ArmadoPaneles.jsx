'use client';

import { REGLAS_ARMADO, contarPaneles, estructuraArmado, nuevoGrupo, normalizarArmado } from '../lib/armado';

const m = v => (v / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 });
const PIEZAS = [
  ['rieles', 'Rieles de 2400 mm'],
  ['empalmes', 'Empalmes (splice)'],
  ['hangers', 'Hangers'],
  ['endClamps', 'End clamps'],
  ['midClamps', 'Mid clamps'],
  ['tierra', 'Clips de tierra']
];

/**
 * Armado físico de paneles: grupos (caras del techo) con una cuadrícula de paneles.
 * Con onChange se edita; sin onChange solo se dibuja (vista del asesor).
 */
export default function ArmadoPaneles({ armado, panel, techo = 'madera', nPaneles, onChange, onUsarPaneles, onRearmar }) {
  const a = normalizarArmado(armado);
  const est = estructuraArmado(a, panel || armado?.panel);
  const editable = typeof onChange === 'function';
  const total = contarPaneles(a);
  const cuadra = nPaneles === undefined || total === Number(nPaneles);

  const cambiarGrupo = (gi, fn) => onChange({ grupos: a.grupos.map((g, i) => (i === gi ? fn(g) : g)) });
  const alternar = (gi, fi, ci) => cambiarGrupo(gi, g => ({ ...g, celdas: g.celdas.map((f, i) => (i === fi ? f.map((c, j) => (j === ci ? !c : c)) : f)) }));
  const redimensionar = (gi, filas, columnas) =>
    cambiarGrupo(gi, g => {
      const f = Math.min(12, Math.max(1, filas));
      const c = Math.min(20, Math.max(1, columnas));
      const llenoNuevo = g.celdas.every(fila => fila.every(Boolean));
      return { ...g, celdas: Array.from({ length: f }, (_, i) => Array.from({ length: c }, (_, j) => g.celdas[i]?.[j] ?? llenoNuevo)) };
    });

  return (
    <div className="space-y-4" data-testid="armado-paneles">
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-[12.5px] font-semibold px-2.5 py-1 rounded-full ${cuadra ? 'bg-[#D6F5E5] text-[#0B5E3B]' : 'bg-[#FFF4C2] text-[#5C4300]'}`}
            data-testid="armado-cuenta"
          >
            {cuadra ? `${total} paneles armados` : `Armado: ${total} paneles · diseño: ${nPaneles}`}
          </span>
          {!cuadra && onUsarPaneles && total > 0 && (
            <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={() => onUsarPaneles(total)}>
              Usar {total} paneles en el diseño
            </button>
          )}
          {onRearmar && (
            <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={onRearmar}>
              Armar de nuevo con {nPaneles} paneles
            </button>
          )}
          <button
            type="button"
            className="ml-auto text-[12.5px] font-semibold px-3 py-1.5 rounded-lg border border-border bg-white text-brand-blue hover:border-brand-blue"
            onClick={() => onChange({ grupos: [...a.grupos, nuevoGrupo({ filas: 1, columnas: 4, nombre: `Arreglo ${a.grupos.length + 1}` })] })}
          >
            + Otro arreglo
          </button>
        </div>
      )}

      {est.grupos.map((g, gi) => (
        <div key={gi} className="rounded-xl border border-border overflow-hidden" data-testid={`grupo-${gi + 1}`}>
          {editable ? (
            <div className="flex flex-wrap items-end gap-3 px-3 py-2.5 bg-[#F4F6FA] border-b border-border">
              <label className="etiqueta min-w-[140px] flex-1">Nombre
                <input className="campo !py-1.5" value={g.nombre} onChange={e => cambiarGrupo(gi, x => ({ ...x, nombre: e.target.value }))} />
              </label>
              <div className="etiqueta">Orientación
                <div className="flex rounded-lg border border-border bg-white p-0.5" role="group" aria-label={`Orientación de ${g.nombre}`}>
                  {['vertical', 'horizontal'].map(o => (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={g.orientacion === o}
                      onClick={() => cambiarGrupo(gi, x => ({ ...x, orientacion: o }))}
                      className={`px-2.5 py-1 rounded-md text-[12.5px] font-semibold capitalize ${g.orientacion === o ? 'bg-brand-blue text-white' : 'text-brand-muted'}`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
              <Contador etiqueta="Filas" valor={g.celdas.length} onCambio={v => redimensionar(gi, v, g.celdas[0].length)} />
              <Contador etiqueta="Columnas" valor={g.celdas[0].length} onCambio={v => redimensionar(gi, g.celdas.length, v)} />
              <label className="etiqueta w-[110px]">Entre filas (mm)
                <input
                  className="campo !py-1.5"
                  inputMode="numeric"
                  aria-label={`Separación entre filas de ${g.nombre}`}
                  value={g.separacionFilasMm}
                  onChange={e => cambiarGrupo(gi, x => ({ ...x, separacionFilasMm: e.target.value.replace(/\D/g, '') }))}
                />
              </label>
              <div className="flex gap-1 pb-1">
                <button type="button" className="text-[12px] font-semibold px-2 py-1 text-brand-blue" onClick={() => cambiarGrupo(gi, x => ({ ...x, celdas: x.celdas.map(f => f.map(() => true)) }))}>Llenar</button>
                <button type="button" className="text-[12px] font-semibold px-2 py-1 text-brand-muted" onClick={() => cambiarGrupo(gi, x => ({ ...x, celdas: x.celdas.map(f => f.map(() => false)) }))}>Vaciar</button>
                {a.grupos.length > 1 && (
                  <button type="button" className="text-[12px] font-semibold px-2 py-1 text-brand-muted hover:text-brand-danger" onClick={() => onChange({ grupos: a.grupos.filter((_, i) => i !== gi) })}>Quitar</button>
                )}
              </div>
            </div>
          ) : (
            <div className="px-3 py-2 bg-[#F4F6FA] border-b border-border text-[12.5px] font-semibold text-[#1E2A40]">{g.nombre}, en {g.orientacion}</div>
          )}

          <Dibujo grupo={g} editable={editable} onCelda={(fi, ci) => alternar(gi, fi, ci)} />

          <div className="px-3 py-2 text-[12px] text-brand-muted border-t border-[#EDF1F6]">
            {g.paneles} paneles en {g.tramos.length} tramo(s) ({g.tramos.map(t => t.paneles).join(' + ')}), ocupa {m(g.anchoMm)} × {m(g.altoMm)} m
            {editable ? '. Toque una celda para poner o quitar un panel.' : ''}
          </div>
        </div>
      ))}

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2" data-testid="armado-piezas">
        {PIEZAS.map(([k, texto]) => (
          <div key={k} className="rounded-xl bg-[#F4F6FA] px-3 py-2.5">
            <div className="text-[22px] font-bold text-[#1E2A40] leading-none cifra">{est.totales[k]}</div>
            <div className="text-[11.5px] text-brand-muted mt-1 leading-tight">
              {k === 'hangers' ? (techo === 'metal' ? 'Hanger bolt' : 'Hanger wood') : texto}
            </div>
          </div>
        ))}
      </div>
      <p className="text-[11.5px] text-brand-muted m-0">
        Reglas: 2 líneas de riel por tramo, rieles de {REGLAS_ARMADO.largoRielMm} mm unidos con empalme, {REGLAS_ARMADO.hangersPorRiel} hangers por riel, 2 mid clamps entre paneles con el clip de tierra, 4 end clamps por tramo. Área de paneles: {est.areaM2.toLocaleString('es-CO')} m².
      </p>
    </div>
  );
}

function Contador({ etiqueta, valor, onCambio }) {
  return (
    <div className="etiqueta">{etiqueta}
      <div className="flex items-center rounded-lg border border-border bg-white">
        <button type="button" aria-label={`Quitar ${etiqueta.toLowerCase()}`} className="w-8 h-8 text-brand-blue font-bold" onClick={() => onCambio(valor - 1)}>−</button>
        <span className="w-7 text-center text-[13px] font-bold text-[#1E2A40] cifra" aria-live="polite">{valor}</span>
        <button type="button" aria-label={`Agregar ${etiqueta.toLowerCase()}`} className="w-8 h-8 text-brand-blue font-bold" onClick={() => onCambio(valor + 1)}>+</button>
      </div>
    </div>
  );
}

// Dibujo a escala (en mm) del grupo: paneles, rieles, empalmes, hangers y clamps
function Dibujo({ grupo: g, editable, onCelda }) {
  const gap = REGLAS_ARMADO.separacionPanelesMm;
  const sep = Number(g.separacionFilasMm) || 0;
  const W = g.aLoLargo;
  const H = g.aLoAlto;
  const pad = 260;
  const ancho = g.anchoMm + pad * 2;
  const alto = g.altoMm + pad * 2;
  const x0 = c => pad + c * (W + gap);
  const y0 = f => pad + f * (H + sep);
  const vertical = g.orientacion === 'vertical';
  const trazo = Math.max(18, Math.min(W, H) * 0.02);

  return (
    <div className="bg-[#E4E9F1] p-2 sm:p-3">
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full h-auto max-h-[440px] block mx-auto" role="img" aria-label={`Dibujo de ${g.nombre}: ${g.paneles} paneles`}>
        {/* celdas */}
        {g.celdas.map((fila, fi) =>
          fila.map((hay, ci) => {
            const x = x0(ci);
            const y = y0(fi);
            const props = editable
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': `Fila ${fi + 1}, columna ${ci + 1}: ${hay ? 'panel' : 'vacío'}`,
                  'aria-pressed': hay,
                  onClick: () => onCelda(fi, ci),
                  onKeyDown: e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onCelda(fi, ci);
                    }
                  },
                  style: { cursor: 'pointer', outline: 'none' },
                  className: 'celda-armado'
                }
              : {};
            return (
              <g key={`${fi}-${ci}`} {...props}>
                {hay ? (
                  <>
                    <rect x={x} y={y} width={W} height={H} rx={18} fill="#16306E" stroke="#0A1F4D" strokeWidth={trazo * 0.8} />
                    {/* cuadrícula de celdas del panel */}
                    {Array.from({ length: vertical ? 5 : 11 }).map((_, k) => (
                      <line key={`v${k}`} x1={x + ((k + 1) * W) / (vertical ? 6 : 12)} y1={y + 30} x2={x + ((k + 1) * W) / (vertical ? 6 : 12)} y2={y + H - 30} stroke="#2E4D99" strokeWidth={trazo * 0.5} />
                    ))}
                    {Array.from({ length: vertical ? 11 : 5 }).map((_, k) => (
                      <line key={`h${k}`} x1={x + 30} y1={y + ((k + 1) * H) / (vertical ? 12 : 6)} x2={x + W - 30} y2={y + ((k + 1) * H) / (vertical ? 12 : 6)} stroke="#2E4D99" strokeWidth={trazo * 0.5} />
                    ))}
                  </>
                ) : (
                  <rect x={x + 10} y={y + 10} width={W - 20} height={H - 20} rx={18} fill={editable ? '#F4F6FA' : 'none'} stroke="#9AA6B8" strokeWidth={trazo} strokeDasharray={`${trazo * 4} ${trazo * 3}`} />
                )}
                {!hay && editable && (
                  <text x={x + W / 2} y={y + H / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(W, H) * 0.3} fill="#9AA6B8">+</text>
                )}
              </g>
            );
          })
        )}

        {/* rieles y piezas por tramo */}
        {g.tramos.map((t, ti) => {
          const largoRiel = t.rielesPorLinea * REGLAS_ARMADO.largoRielMm;
          const sobra = (largoRiel - t.largoMm) / 2;
          const inicio = x0(t.desde) - Math.max(60, Math.min(sobra, 200));
          const fin = x0(t.desde) + t.largoMm + Math.max(60, Math.min(sobra, 200));
          const yf = y0(t.fila);
          const lineas = [yf + H * 0.25, yf + H * 0.75];
          const piezaLargo = (fin - inicio) / t.rielesPorLinea;
          return (
            <g key={`t${ti}`} pointerEvents="none">
              {lineas.map((yl, li) => (
                <g key={li}>
                  <line x1={inicio} y1={yl} x2={fin} y2={yl} stroke="#C9D2DF" strokeWidth={trazo * 3} strokeLinecap="round" opacity={0.95} />
                  {/* empalmes */}
                  {Array.from({ length: t.rielesPorLinea - 1 }).map((_, k) => (
                    <rect key={`e${k}`} x={inicio + (k + 1) * piezaLargo - trazo * 3} y={yl - trazo * 3} width={trazo * 6} height={trazo * 6} rx={trazo} fill="#FF8000" />
                  ))}
                  {/* hangers: 2 por riel */}
                  {Array.from({ length: t.rielesPorLinea }).flatMap((_, k) =>
                    [0.25, 0.75].map(f => <circle key={`h${k}-${f}`} cx={inicio + (k + f) * piezaLargo} cy={yl} r={trazo * 2.4} fill="#FFE600" stroke="#5C4300" strokeWidth={trazo * 0.6} />)
                  )}
                  {/* end clamps */}
                  {[x0(t.desde) - trazo * 2, x0(t.desde) + t.largoMm].map((xe, k) => (
                    <rect key={`end${k}`} x={xe} y={yl - trazo * 4} width={trazo * 2} height={trazo * 8} fill="#FFFFFF" />
                  ))}
                  {/* mid clamps */}
                  {Array.from({ length: t.paneles - 1 }).map((_, k) => (
                    <rect key={`mid${k}`} x={x0(t.desde + k + 1) - gap / 2 - trazo} y={yl - trazo * 4} width={trazo * 2} height={trazo * 8} fill="#FFFFFF" />
                  ))}
                </g>
              ))}
            </g>
          );
        })}

        {/* cota del ancho */}
        <text x={pad} y={alto - 70} fontSize={150} fill="#6B7689">{m(g.anchoMm)} m de ancho · {m(g.altoMm)} m de alto</text>
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-brand-muted mt-2 px-1">
        <Ley color="#C9D2DF" texto="Riel" />
        <Ley color="#FF8000" texto="Empalme" />
        <Ley color="#FFE600" texto="Hanger" redondo />
        <Ley color="#FFFFFF" texto="Clamp (mid o end)" />
      </div>
    </div>
  );
}

function Ley({ color, texto, redondo }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block w-3 h-3 border border-[#9AA6B8] ${redondo ? 'rounded-full' : 'rounded-sm'}`} style={{ background: color }} />
      {texto}
    </span>
  );
}
