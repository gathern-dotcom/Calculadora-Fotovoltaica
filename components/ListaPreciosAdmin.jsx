'use client';

import { useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CATEGORIAS, compararLista, exportarCSV, parsearLista } from '../lib/lista-precios';
import { aNumero } from '../lib/factura';

// Lista de precios de compra del proveedor (solo admin): editar en la tabla,
// pegar desde Excel o subir un CSV (con vista previa), y descargarla.

const input = 'border border-border rounded px-2 py-1 text-xs bg-[#FFFDE7] focus:outline-none focus:border-brand-blue';
const pesos = v => (v === null || v === undefined || v === '' ? '—' : `$${Number(v).toLocaleString('es-CO')}`);
const precioTxt = v => (v === null || v === undefined ? '' : Number(v).toLocaleString('es-CO'));

export default function ListaPreciosAdmin({ catalogo }) {
  const { precios = [], equipos = [], recargar } = catalogo;
  const [filtro, setFiltro] = useState('');
  const [categoria, setCategoria] = useState('');
  const [editando, setEditando] = useState(null);
  const [estado, setEstado] = useState(null);
  const [importar, setImportar] = useState(null); // { texto, resultado }
  const [aplicando, setAplicando] = useState(false);
  const archivoRef = useRef(null);

  const usados = useMemo(() => {
    const m = new Map();
    for (const e of equipos) if (e.codigo_precio) m.set(e.codigo_precio, [...(m.get(e.codigo_precio) || []), e.nombre]);
    return m;
  }, [equipos]);

  const visibles = precios.filter(p => {
    const q = filtro.trim().toLowerCase();
    return (!categoria || p.categoria === categoria) && (!q || p.codigo.toLowerCase().includes(q) || p.descripcion.toLowerCase().includes(q));
  });

  const abrir = p => {
    setEstado(null);
    setEditando({ ...p, nuevo: !p.codigo, precioTxt: precioTxt(p.precio), ivaTxt: precioTxt(p.precio_iva), costoTxt: precioTxt(p.costo_proveedor), utilidadTxt: p.utilidad ? String(+(p.utilidad * 100).toFixed(2)).replace('.', ',') : '', adicionalTxt: p.adicional ? precioTxt(p.adicional) : '' });
  };

  const guardar = async () => {
    const e = editando;
    const codigo = String(e.codigo || '').trim().toUpperCase();
    const precio = e.precioTxt.trim() === '' ? null : aNumero(e.precioTxt);
    const iva = e.ivaTxt.trim() === '' ? null : aNumero(e.ivaTxt);
    if (!/^[A-Z]{1,5}-?\d{1,6}[A-Z]?$/.test(codigo)) return setEstado({ tipo: 'danger', mensaje: 'Código no válido (ej. FO338).' });
    if (!e.descripcion?.trim()) return setEstado({ tipo: 'danger', mensaje: 'La descripción es obligatoria.' });
    if ((e.precioTxt.trim() && !(precio >= 0)) || (e.ivaTxt.trim() && !(iva >= 0))) return setEstado({ tipo: 'danger', mensaje: 'Precio no válido.' });
    if (precio !== null && iva !== null && iva < precio) return setEstado({ tipo: 'danger', mensaje: 'El precio con IVA no puede ser menor que sin IVA.' });
    const costo = (e.costoTxt || '').trim() === '' ? null : aNumero(e.costoTxt);
    const utilidad = (e.utilidadTxt || '').trim() === '' ? 0 : aNumero(e.utilidadTxt) / 100;
    const adicional = (e.adicionalTxt || '').trim() === '' ? 0 : aNumero(e.adicionalTxt);
    if ((costo !== null && !(costo >= 0)) || !(utilidad >= 0 && utilidad < 0.9) || !(adicional >= 0)) return setEstado({ tipo: 'danger', mensaje: 'Costo, utilidad (0 a 89 %) o adicional no válidos.' });
    const fila = { descripcion: e.descripcion.trim(), categoria: e.categoria || 'Otros', precio, precio_iva: iva, activo: e.activo !== false, costo_proveedor: costo, utilidad, lleva_iva: Boolean(e.lleva_iva), adicional };
    const { error } = e.nuevo
      ? await supabase.from('lista_precios').insert({ codigo, ...fila })
      : await supabase.from('lista_precios').update(fila).eq('codigo', codigo);
    if (error) return setEstado({ tipo: 'danger', mensaje: error.code === '23505' ? `El código ${codigo} ya existe.` : error.message });
    setEditando(null);
    setEstado({ tipo: 'success', mensaje: `✓ ${codigo} guardado.` });
    recargar();
  };

  const leer = texto => {
    const r = parsearLista(texto);
    setImportar({ texto, leido: r, comparacion: compararLista(r.filas, precios) });
  };
  const leerArchivo = async ev => {
    const f = ev.target.files?.[0];
    if (!f) return;
    leer(await f.text());
    ev.target.value = '';
  };

  const aplicar = async () => {
    const { nuevos, cambiados } = importar.comparacion;
    const porCodigo = new Map(importar.leido.filas.map(f => [f.codigo, f]));
    setAplicando(true);
    let errores = 0;
    for (const n of nuevos) {
      const { error } = await supabase.from('lista_precios').insert({ codigo: n.codigo, descripcion: n.descripcion, categoria: n.categoria, precio: n.precio, precio_iva: n.precio_iva });
      if (error) errores++;
    }
    for (const c of cambiados) {
      const f = porCodigo.get(c.codigo);
      const cambio = {};
      for (const k of Object.keys(c.cambios)) cambio[k] = f[k];
      // si cambia el precio, el costo del proveedor guardado ya no corresponde
      if ('precio' in cambio || 'precio_iva' in cambio) cambio.costo_proveedor = null;
      const { error } = await supabase.from('lista_precios').update(cambio).eq('codigo', c.codigo);
      if (error) errores++;
    }
    setAplicando(false);
    setImportar(null);
    setEstado(errores
      ? { tipo: 'danger', mensaje: `Se aplicaron ${nuevos.length + cambiados.length - errores} cambios; ${errores} fallaron.` }
      : { tipo: 'success', mensaje: `✓ Lista actualizada: ${nuevos.length} nuevos, ${cambiados.length} con cambios.` });
    recargar();
  };

  const descargar = () => {
    const blob = new Blob([exportarCSV(precios)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lista_precios_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const cmp = importar?.comparacion;

  return (
    <section className="card" data-testid="precios-admin">
      <h2 className="section-title">Lista de precios 2027 (precio variable)</h2>
      <p className="text-xs text-brand-muted mt-0">
        Precio variable = costo del proveedor ÷ (1 − utilidad), más IVA si lo lleva, como en el Excel de los kits 2027. Solo lo ven Preventa y Admin.
        Ingeniería suma el precio con IVA para el precio de venta y usa el costo del proveedor para el margen real.
        Para actualizar muchos a la vez: copie las filas de Excel (código, descripción, precio, precio con IVA) y péguelas abajo, o suba un CSV; si cambia el precio de un ítem, su costo del proveedor se borra y hay que escribirlo en Editar.
      </p>

      <div className="flex flex-wrap gap-2 items-center mb-3 text-xs">
        <button type="button" className="bg-brand-blue text-white font-semibold px-3 py-1.5 rounded" onClick={() => setImportar(importar ? null : { texto: '' })}>
          {importar ? 'Cerrar importación' : '⬆ Pegar desde Excel o subir CSV'}
        </button>
        <button type="button" className="border border-border px-3 py-1.5 rounded text-brand-blue" onClick={descargar}>⬇ Descargar CSV</button>
        <button type="button" className="border border-border px-3 py-1.5 rounded text-brand-blue" onClick={() => abrir({ codigo: '', descripcion: '', categoria: 'Otros', precio: null, precio_iva: null, activo: true })}>+ Agregar ítem</button>
      </div>

      {importar && (
        <div className="border border-brand-blue/40 rounded-lg p-3 mb-3 bg-white" data-testid="importar-precios">
          <textarea className={`${input} w-full min-h-[110px] font-mono`} aria-label="Pegar lista de precios"
            placeholder={'FO338\tPanel solar Luxen LNVU-585N\t$ 429.000\t$ 510.510\nFO390\tPanel solar Luxen LNDT-625ND\t$ 390.900\t$ 390.900'}
            value={importar.texto} onChange={e => setImportar(x => ({ ...x, texto: e.target.value }))} />
          <div className="flex flex-wrap gap-2 mt-2 text-xs">
            <button type="button" className="bg-brand-blue text-white font-semibold px-3 py-1.5 rounded" onClick={() => leer(importar.texto)} disabled={!importar.texto?.trim()}>Revisar cambios</button>
            <button type="button" className="border border-border px-3 py-1.5 rounded" onClick={() => archivoRef.current?.click()}>Subir archivo CSV</button>
            <input ref={archivoRef} type="file" accept=".csv,.txt,text/csv" className="hidden" data-testid="archivo-precios" onChange={leerArchivo} />
          </div>

          {cmp && (
            <div className="mt-3 text-xs" data-testid="vista-previa-precios">
              <p className="m-0 font-semibold">
                {cmp.nuevos.length} nuevos · {cmp.cambiados.length} con cambios · {cmp.iguales} iguales
                {cmp.noVienen.length ? ` · ${cmp.noVienen.length} de la lista actual no vienen (no se tocan)` : ''}
              </p>
              {importar.leido.errores.length > 0 && (
                <ul className="text-red-700 m-0 mt-1 pl-4">{importar.leido.errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
              )}
              {cmp.sinDescripcion.length > 0 && <p className="text-amber-700 m-0 mt-1">Códigos nuevos sin descripción (no se agregan): {cmp.sinDescripcion.join(', ')}.</p>}
              {(cmp.nuevos.length > 0 || cmp.cambiados.length > 0) && (
                <div className="overflow-x-auto mt-2 max-h-64 overflow-y-auto">
                  <table className="w-full">
                    <thead><tr className="text-left text-brand-muted border-b border-border"><th className="py-1 pr-2">Código</th><th className="pr-2">Cambio</th><th className="pr-2">Antes</th><th>Después</th></tr></thead>
                    <tbody>
                      {cmp.nuevos.map(n => (
                        <tr key={n.codigo} className="border-b border-border"><td className="py-1 pr-2 font-semibold">{n.codigo}</td><td className="pr-2 text-green-700">Nuevo ({n.categoria})</td><td className="pr-2">—</td><td>{n.descripcion} · {pesos(n.precio)} / {pesos(n.precio_iva)}</td></tr>
                      ))}
                      {cmp.cambiados.flatMap(c => Object.entries(c.cambios).map(([k, [antes, despues]]) => (
                        <tr key={c.codigo + k} className="border-b border-border">
                          <td className="py-1 pr-2 font-semibold">{c.codigo}</td>
                          <td className="pr-2">{k === 'precio' ? 'Precio sin IVA' : k === 'precio_iva' ? 'Precio con IVA' : 'Descripción'}</td>
                          <td className="pr-2">{k === 'descripcion' ? antes : pesos(antes)}</td>
                          <td className="font-semibold">{k === 'descripcion' ? despues : pesos(despues)}</td>
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
              )}
              <button type="button" disabled={aplicando || !(cmp.nuevos.length + cmp.cambiados.length)} onClick={aplicar}
                className="mt-2 bg-green-700 text-white font-semibold px-3 py-1.5 rounded disabled:opacity-50">
                {aplicando ? 'Aplicando…' : `Aplicar ${cmp.nuevos.length + cmp.cambiados.length} cambios`}
              </button>
            </div>
          )}
        </div>
      )}

      {estado && <p role="status" className={`text-xs ${estado.tipo === 'danger' ? 'text-brand-danger' : 'text-green-700'}`}>{estado.mensaje}</p>}

      {editando && (
        <div className="border border-brand-blue/40 rounded-lg p-3 mb-3 bg-white grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs" data-testid="editor-precio">
          <label>Código<input className={`${input} w-full`} value={editando.codigo} disabled={!editando.nuevo} onChange={e => setEditando(x => ({ ...x, codigo: e.target.value }))} /></label>
          <label className="col-span-2">Descripción<input className={`${input} w-full`} value={editando.descripcion} onChange={e => setEditando(x => ({ ...x, descripcion: e.target.value }))} /></label>
          <label>Categoría
            <select className={`${input} w-full`} value={editando.categoria} onChange={e => setEditando(x => ({ ...x, categoria: e.target.value }))}>
              {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>Precio sin IVA<input className={`${input} w-full`} inputMode="numeric" value={editando.precioTxt} onChange={e => setEditando(x => ({ ...x, precioTxt: e.target.value }))} /></label>
          <label>Precio con IVA<input className={`${input} w-full`} inputMode="numeric" value={editando.ivaTxt} onChange={e => setEditando(x => ({ ...x, ivaTxt: e.target.value }))} /></label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={editando.activo !== false} onChange={e => setEditando(x => ({ ...x, activo: e.target.checked }))} /> Activo</label>
          <label>Costo del proveedor (sin IVA)<input className={`${input} w-full`} inputMode="numeric" aria-label="Costo del proveedor" value={editando.costoTxt || ''} onChange={e => setEditando(x => ({ ...x, costoTxt: e.target.value }))} /></label>
          <label>Utilidad (%)<input className={`${input} w-full`} inputMode="decimal" aria-label="Utilidad" value={editando.utilidadTxt || ''} onChange={e => setEditando(x => ({ ...x, utilidadTxt: e.target.value }))} /></label>
          <label>Adicional sin utilidad<input className={`${input} w-full`} inputMode="numeric" value={editando.adicionalTxt || ''} onChange={e => setEditando(x => ({ ...x, adicionalTxt: e.target.value }))} /></label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(editando.lleva_iva)} onChange={e => setEditando(x => ({ ...x, lleva_iva: e.target.checked }))} /> Lleva IVA</label>
          <div className="col-span-2 flex items-end">
            <button type="button" className="border border-border px-3 py-1.5 rounded text-brand-blue" onClick={() => setEditando(x => {
              const c = aNumero(x.costoTxt || '');
              if (!(c >= 0) || String(x.costoTxt || '').trim() === '') return x;
              const u = (aNumero(x.utilidadTxt || '0') || 0) / 100;
              const pv = c / (1 - u) * (x.lleva_iva ? 1.19 : 1) + (aNumero(x.adicionalTxt || '0') || 0);
              return { ...x, ivaTxt: precioTxt(Math.round(pv * 100) / 100), precioTxt: precioTxt(Math.round(pv / (x.lleva_iva ? 1.19 : 1) * 100) / 100) };
            })}>Calcular precio desde el costo</button>
          </div>
          <div className="col-span-2 sm:col-span-5 flex gap-2 items-end">
            <button type="button" className="bg-brand-blue text-white font-semibold px-3 py-1.5 rounded" onClick={guardar}>Guardar</button>
            <button type="button" className="text-brand-muted" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-2 text-xs">
        <input className={`${input} w-48`} placeholder="Buscar código o descripción" aria-label="Buscar precio" value={filtro} onChange={e => setFiltro(e.target.value)} />
        <select className={input} value={categoria} onChange={e => setCategoria(e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
        </select>
        <span className="text-brand-muted self-center">{visibles.length} de {precios.length}</span>
      </div>
      <div className="overflow-x-auto max-h-[28rem] overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-white">
            <tr className="text-left text-brand-muted border-b border-border"><th className="py-1 pr-2">Código</th><th className="pr-2">Descripción</th><th className="pr-2">Categoría</th><th className="pr-2 text-right">Sin IVA</th><th className="pr-2 text-right">Con IVA</th><th className="pr-2 text-right">Costo proveedor</th><th className="pr-2 text-right">Utilidad</th><th className="pr-2">Usado en</th><th></th></tr>
          </thead>
          <tbody>
            {visibles.map(p => (
              <tr key={p.codigo} className={`border-b border-border ${p.activo === false ? 'text-brand-muted' : ''}`}>
                <td className="py-1 pr-2 font-semibold">{p.codigo}</td>
                <td className="pr-2">{p.descripcion}{p.activo === false ? ' (inactivo)' : ''}</td>
                <td className="pr-2">{p.categoria}</td>
                <td className="pr-2 text-right">{p.precio === null ? <span className="text-amber-700">sin precio</span> : pesos(p.precio)}</td>
                <td className="pr-2 text-right">{pesos(p.precio_iva)}</td>
                <td className="pr-2 text-right">{p.costo_proveedor === null || p.costo_proveedor === undefined ? <span className="text-brand-muted">—</span> : pesos(p.costo_proveedor)}</td>
                <td className="pr-2 text-right">{p.utilidad ? `${(p.utilidad * 100).toLocaleString('es-CO')} %` : '—'}{p.lleva_iva ? ' + IVA' : ''}</td>
                <td className="pr-2 text-brand-muted">{(usados.get(p.codigo) || []).join(', ')}</td>
                <td><button type="button" className="text-brand-blue underline" onClick={() => abrir(p)}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
