// Hoja de vida del sistema en PDF (formato nuevo, IF-HV-FO-001 · formato 2.0).
// Misma letra y colores de la propuesta comercial; se genera en el navegador.
import { createElement } from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { registrarFuentes } from '../propuesta/PropuestaPdf';
import {
  CONDICIONES,
  ESTADOS_INSTALACION,
  FALLAS,
  TIPOS_INTERVENCION,
  capacidadW,
  describirCambio,
  etiquetaVersion,
  fechaCorta
} from '../../lib/hoja-vida';

const CODIGO = 'IF-HV-FO-001 · Formato 2.0';
const C = {
  azul: '#1F3B5C',
  azulMedio: '#2A5D94',
  naranja: '#D06A0C',
  fondoAzul: '#EAF1F8',
  fondoNaranja: '#FDF0E3',
  linea: '#C9D6E3',
  gris: '#5B6B82'
};
const NIVEL = {
  falla: { fondo: '#FDECE7', texto: '#9A2A0E' },
  alerta: { fondo: '#FFF4D6', texto: '#7A4B00' },
  instalacion: { fondo: '#E6EEFF', texto: '#0033A3' },
  ok: { fondo: '#DDF5E8', texto: '#0B5E3B' }
};
const FUENTE = 'URW Gothic';
const celda = { paddingVertical: 3, paddingHorizontal: 4 };
const s = StyleSheet.create({
  pagina: { fontFamily: FUENTE, fontSize: 8.5, color: '#111111', paddingTop: 78, paddingBottom: 56, paddingHorizontal: 42, lineHeight: 1.3 },
  enc: { position: 'absolute', top: 22, left: 42, right: 42, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1.5, borderColor: C.naranja, paddingBottom: 8 },
  logo: { width: 72, height: 40 },
  encTexto: { alignItems: 'flex-end' },
  encEtiqueta: { fontSize: 8, fontWeight: 700, color: C.naranja },
  encCliente: { fontSize: 7.5, color: C.azul, marginTop: 1 },
  titulo: { fontSize: 20, fontWeight: 700, color: C.azul, lineHeight: 1.15 },
  sub: { fontSize: 9.5, color: C.azulMedio, marginTop: 3 },
  chipFila: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  chip: { fontSize: 8.5, fontWeight: 700, paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8 },
  meta: { fontSize: 7.5, color: C.gris, marginLeft: 8 },
  kpis: { flexDirection: 'row', marginTop: 12, marginBottom: 4 },
  kpi: { flex: 1, backgroundColor: C.fondoAzul, paddingVertical: 7, paddingHorizontal: 5, marginRight: 4, borderRadius: 4 },
  kpiEtiqueta: { fontSize: 6.5, color: C.gris },
  kpiValor: { fontSize: 11, fontWeight: 700, color: C.azul, marginTop: 2 },
  seccion: { marginTop: 14 },
  h2: { fontSize: 11.5, fontWeight: 700, color: C.azul, marginBottom: 5, paddingBottom: 2, borderBottomWidth: 0.75, borderColor: C.linea },
  h3: { fontSize: 9, fontWeight: 700, color: C.azulMedio, marginTop: 8, marginBottom: 3 },
  alerta: { paddingVertical: 4, paddingHorizontal: 6, marginBottom: 3, borderRadius: 3, fontSize: 8.5 },
  tabla: { borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: C.linea },
  fila: { flexDirection: 'row' },
  cab: { flexDirection: 'row', backgroundColor: C.azul },
  cabTexto: { ...celda, color: '#FFFFFF', fontWeight: 700, fontSize: 7.5, borderRightWidth: 0.5, borderColor: C.linea },
  td: { ...celda, borderRightWidth: 0.5, borderBottomWidth: 0.5, borderColor: C.linea, fontSize: 8 },
  par: { backgroundColor: '#F7F9FC' },
  falta: { color: '#9A6400', fontWeight: 700 },
  vacio: { color: C.gris, fontStyle: 'italic' },
  dosCol: { flexDirection: 'row' },
  col: { flex: 1 },
  nota: { fontSize: 7, color: C.gris, marginTop: 4 }
});

const v = x => (x === null || x === undefined || x === '' ? '—' : typeof x === 'number' ? x.toLocaleString('es-CO', { maximumFractionDigits: 2 }) : String(x));
const vacio = x => x === null || x === undefined || String(x).trim() === '';

/** Tabla simple: cols = [[titulo, ancho %, fn(fila) => texto, {falta}]] */
function Tabla({ cols, filas, falta = [] }) {
  return (
    <View style={s.tabla}>
      <View style={s.cab} fixed={false}>
        {cols.map(([t, w]) => (
          <Text key={t} style={[s.cabTexto, { width: `${w}%` }]}>
            {t}
          </Text>
        ))}
      </View>
      {filas.map((f, i) => (
        <View key={i} style={[s.fila, i % 2 ? s.par : null]} wrap={false}>
          {cols.map(([t, w, fn, clave]) => {
            const texto = fn(f, i);
            const marcaFalta = clave && falta.includes(clave) && vacio(f[clave]);
            return (
              <Text key={t} style={[s.td, { width: `${w}%` }, marcaFalta ? s.falta : null]}>
                {marcaFalta ? 'Falta' : v(texto)}
              </Text>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function HojaVidaDoc({ hoja, intervenciones, cambios, estado, hoy, logo }) {
  const cap = capacidadW(hoja);
  const bats = hoja.baterias || [];
  const kwh = bats.reduce((t, b) => t + (Number(b.kwh) || 0), 0);
  const inv = hoja.inversores || [];
  const niv = NIVEL[estado.nivel] || NIVEL.ok;
  const marcarFaltas = hoja.estado_instalacion === 'por_instalar' ? [] : ['serial', 'tension_v', 'corriente_a'];
  const ivs = intervenciones.filter(x => !x.anulada);
  return (
    <Document title={`Hoja de vida · ${hoja.cliente}`} author="Sinergy Soluciones Integrales" subject="Hoja de vida del sistema fotovoltaico">
      <Page size="A4" style={s.pagina}>
        <View style={s.enc} fixed>
          <Image src={logo} style={s.logo} />
          <View style={s.encTexto}>
            <Text style={s.encEtiqueta}>Hoja de vida del sistema fotovoltaico</Text>
            <Text style={s.encCliente}>
              {hoja.cliente} · {etiquetaVersion(hoja.version)} · generada el {fechaCorta(hoy)}
            </Text>
          </View>
        </View>

        <Text style={s.titulo}>{hoja.cliente}</Text>
        <Text style={s.sub}>{[hoja.ubicacion, hoja.direccion, hoja.kit_codigo ? `Kit ${hoja.kit_codigo}` : null, hoja.tipo_sistema].filter(Boolean).join(' · ') || ' '}</Text>
        <View style={s.chipFila}>
          <Text style={[s.chip, { backgroundColor: niv.fondo, color: niv.texto }]}>{estado.etiqueta}</Text>
          <Text style={s.meta}>
            {ESTADOS_INSTALACION[hoja.estado_instalacion]} · versión {etiquetaVersion(hoja.version)}
          </Text>
        </View>

        <View style={s.kpis}>
          {[
            ['Capacidad', cap ? `${v(cap / 1000)} kWp` : '—'],
            ['Paneles', hoja.paneles?.cantidad ? `${hoja.paneles.cantidad} × ${v(hoja.paneles.potencia_w)} W` : '—'],
            ['Inversor', inv.length ? `${inv.length > 1 ? `${inv.length} × ` : ''}${v(inv[0].potencia_kw)} kW` : '—'],
            ['Baterías', bats.length ? `${bats.length} · ${v(kwh)} kWh` : 'Sin baterías'],
            ['Instalado', hoja.fecha_instalacion ? fechaCorta(hoja.fecha_instalacion) : '—'],
            ['Próximo preventivo', estado.proximo ? fechaCorta(estado.proximo) : '—']
          ].map(([t, x], i) => (
            <View key={t} style={[s.kpi, i === 5 ? { marginRight: 0, backgroundColor: C.fondoNaranja } : null]}>
              <Text style={s.kpiEtiqueta}>{t}</Text>
              <Text style={s.kpiValor}>{x}</Text>
            </View>
          ))}
        </View>

        {estado.alertas.length > 0 && (
          <View style={s.seccion}>
            <Text style={s.h2}>Alertas</Text>
            {estado.alertas.map((a, i) => (
              <Text key={i} style={[s.alerta, { backgroundColor: (NIVEL[a.nivel] || NIVEL.alerta).fondo, color: (NIVEL[a.nivel] || NIVEL.alerta).texto }]}>
                {a.texto}
              </Text>
            ))}
          </View>
        )}

        {estado.garantias.length > 0 && (
          <View style={s.seccion} wrap={false}>
            <Text style={s.h2}>Garantías</Text>
            <Tabla
              cols={[
                ['Equipo', 46, g => g.equipo],
                ['Años', 14, g => g.anos],
                ['Vence', 20, g => fechaCorta(g.vence)],
                ['Estado', 20, g => (g.dias < 0 ? 'Vencida' : g.dias <= 60 ? `Faltan ${g.dias} días` : 'Vigente')]
              ]}
              filas={estado.garantias}
            />
          </View>
        )}

        <View style={s.seccion}>
          <Text style={s.h2}>Equipos instalados</Text>
          {hoja.paneles?.marca || hoja.paneles?.modelo ? (
            <Text>
              Paneles: {[hoja.paneles.marca, hoja.paneles.modelo].filter(Boolean).join(' ')}
              {hoja.paneles.potencia_w ? `, ${v(hoja.paneles.potencia_w)} W` : ''}
              {hoja.paneles.cantidad ? ` · ${hoja.paneles.cantidad} unidades` : ''}
            </Text>
          ) : (
            <Text style={s.vacio}>Paneles sin registrar.</Text>
          )}

          {(hoja.strings || []).length > 0 && (
            <>
              <Text style={s.h3}>Strings</Text>
              <Tabla
                falta={marcarFaltas}
                cols={[
                  ['N°', 8, f => f.n],
                  ['Inversor', 10, f => f.inversor],
                  ['MPPT', 9, f => f.mppt],
                  ['Paneles', 11, f => f.paneles],
                  ['Tensión (V)', 14, f => f.tension_v, 'tension_v'],
                  ['Corriente (A)', 15, f => f.corriente_a, 'corriente_a'],
                  ['Radiación (W/m²)', 17, f => f.radiacion],
                  ['Temp. (°C)', 16, f => f.temperatura]
                ]}
                filas={hoja.strings}
              />
            </>
          )}

          {inv.length > 0 && (
            <>
              <Text style={s.h3}>Inversores</Text>
              <Tabla
                falta={marcarFaltas}
                cols={[
                  ['N°', 6, (f, i) => i + 1],
                  ['Modelo', 26, f => f.modelo || f.marca],
                  ['N° de serie', 22, f => f.serial, 'serial'],
                  ['DC (V / A)', 14, f => (f.dc_v || f.dc_a ? `${v(f.dc_v)} / ${v(f.dc_a)}` : '—')],
                  ['AC entrada', 14, f => (f.ac_in_v || f.ac_in_a ? `${v(f.ac_in_v)} / ${v(f.ac_in_a)}` : '—')],
                  ['AC salida', 18, f => (f.ac_out_v || f.ac_out_a ? `${v(f.ac_out_v)} / ${v(f.ac_out_a)}` : '—')]
                ]}
                filas={inv}
              />
            </>
          )}

          {bats.length > 0 && (
            <>
              <Text style={s.h3}>Baterías</Text>
              <Tabla
                falta={marcarFaltas}
                cols={[
                  ['N°', 6, (f, i) => i + 1],
                  ['Modelo', 30, f => f.modelo || f.marca],
                  ['N° de serie', 22, f => f.serial, 'serial'],
                  ['kWh', 10, f => f.kwh],
                  ['Tecnología', 14, f => f.tecnologia],
                  ['Ciclos', 9, f => f.ciclos],
                  ['Equipo', 9, f => CONDICIONES[f.condicion] || '—']
                ]}
                filas={bats}
              />
            </>
          )}

          {((hoja.estructura || []).length > 0 || (hoja.cableado || []).length > 0) && (
            <View style={[s.dosCol, { marginTop: 4 }]}>
              <View style={[s.col, { marginRight: 8 }]}>
                <Text style={s.h3}>Estructura y soportes</Text>
                {(hoja.estructura || []).length ? (
                  <Tabla cols={[['Ítem', 72, f => f.tipo], ['Cant.', 28, f => f.cantidad]]} filas={hoja.estructura} />
                ) : (
                  <Text style={s.vacio}>Sin registrar.</Text>
                )}
              </View>
              <View style={s.col}>
                <Text style={s.h3}>Cableado y protecciones</Text>
                {(hoja.cableado || []).length ? (
                  <Tabla cols={[['Ítem', 72, f => [f.tipo, f.calibre ? `#${f.calibre}` : null, f.capacidad].filter(Boolean).join(' · ')], ['Cant.', 28, f => f.longitud ? `${v(f.longitud)} m` : f.cantidad]]} filas={hoja.cableado} />
                ) : (
                  <Text style={s.vacio}>Sin registrar.</Text>
                )}
              </View>
            </View>
          )}
        </View>

        <View style={s.seccion}>
          <Text style={s.h2}>Intervenciones</Text>
          {ivs.length ? (
            <Tabla
              cols={[
                ['Fecha', 12, f => fechaCorta(f.fecha)],
                ['Tipo', 12, f => TIPOS_INTERVENCION[f.tipo]],
                ['Observación', 36, f => f.observacion],
                ['Falló', 14, f => (f.fallo ? (f.que_fallo || []).map(c => FALLAS[c] || c).join(', ') || 'Sí' : 'No')],
                ['Apagado', 9, f => (f.fallo ? (f.sistema_apagado ? 'Sí' : 'No') : '—')],
                ['Resuelta', 17, f => (f.fallo ? (f.resuelta ? (f.resuelta_en ? fechaCorta(f.resuelta_en) : 'Sí') : 'Pendiente') : '—')]
              ]}
              filas={ivs}
            />
          ) : (
            <Text style={s.vacio}>Sin intervenciones registradas.</Text>
          )}
        </View>

        {(hoja.seriales || []).length > 0 && (
          <View style={s.seccion}>
            <Text style={s.h2}>Seriales de paneles</Text>
            <Tabla
              falta={marcarFaltas}
              cols={[
                ['N°', 8, (f, i) => i + 1],
                ['String', 10, f => f.string],
                ['Serial', 36, f => f.serial, 'serial'],
                ['Proveedor', 20, f => f.proveedor],
                ['Rayones', 11, f => (f.rayones === true ? 'Sí' : f.rayones === false ? 'No' : '—')],
                ['Equipo', 15, f => CONDICIONES[f.condicion] || '—']
              ]}
              filas={hoja.seriales}
            />
          </View>
        )}

        {cambios.length > 0 && (
          <View style={s.seccion}>
            <Text style={s.h2}>Últimos cambios</Text>
            <Tabla
              cols={[
                ['Versión', 9, c => etiquetaVersion(c.version)],
                ['Fecha', 13, c => fechaCorta(String(c.fecha).slice(0, 10))],
                ['Quién', 17, c => c.usuario_nombre || 'Sistema'],
                ['Cambio', 36, c => (c.detalle || []).slice(0, 3).map(describirCambio).join('; ') + ((c.detalle || []).length > 3 ? ` (+${c.detalle.length - 3})` : '') || c.accion],
                ['Observación', 25, c => c.observacion]
              ]}
              filas={cambios.slice(0, 12)}
            />
            <Text style={s.nota}>El historial completo está en la app; la base de datos lo registra en cada cambio y no se puede editar ni borrar.</Text>
          </View>
        )}
      </Page>
    </Document>
  );
}

export async function descargarHojaVidaPdf({ hoja, intervenciones, cambios = [], estado, hoy }) {
  const base = window.location.origin;
  const [{ pdf }, { numerarPaginas }, fuente] = await Promise.all([
    import('@react-pdf/renderer'),
    import('../propuesta/numerar'),
    fetch(`${base}/fonts/URWGothic-Book.ttf`).then(r => r.arrayBuffer())
  ]);
  registrarFuentes(base);
  const sinNumerar = await pdf(createElement(HojaVidaDoc, { hoja, intervenciones, cambios, estado, hoy, logo: `${base}/propuesta/logo.jpg` })).toBlob();
  const numerado = await numerarPaginas(await sinNumerar.arrayBuffer(), fuente, CODIGO);
  const blob = new Blob([numerado], { type: 'application/pdf' });
  const seguro = String(hoja.cliente || 'Cliente').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Hoja de vida - ${seguro} - ${hoy}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default HojaVidaDoc;
