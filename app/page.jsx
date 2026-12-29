'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import Header from '../components/Header';
import DimensionadorTab from '../components/DimensionadorTab';
import ParametrosTab from '../components/ParametrosTab';
import ProyectosTab from '../components/ProyectosTab';
import HojasVidaLista from '../components/hojas-vida/HojasVidaLista';
import HojaVidaDetalle from '../components/hojas-vida/HojaVidaDetalle';
import ViabilityModal from '../components/ViabilityModal';
import AuthGate from '../components/AuthGate';
import { sumarDiasBogota, hoyBogota } from '../lib/fechas';
import { descargarFicha } from '../lib/ficha-whatsapp';
import { downloadCommercialCardPNG } from '../lib/generate-card';
import CotizadorV5 from '../components/CotizadorV5';
import PortafolioView from '../components/PortafolioView';
import AdministracionView from '../components/AdministracionView';
import IngenieriaMedida from '../components/IngenieriaMedida';
import { useCatalogo } from '../lib/catalogo';
import { usePortafolio } from '../lib/portafolio';
import { dimensionarV5, precioOferta, equipoV5, TIPO_AISLADO } from '../lib/motor-v5';
import {
  KITS,
  DEFAULT_BUSINESS_PARAMS,
  DEFAULT_INSTALL_PROJECT_PARAMS,
  DEFAULT_APPLIANCES
} from '../lib/constants';
import {
  fmt,
  calcManualBattery,
  findCheapestBattery,
  findOptimizedSolution,
  calcOptimizedBOM,
  calcOptimizedPrice,
  calcKitPricing,
  recommendKit,
  calcInstallCost,
  calcProjectTotals,
  generateEngineeringAdvisories
} from '../lib/solar-engine';

// Cotizador 2027 (motor v5): estado inicial
const entradaInicial = () => ({
  tipoSistema: TIPO_AISLADO,
  servicio: 'Sin red',
  meses: Array(12).fill(''),
  equipos: [equipoV5()],
  consumoFuturo: 0,
  areaLibre: '',
  sombras: 'No',
  distancia: '',
  noches: 1,
  respaldoW: '',
  respaldoHoras: '',
  factura: null
});
const ofertaInicial = () => ({ kitCodigo: '', formaPago: 'Contado', descuento: 0, autorizacion: '' });

export default function Home() {
  return (
    <AuthGate>
      {({ perfil, salir }) =>
        perfil.rol === 'infraestructura' ? <IrAVisitas /> : <DimensionadorApp perfil={perfil} salir={salir} />
      }
    </AuthGate>
  );
}

// Infraestructura trabaja en la vista de visitas de campo
function IrAVisitas() {
  useEffect(() => {
    window.location.replace('/visitas');
  }, []);
  return null;
}

function DimensionadorApp({ perfil, salir }) {
  // Pestaña activa: 'cotizador' | 'portafolio' | 'proyectos' | (Preventa) 'ingenieria' | 'parametros'
  const [activeTab, setActiveTab] = useState('cotizador');
  const [hojaAbierta, setHojaAbierta] = useState(null);
  const esPreventa = perfil?.rol === 'preventa' || perfil?.rol === 'admin';

  // ---- Cotizador 2027 (motor v5) ----
  const portafolio = usePortafolio();
  const [cotizacion, setCotizacion] = useState(() => ({ entrada: entradaInicial(), oferta: ofertaInicial() }));
  const setEntrada = upd => setCotizacion(c => ({ ...c, entrada: typeof upd === 'function' ? upd(c.entrada) : upd }));
  const setOferta = upd => setCotizacion(c => ({ ...c, oferta: typeof upd === 'function' ? upd(c.oferta) : upd }));
  const resultadoV5 = useMemo(
    () => (portafolio.kits.length ? dimensionarV5(cotizacion.entrada, portafolio.kits, portafolio.parametros) : null),
    [cotizacion.entrada, portafolio.kits, portafolio.parametros]
  );
  const kitCotizado = useMemo(() => {
    if (!resultadoV5) return null;
    const codigo = cotizacion.oferta.kitCodigo;
    return codigo ? resultadoV5.kits.find(k => k.codigo === codigo) || null : resultadoV5.kit;
  }, [resultadoV5, cotizacion.oferta.kitCodigo]);
  const precioV5 = useMemo(() => (kitCotizado ? precioOferta(kitCotizado, cotizacion.oferta) : null), [kitCotizado, cotizacion.oferta]);
  // El método anterior (pestaña Ingeniería) guarda con su propio id para no pisar una cotización 2027
  const [proyectoIdLegacy, setProyectoIdLegacy] = useState(null);

  // Metadatos del cliente
  const [projectMeta, setProjectMeta] = useState({
    cliente: '',
    telefono: '',
    cedula: '',
    niu: '',
    ubicacion: ''
  });

  // Lista de electrodomésticos
  const [appliances, setAppliances] = useState(DEFAULT_APPLIANCES);

  // Parámetros técnicos del sitio
  const [siteParams, setSiteParams] = useState({
    kwhMonth: 300,
    useTableSum: false,
    panelW: 625,
    battKwh: 11.0,
    autonomyHours: 14,
    voltage: 48,
    voltageOverride: 'auto',
    hsp: 3.8,
    efficiency: 0.78,
    dod: 0.95,
    safetyFactor: 1.25,
    showAdvanced: false
  });

  // Parámetros de negocio e instalación
  const [businessParams, setBusinessParams] = useState(DEFAULT_BUSINESS_PARAMS);
  const [projectInstallParams, setProjectInstallParams] = useState(DEFAULT_INSTALL_PROJECT_PARAMS);

  // Observaciones técnicas aplicadas (Sinergy Advisor)
  const [appliedAdvisories, setAppliedAdvisories] = useState({});

  // Lista de proyectos guardados en Supabase
  const [proyectos, setProyectos] = useState([]);
  const [loadingProyectos, setLoadingProyectos] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);

  // Proyecto abierto (null = nuevo, aún sin guardar)
  const [proyectoId, setProyectoId] = useState(null);
  // Diseño de Ingeniería a la medida del proyecto abierto (se conserva al guardar la cotización)
  const [diseno, setDiseno] = useState(null);
  const [disenoGuardado, setDisenoGuardado] = useState(null);
  const [viabilidadEn, setViabilidadEn] = useState(null); // cuándo pidió el asesor la viabilidad del proyecto abierto
  const catalogo = useCatalogo(perfil?.rol === 'preventa' || perfil?.rol === 'admin');
  const [viabilityOpen, setViabilityOpen] = useState(false);
  const puedeBorrar = perfil?.rol === 'preventa' || perfil?.rol === 'admin';

  // =========================================================================
  // MOTOR DE CÁLCULO EN TIEMPO REAL (REACTIVO Y BLINDADO TÉCNICAMENTE)
  // =========================================================================
  const calculationData = useMemo(() => {
    // 1. Consumo diario Wh y Carga Simultánea W
    let tableDailyWh = 0;
    let simultaneousW = 0;

    appliances.forEach(a => {
      const p = parseFloat(a.power) || 0;
      const q = parseFloat(a.qty) || 0;
      const h = parseFloat(a.hours) || 0;
      tableDailyWh += p * q * h;
      simultaneousW += p * q;
    });

    const dailyWh = siteParams.useTableSum
      ? tableDailyWh
      : (siteParams.kwhMonth / 30) * 1000;

    const peakLoadW = simultaneousW;

    // 2. Potencia FV requerida y número de paneles
    const fvPowerNeeded =
      dailyWh / ((siteParams.hsp || 3.8) * (siteParams.efficiency || 0.78));

    let numPaneles = Math.max(1, Math.ceil(fvPowerNeeded / siteParams.panelW));
    if (appliedAdvisories['reserva-nubosidad']) {
      numPaneles += 2;
    }

    // 3. Inversor: Evaluado por Carga Simultánea Y Capacidad de entrada FV
    let rawInverterW = Math.round(peakLoadW * (siteParams.safetyFactor || 1.25));

    // REGLA DE INGENIERÍA:
    // El inversor 3kW solo admite hasta 5 paneles (3.000W MPPT).
    // Si se requieren 6 o más paneles, el inversor mínimo DEBE ser 5kW (48V).
    if (numPaneles > 12) {
      rawInverterW = Math.max(rawInverterW, 8000);
    } else if (numPaneles > 10) {
      rawInverterW = Math.max(rawInverterW, 6400);
    } else if (numPaneles > 5) {
      rawInverterW = Math.max(rawInverterW, 5000);
    }

    let candidateInvW = 3000;
    if (rawInverterW <= 3000) candidateInvW = 3000;
    else if (rawInverterW <= 5000) candidateInvW = 5000;
    else if (rawInverterW <= 6400) candidateInvW = 6400;
    else if (rawInverterW <= 8000) candidateInvW = 8000;
    else if (rawInverterW <= 10000) candidateInvW = 10000;
    else if (rawInverterW <= 12000) candidateInvW = 12000;
    else candidateInvW = 15000;

    // Upgrade por arranque de motores si está activo
    let inverterW = candidateInvW;
    if (appliedAdvisories['motor-inrush']) {
      inverterW = candidateInvW <= 3000 ? 5000 : candidateInvW <= 5000 ? 6400 : 8000;
    }

    // 4. Voltaje del sistema estrictamente sincronizado con el inversor
    const voltage =
      siteParams.voltageOverride === 'auto'
        ? inverterW <= 3000
          ? 24
          : 48
        : parseFloat(siteParams.voltageOverride) || 48;

    // 5. Dimensionamiento del banco de baterías
    const hourlyWh = dailyWh / 24;
    const nightWh = hourlyWh * (siteParams.autonomyHours || 14);
    const bankKwh = nightWh / 1000 / (siteParams.dod || 0.95);

    let batteryCalc = calcManualBattery(bankKwh, voltage, siteParams.battKwh, inverterW);
    if (appliedAdvisories['battery-crate']) {
      const kwPorBat = siteParams.battKwh >= 15 ? 7.5 : 5.1;
      const reqCrate = Math.ceil(inverterW / 1000 / kwPorBat);
      if (batteryCalc.qty < reqCrate) {
        batteryCalc = {
          ...batteryCalc,
          qty: reqCrate,
          total: batteryCalc.unitPrice * reqCrate,
          totalKwh: reqCrate * siteParams.battKwh
        };
      }
    }
    const numBatteries = batteryCalc.qty;

    // 6. Selección dinámica de Kit Recomendado (evalúa paneles, baterías e inversor)
    const kitResult = recommendKit(numPaneles * siteParams.panelW, bankKwh, inverterW);
    if (kitResult?.kit) {
      kitResult.pricing = calcKitPricing(kitResult.kit);
    }

    // 7. Sistema Optimizado (Ingeniería a la medida con voltaje estrictamente blindado)
    const optimizedSolution = findOptimizedSolution(numPaneles, null, inverterW);
    let optimizedResult = null;
    if (optimizedSolution) {
      const optInverterW = optimizedSolution.totalInverterW || optimizedSolution.inverter.w;
      // El voltaje de batería del optimizado se deriva 100% del inversor seleccionado
      const optVoltage = optInverterW <= 3000 ? 24 : 48;
      
      const batteryOpt = findCheapestBattery(bankKwh, optVoltage, optInverterW);
      const bomOpt = calcOptimizedBOM(optimizedSolution, siteParams.panelW, batteryOpt);
      const pricingOpt = calcOptimizedPrice(bomOpt, optimizedSolution);
      optimizedResult = {
        ...optimizedSolution,
        bom: bomOpt,
        pricing: pricingOpt,
        batteryOpt,
        voltage: optVoltage
      };
    }

    // 8. Costos de Instalación y Viáticos
    const installResult = calcInstallCost(projectInstallParams, businessParams);

    // 9. Consolidado Financiero del Proyecto
    const equiposPrecioFinal = kitResult?.pricing?.precioContado || kitResult?.pricing?.precioFinal || 0;
    const equiposBOM = kitResult?.pricing?.bom?.total || 0;
    const projectTotals = calcProjectTotals(
      equiposBOM,
      equiposPrecioFinal,
      installResult,
      businessParams
    );

    const calculo = {
      dailyWh,
      peakLoadW,
      fvPowerNeeded,
      numPaneles,
      bankKwh,
      numBatteries,
      inverterW,
      voltage,
      batteryOpt: optimizedResult?.batteryOpt || batteryCalc
    };

    return {
      calculo,
      kitResult,
      optimizedResult,
      installResult,
      projectTotals
    };
  }, [
    appliances,
    siteParams,
    businessParams,
    projectInstallParams,
    appliedAdvisories
  ]);

  // Sincronizar voltaje en siteParams cuando está en 'auto'
  useEffect(() => {
    if (siteParams.voltageOverride === 'auto' && calculationData.calculo.voltage !== siteParams.voltage) {
      setSiteParams(p => ({ ...p, voltage: calculationData.calculo.voltage }));
    }
  }, [calculationData.calculo.voltage, siteParams.voltageOverride, siteParams.voltage]);

  // Asesor de ingeniería (Sinergy Advisor)
  const advisories = useMemo(() => {
    return generateEngineeringAdvisories(
      appliances,
      calculationData.calculo,
      calculationData.calculo.inverterW,
      appliedAdvisories
    );
  }, [appliances, calculationData.calculo, appliedAdvisories]);

  const handleToggleAdvisory = advisoryId => {
    setAppliedAdvisories(prev => ({
      ...prev,
      [advisoryId]: !prev[advisoryId]
    }));
  };

  // =========================================================================
  // SUPABASE: CONSULTAR, GUARDAR, CARGAR Y ELIMINAR PROYECTOS
  // =========================================================================
  const fetchProyectos = async () => {
    setLoadingProyectos(true);
    try {
      const { data, error } = await supabase
        .from('proyectos')
        .select('*')
        .order('creado_en', { ascending: false });

      if (error) throw error;
      if (data) setProyectos(data);
    } catch (err) {
      console.error('Error al consultar proyectos en Supabase:', err);
    } finally {
      setLoadingProyectos(false);
    }
  };

  useEffect(() => {
    fetchProyectos();
  }, []);

  // Guarda el proyecto abierto: lo crea si es nuevo o actualiza el existente.
  // Devuelve el id del proyecto (o null si falló).
  const handleSaveCloud = async () => {
    setSaveStatus({ type: 'muted', message: 'Guardando proyecto en Supabase…' });

    try {
      const payload = {
        cliente: projectMeta.cliente || null,
        telefono: projectMeta.telefono || null,
        cedula: projectMeta.cedula || null,
        niu: projectMeta.niu || null,
        ubicacion: projectMeta.ubicacion || null,
        parametros: {
          ...siteParams,
          voltage: calculationData.calculo.voltage,
          instalacion: projectInstallParams,
          tarifas: businessParams
        },
        equipos: appliances,
        resultados: {
          consumo_diario_wh: calculationData.calculo.dailyWh,
          potencia_fv_wp: calculationData.calculo.fvPowerNeeded,
          num_paneles: calculationData.calculo.numPaneles,
          num_baterias: calculationData.calculo.numBatteries,
          inversor_w: calculationData.calculo.inverterW,
          precio_instalacion: calculationData.installResult.precioFinal,
          precio_total_proyecto: calculationData.projectTotals.precioVentaTotal,
          margen_bruto_total_pct: calculationData.projectTotals.margenBrutoPct,
          sistema_optimizado_detalle: calculationData.optimizedResult || null,
          instalacion_detalle: calculationData.installResult || null
        },
        kit_recomendado: calculationData.kitResult?.kit
          ? `${calculationData.kitResult.kit.id} — ${calculationData.kitResult.kit.nombre}`
          : null,
        kit_cumple: calculationData.kitResult?.cumple || null,
        precio_equipos: calculationData.kitResult?.pricing?.bom?.total || null,
        precio_con_descuento: calculationData.kitResult?.pricing?.precioReferido || calculationData.kitResult?.pricing?.precioConDescuento || null,
        precio_final: calculationData.kitResult?.pricing?.precioContado || calculationData.kitResult?.pricing?.precioFinal || null
      };

      let id = proyectoIdLegacy;
      if (id) {
        const { error } = await supabase.from('proyectos').update(payload).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('proyectos')
          .insert({
            ...payload,
            estado: 'cotizado',
            fecha_proximo_contacto: sumarDiasBogota(3),
            notas_seguimiento: ''
          })
          .select('id')
          .single();
        if (error) throw error;
        id = data.id;
        setProyectoIdLegacy(id);
      }

      setSaveStatus({
        type: 'success',
        message: proyectoIdLegacy ? '✓ Cambios guardados en el proyecto.' : '✓ Proyecto guardado con seguimiento activo.'
      });
      fetchProyectos();
      return id;
    } catch (err) {
      setSaveStatus({ type: 'danger', message: 'Error al guardar en Supabase: ' + err.message });
      return null;
    }
  };

  // Abre un proyecto: los cotizados con el portafolio 2027 van al cotizador; los
  // anteriores se abren en Ingeniería (Preventa) o se pasan al cotizador 2027.
  const handleLoadProject = project => {
    if (project.motor === 'v5' || project.parametros?.motor === 'v5') return cargarProyectoV5(project);
    if (esPreventa && !confirm(`"${project.cliente || 'Proyecto'}" se cotizó con el método anterior.\n\nAceptar: abrirlo en el cotizador 2027 (al guardarlo queda recotizado con el portafolio 2027).\nCancelar: abrirlo sin cambios en Ingeniería.`)) {
      return cargarProyectoLegacy(project);
    }
    if (!esPreventa) {
      alert(`"${project.cliente || 'Proyecto'}" se cotizó con el método anterior. Se abre en el cotizador 2027 con sus equipos; revise el consumo y, al guardarlo, quedará recotizado con el portafolio 2027.`);
    }
    return cargarProyectoV5(project, { convertir: true });
  };

  const cargarProyectoV5 = (project, { convertir = false } = {}) => {
    const guardada = project.parametros?.entrada || {};
    const equipos = Array.isArray(project.equipos) && project.equipos.length ? project.equipos.map(equipoV5) : [equipoV5()];
    const meses = Array.isArray(guardada.meses) ? [...guardada.meses, ...Array(12).fill('')].slice(0, 12) : Array(12).fill('');
    if (convertir && project.parametros?.kwhMonth && !project.parametros?.useTableSum) meses[0] = String(project.parametros.kwhMonth);
    setCotizacion({
      entrada: { ...entradaInicial(), ...guardada, meses, equipos },
      oferta: {
        ...ofertaInicial(),
        ...(convertir ? {} : project.parametros?.oferta || {}),
        ...(project.kit_codigo && !convertir ? { formaPago: project.forma_pago || 'Contado', descuento: Number(project.descuento_pct) || 0, autorizacion: project.descuento_autorizacion || '' } : {})
      }
    });
    setProjectMeta({
      cliente: project.cliente || '',
      telefono: project.telefono || '',
      cedula: project.cedula || '',
      niu: project.niu || '',
      ubicacion: project.ubicacion || ''
    });
    setProyectoId(project.id);
    setDiseno(project.parametros?.ingenieria || null);
    setViabilidadEn(project.viabilidad_solicitada_en || null);
    setDisenoGuardado(project.parametros?.ingenieria || null);
    setSaveStatus(null);
    setActiveTab('cotizador');
  };

  const cargarProyectoLegacy = project => {
    if (project.parametros) {
      setSiteParams(prev => ({
        ...prev,
        ...project.parametros
      }));
      if (project.parametros.instalacion) {
        setProjectInstallParams(project.parametros.instalacion);
      }
      if (project.parametros.tarifas) {
        setBusinessParams(project.parametros.tarifas);
      }
    }
    if (project.equipos && Array.isArray(project.equipos)) {
      setAppliances(project.equipos);
    }
    setProjectMeta({
      cliente: project.cliente || '',
      telefono: project.telefono || '',
      cedula: project.cedula || '',
      niu: project.niu || '',
      ubicacion: project.ubicacion || ''
    });
    setProyectoIdLegacy(project.id);
    setSaveStatus(null);
    setActiveTab('ingenieria');
  };

  const handleDeleteProject = async id => {
    if (!puedeBorrar) {
      alert('Solo Preventa o un administrador pueden eliminar proyectos.');
      return;
    }
    if (!confirm('¿Seguro que deseas eliminar este proyecto de la base de datos?')) return;
    try {
      const { error } = await supabase.from('proyectos').delete().eq('id', id);
      if (error) throw error;
      setProyectos(prev => prev.filter(p => p.id !== id));
      if (id === proyectoId) {
        setDiseno(null);
        setDisenoGuardado(null);
      }
      if (id === proyectoId) setProyectoId(null);
      if (id === proyectoIdLegacy) setProyectoIdLegacy(null);
    } catch (err) {
      alert('Error al eliminar proyecto: ' + err.message);
    }
  };

  const handleExportJson = () => {
    const exportData = {
      metadata: projectMeta,
      siteParams,
      appliances,
      calculation: calculationData,
      businessParams,
      projectInstallParams,
      fechaExport: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;

    const clientName = projectMeta.cliente ? projectMeta.cliente : 'Sinergy';
    const cleanClient = clientName.split(' ').join('_');
    const todayDate = hoyBogota();
    a.download = 'Proyecto_FV_' + cleanClient + '_' + todayDate + '.json';

    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    if (!confirm('¿Restablecer todos los parámetros del dimensionador al valor inicial?')) return;
    setAppliances(DEFAULT_APPLIANCES);
    setSiteParams({
      kwhMonth: 300,
      useTableSum: false,
      panelW: 625,
      battKwh: 11.0,
      autonomyHours: 14,
      voltage: 48,
      voltageOverride: 'auto',
      hsp: 3.8,
      efficiency: 0.78,
      dod: 0.95,
      safetyFactor: 1.25,
      showAdvanced: false
    });
    setAppliedAdvisories({});
    setProjectMeta({
      cliente: '',
      telefono: '',
      cedula: '',
      niu: '',
      ubicacion: ''
    });
    setSaveStatus(null);
    setProyectoIdLegacy(null);
  };

  // Descarga automática de la ficha comercial gráfica (PNG) y apertura de WhatsApp
  const handleOpenCommercialCard = () => {
    // 1. Descarga automática de la imagen PNG con datos actuales
    downloadCommercialCardPNG(projectMeta, calculationData.calculo, calculationData.kitResult, siteParams);

    // 2. Abre WhatsApp con el mensaje estructurado
    const kit = calculationData.kitResult?.kit;
    const precio = calculationData.kitResult?.pricing?.precioCredito || calculationData.kitResult?.pricing?.precioFinal;
    const clientName = projectMeta.cliente ? projectMeta.cliente : 'Estimado cliente';
    const ubicacion = projectMeta.ubicacion ? projectMeta.ubicacion : 'Colombia';
    const kitNombre = kit ? `${kit.id} — ${kit.nombre}` : 'Personalizado';

    const lines = [
      '*PROPUESTA COMERCIAL — SINERGY SOLUCIONES INTEGRALES*',
      '',
      `👤 *Cliente:* ${clientName}`,
      `📍 *Ubicación:* ${ubicacion}`,
      `☀️ *Kit Recomendado:* ${kitNombre}`,
      `⚡ *Potencia FV:* ${calculationData.calculo.numPaneles} paneles (${calculationData.calculo.numPaneles * siteParams.panelW} Wp)`,
      `🔋 *Baterías:* ${calculationData.calculo.numBatteries} unidades (${calculationData.calculo.bankKwh.toFixed(1)} kWh)`,
      `🔌 *Inversor:* ${calculationData.calculo.inverterW / 1000} kW (120/240V)`,
      '',
      `💰 *Precio Normal (Llave en Mano):* $${Number(precio || 0).toLocaleString('es-CO')} COP`,
      '',
      '_Propuesta oficial generada por Sinergy Soluciones Integrales._'
    ];
    const texto = encodeURIComponent(lines.join('\n'));
    const phone = projectMeta.telefono ? projectMeta.telefono.replace(/\D/g, '') : '';
    const cleanPhone = phone ? (phone.startsWith('57') ? phone : `57${phone}`) : '';
    const url = cleanPhone ? `https://wa.me/${cleanPhone}?text=${texto}` : `https://wa.me/?text=${texto}`;
    window.open(url, '_blank');
  };

  // =========================================================================
  // COTIZADOR 2027: GUARDAR, NUEVA COTIZACIÓN Y FICHA COMERCIAL
  // =========================================================================
  const handleSaveV5 = async () => {
    const r = resultadoV5;
    if (!r) {
      setSaveStatus({ type: 'danger', message: 'El portafolio no ha cargado todavía.' });
      return null;
    }
    const { entrada, oferta } = cotizacion;
    const conDescuento = oferta.formaPago === 'Contado' && Number(oferta.descuento) > 0;
    if (conDescuento && !String(oferta.autorizacion || '').trim()) {
      setSaveStatus({ type: 'danger', message: 'Hay descuento sin autorización escrita registrada: escriba el número o la fecha de la autorización.' });
      return null;
    }
    setSaveStatus({ type: 'muted', message: 'Guardando proyecto…' });
    const kit = kitCotizado;
    const { equipos, ...entradaSinEquipos } = entrada;
    const kitCubre = kit ? r.kits.findIndex(k => k.codigo === kit.codigo) + 1 >= r.indices.tecnico : false;
    const payload = {
      cliente: projectMeta.cliente || null,
      telefono: projectMeta.telefono || null,
      cedula: projectMeta.cedula || null,
      niu: projectMeta.niu || null,
      ubicacion: projectMeta.ubicacion || null,
      motor: 'v5',
      parametros: { motor: 'v5', entrada: entradaSinEquipos, oferta, ...(disenoGuardado ? { ingenieria: disenoGuardado } : {}) },
      equipos,
      resultados: {
        motor: 'v5',
        // Claves que usan la solicitud de viabilidad, el correo y Telegram
        consumo_diario_wh: Math.round(r.consumoDisenoDia * 1000),
        potencia_fv_wp: Math.round(r.kwpNecesario * 1000),
        num_paneles: kit ? kit.paneles : r.panelesNecesarios,
        num_baterias: kit ? kit.baterias : null,
        inversor_w: kit ? Math.round(Number(kit.inversor_kw) * 1000) : Math.round(r.inversorMinKw * 1000),
        // Detalle del motor v5
        tipo_sistema: r.tipo,
        consumo_diseno_kwh_mes: r.consumoDisenoMes,
        generacion_requerida_kwh_mes: r.generacionRequerida,
        energia_bateria_kwh: r.energiaBateria,
        bateria_nominal_kwh: r.bateriaNominal,
        potencia_simultanea_w: r.potenciaSimultanea,
        carga_continua_w: r.cargaContinua,
        inversor_min_kw: r.inversorMinKw,
        kit_recomendado_codigo: r.kit?.codigo || null,
        a_la_medida: r.aLaMedida,
        define_tamano: r.defineTamano,
        cobertura: r.cobertura,
        notas: r.notas.map(n => n.texto)
      },
      kit_recomendado: kit ? kit.nombre_completo : r.aLaMedida ? 'Proyecto a la medida con Ingeniería' : null,
      kit_cumple: Boolean(kit && kitCubre && !r.aLaMedida),
      kit_codigo: kit?.codigo || null,
      forma_pago: oferta.formaPago,
      descuento_pct: conDescuento ? Number(oferta.descuento) : 0,
      descuento_autorizacion: conDescuento ? oferta.autorizacion.trim() : null,
      // La base de datos recalcula estos valores con el portafolio (trigger calcular_precio_oferta)
      precio_equipos: precioV5?.lista ?? null,
      precio_con_descuento: precioV5?.precioVenta ?? null,
      precio_final: precioV5?.precioVenta ?? null
    };

    try {
      let fila;
      if (proyectoId) {
        const { data, error } = await supabase.from('proyectos').update(payload).eq('id', proyectoId).select('id, precio_final, parametros').single();
        if (error) throw error;
        fila = data;
      } else {
        const { data, error } = await supabase
          .from('proyectos')
          .insert({ ...payload, estado: 'cotizado', fecha_proximo_contacto: sumarDiasBogota(3), notas_seguimiento: '' })
          .select('id, precio_final, parametros')
          .single();
        if (error) throw error;
        fila = data;
        setProyectoId(fila.id);
      }
      // si la cotización cambió de kit, la base de datos pudo pasar el diseño a "revisar"
      const ingGuardada = fila?.parametros?.ingenieria || null;
      setDisenoGuardado(ingGuardada);
      if (ingGuardada) setDiseno(d => (d && Number(d.version) === Number(ingGuardada.version) ? { ...d, estado: ingGuardada.estado, historial: ingGuardada.historial } : d || ingGuardada));
      // El precio guardado lo calcula la base de datos: si no coincide con la pantalla, se avisa
      const difiere = kit && precioV5?.precioVenta != null && Number(fila.precio_final) !== Number(precioV5.precioVenta);
      setSaveStatus(
        difiere
          ? { type: 'danger', message: `Guardado, pero el precio registrado es $${Number(fila.precio_final).toLocaleString('es-CO')} (el portafolio cambió o este proyecto conserva el precio con que se cotizó). Revise antes de enviar.` }
          : { type: 'success', message: proyectoId ? '✓ Cambios guardados.' : '✓ Proyecto guardado con seguimiento activo.' }
      );
      fetchProyectos();
      return fila.id;
    } catch (err) {
      setSaveStatus({ type: 'danger', message: 'No se pudo guardar: ' + err.message });
      return null;
    }
  };

  const handleResetV5 = () => {
    if (!confirm('¿Empezar una cotización nueva? Lo que no esté guardado se pierde.')) return;
    setCotizacion({ entrada: entradaInicial(), oferta: ofertaInicial() });
    setProjectMeta({ cliente: '', telefono: '', cedula: '', niu: '', ubicacion: '' });
    setProyectoId(null);
    setDiseno(null);
    setDisenoGuardado(null);
    setViabilidadEn(null);
    setSaveStatus(null);
  };

  // Guarda el diseño de Ingeniería sin tocar el resto de los datos del proyecto
  const handleGuardarDiseno = async nuevo => {
    if (!proyectoId) throw new Error('Abra o guarde primero la cotización del proyecto.');
    const { data: fila, error: e1 } = await supabase.from('proyectos').select('parametros').eq('id', proyectoId).single();
    if (e1) throw e1;
    const version = (Number(fila?.parametros?.ingenieria?.version) || 0) + 1;
    const parametros = { ...(fila?.parametros || {}), ingenieria: { ...nuevo, version } };
    const { data: guardada, error } = await supabase.from('proyectos').update({ parametros }).eq('id', proyectoId).select('parametros').single();
    if (error) throw error;
    // quién aprobó, cuándo y el historial los pone la base de datos
    const sellado = guardada?.parametros?.ingenieria;
    if (!sellado || Number(sellado.version) !== version) throw new Error('La base de datos no aceptó el diseño (¿su usuario es de Preventa?).');
    setDiseno(sellado);
    setDisenoGuardado(sellado);
    setProyectos(prev => prev.map(p => (p.id === proyectoId ? { ...p, parametros: guardada.parametros } : p)));
    return sellado;
  };

  const handleCardV5 = () => {
    const aprobado = Boolean(proyectoId && disenoGuardado?.estado === 'aprobado');
    const kit = kitCotizado;
    if (!kit || !precioV5?.precioVenta) return;
    const financiado = cotizacion.oferta.formaPago === 'Financiado';
    descargarFicha({
      cliente: projectMeta.cliente,
      ubicacion: projectMeta.ubicacion,
      kitCodigo: kit.codigo,
      kitNombre: kit.nombre,
      inversorKw: Number(kit.inversor_kw),
      inversorMarca: String(kit.inversor || '').replace(/\s*\d+(?:[.,]\d+)?\s*kW.*$/i, '').trim(),
      paneles: kit.paneles,
      panelW: Number(kit.panel_w),
      baterias: Number(kit.baterias) || 0,
      kwhBateria: Number(kit.kwh_bateria),
      precio: precioV5.precioVenta,
      etiquetaPrecio: financiado ? 'Inversión financiada' : precioV5.valorDescuento > 0 ? 'Inversión con descuento' : 'Inversión de contado',
      validada: aprobado
    }).catch(e => alert(`No se pudo generar la ficha: ${e.message}`));

    const lines = [
      '*PROPUESTA COMERCIAL — SINERGY SOLUCIONES INTEGRALES*',
      '',
      `👤 *Cliente:* ${projectMeta.cliente || 'Estimado cliente'}`,
      `📍 *Ubicación:* ${projectMeta.ubicacion || 'Colombia'}`,
      `☀️ *Sistema:* ${kit.nombre_completo}`,
      ...(aprobado && Array.isArray(disenoGuardado.equipos)
        ? disenoGuardado.equipos.filter(e => !e.startsWith('Conexión')).map(e => `🔧 ${e}`)
        : [
            `⚡ *Paneles:* ${kit.paneles} de ${kit.panel_w} W (${kit.kwp.toLocaleString('es-CO', { maximumFractionDigits: 2 })} kWp)`,
            `🔋 *Baterías:* ${kit.baterias} × ${Number(kit.kwh_bateria).toLocaleString('es-CO')} kWh`,
            `🔌 *Inversor:* ${kit.inversor}`
          ]),
      `📈 *Generación estimada:* ${Math.round(kit.generacion_mes).toLocaleString('es-CO')} kWh/mes (referencia, no garantía)`,
      '',
      `💰 *${financiado ? 'Precio financiado' : 'Precio de contado'} (llave en mano):* $${Number(precioV5.precioVenta).toLocaleString('es-CO')} COP`,
      '',
      aprobado
        ? `_✓ Diseño validado por Ingeniería Sinergy (${disenoGuardado.aprobacion?.por || 'Ingeniería'})._`
        : '_Propuesta preliminar sujeta a visita técnica y validación de Ingeniería. Sinergy Soluciones Integrales._'
    ];
    const texto = encodeURIComponent(lines.join('\n'));
    const phone = projectMeta.telefono ? projectMeta.telefono.replace(/\D/g, '') : '';
    const cleanPhone = phone ? (phone.startsWith('57') ? phone : `57${phone}`) : '';
    window.open(cleanPhone ? `https://wa.me/${cleanPhone}?text=${texto}` : `https://wa.me/?text=${texto}`, '_blank');
  };

  const enIngenieria = activeTab === 'ingenieria';
  const datosViabilidad = enIngenieria
    ? {
        kitNombre: calculationData.kitResult?.kit ? calculationData.kitResult.kit.nombre : 'A la medida',
        lineas: [
          `${calculationData.calculo?.numPaneles} paneles · ${calculationData.calculo?.numBatteries} baterías · inversor ${fmt(calculationData.calculo?.inverterW)} W`
        ],
        proyectoId: proyectoIdLegacy
      }
    : {
        kitNombre: kitCotizado ? kitCotizado.nombre_completo : resultadoV5?.aLaMedida ? 'Proyecto a la medida con Ingeniería' : 'Sin kit',
        lineas: kitCotizado
          ? [
              `${kitCotizado.paneles} paneles de ${kitCotizado.panel_w} W · ${kitCotizado.inversor} · ${kitCotizado.baterias} × ${kitCotizado.kwh_bateria} kWh`,
              `Consumo de diseño ${Math.round(resultadoV5?.consumoDisenoMes || 0)} kWh/mes · ${(resultadoV5?.equipos?.hayMotor ? 'con motores' : 'sin motores')}`
            ]
          : [],
        proyectoId
      };

  const handleOpenViability = () => {
    if (!projectMeta.cliente?.trim()) {
      alert('Escribe al menos el nombre del cliente antes de solicitar la viabilidad.');
      return;
    }
    setViabilityOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#EEF2F8] text-brand-text flex flex-col font-sans">
      {/* Encabezado con datos del cliente */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        projectMeta={projectMeta}
        setProjectMeta={setProjectMeta}
        perfil={perfil}
        onLogout={salir}
        proyectoId={enIngenieria ? proyectoIdLegacy : proyectoId}
      />

      <ViabilityModal
        isOpen={viabilityOpen}
        onClose={() => setViabilityOpen(false)}
        onEnsureSaved={enIngenieria ? handleSaveCloud : handleSaveV5}
        onSent={() => {
          if (!enIngenieria) setViabilidadEn(new Date().toISOString());
          fetchProyectos();
        }}
        projectData={{ cliente: projectMeta.cliente, ubicacion: projectMeta.ubicacion, ...datosViabilidad }}
      />

      {/* ======================================================== */}
      {/* BARRA DE PESTAÑAS (TABS VISIBLES Y SIEMPRE DISPONIBLES)  */}
      {/* ======================================================== */}
      <div className="bg-white border-b border-border sticky top-0 z-20">
        <nav className="max-w-[1280px] mx-auto px-4 sm:px-7 flex gap-1 overflow-x-auto" aria-label="Secciones">
          {[
            { id: 'cotizador', texto: 'Cotizador' },
            { id: 'portafolio', texto: 'Portafolio 2027' },
            { id: 'proyectos', texto: 'Proyectos', contador: proyectos.length },
            { id: 'hojas-vida', texto: 'Hojas de vida' },
            ...(esPreventa
              ? [
                  { id: 'ingenieria-medida', texto: 'Ingeniería a la medida' },
                  { id: 'ingenieria', texto: 'Método anterior' },
                  { id: 'parametros', texto: 'Costos e instalación' }
                ]
              : []),
            ...(perfil?.rol === 'admin' ? [{ id: 'administracion', texto: 'Administración' }] : [])
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setActiveTab(t.id); if (t.id === 'hojas-vida') setHojaAbierta(null); }}
              aria-current={activeTab === t.id ? 'page' : undefined}
              className={`relative px-3 py-3 text-[13px] sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap border-b-[3px] -mb-px ${
                activeTab === t.id ? 'border-brand-blue text-brand-blue' : 'border-transparent text-brand-muted hover:text-[#1E2A40]'
              }`}
            >
              {t.texto}
              {t.contador ? (
                <span className={`text-[11px] px-1.5 py-px rounded-full ${activeTab === t.id ? 'bg-brand-blue text-white' : 'bg-[#EEF2F8] text-brand-muted'}`}>{t.contador}</span>
              ) : null}
            </button>
          ))}
        </nav>
      </div>

      {/* Contenido según la pestaña activa */}
      <div className="flex-1">
        {activeTab === 'cotizador' && (
          <CotizadorV5
            entrada={cotizacion.entrada}
            setEntrada={setEntrada}
            oferta={cotizacion.oferta}
            setOferta={setOferta}
            resultado={resultadoV5}
            kitCotizado={kitCotizado}
            precio={precioV5}
            portafolio={portafolio}
            onSave={handleSaveV5}
            onViability={handleOpenViability}
            onCard={handleCardV5}
            onReset={handleResetV5}
            saveStatus={saveStatus}
            ingenieria={proyectoId ? disenoGuardado : null}
            viabilidadEn={proyectoId ? viabilidadEn : null}
            projectMeta={projectMeta}
            setProjectMeta={setProjectMeta}
            perfil={perfil}
          />
        )}

        {activeTab === 'portafolio' && <PortafolioView portafolio={portafolio} perfil={perfil} />}

        {activeTab === 'hojas-vida' && (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-7 py-6">
            {hojaAbierta ? (
              <HojaVidaDetalle key={hojaAbierta} id={hojaAbierta} perfil={perfil} onVolver={() => setHojaAbierta(null)} />
            ) : (
              <HojasVidaLista perfil={perfil} onAbrir={setHojaAbierta} />
            )}
          </div>
        )}

        {perfil?.rol === 'admin' && activeTab === 'administracion' && <AdministracionView portafolio={portafolio} perfil={perfil} catalogo={catalogo} />}

        {esPreventa && activeTab === 'ingenieria-medida' && (
          <IngenieriaMedida
            catalogo={catalogo}
            kit={kitCotizado}
            resultado={resultadoV5}
            entrada={cotizacion.entrada}
            proyectoId={proyectoId}
            cliente={projectMeta.cliente}
            diseno={diseno}
            setDiseno={setDiseno}
            onGuardar={handleGuardarDiseno}
            onIrACotizador={() => setActiveTab('cotizador')}
            proyectos={proyectos}
            onAbrirProyecto={p => {
              cargarProyectoV5(p);
              setActiveTab('ingenieria-medida');
            }}
          />
        )}

        {esPreventa && activeTab === 'ingenieria' && (
          <DimensionadorTab
            siteParams={siteParams}
            setSiteParams={setSiteParams}
            appliances={appliances}
            setAppliances={setAppliances}
            calculo={calculationData.calculo}
            kitResult={calculationData.kitResult}
            optimizedResult={calculationData.optimizedResult}
            installResult={calculationData.installResult}
            projectTotals={calculationData.projectTotals}
            onSaveCloud={handleSaveCloud}
            onExportJson={handleExportJson}
            onReset={handleReset}
            saveStatus={saveStatus}
            advisories={advisories}
            onToggleAdvisory={handleToggleAdvisory}
            onOpenCommercialCard={handleOpenCommercialCard}
            onOpenViability={handleOpenViability}
          />
        )}

        {esPreventa && activeTab === 'parametros' && (
          <ParametrosTab
            businessParams={businessParams}
            setBusinessParams={setBusinessParams}
            projectInstallParams={projectInstallParams}
            setProjectInstallParams={setProjectInstallParams}
            installResult={calculationData.installResult}
            projectTotals={calculationData.projectTotals}
          />
        )}

        {activeTab === 'proyectos' && (
          <ProyectosTab
            proyectos={proyectos}
            loadingProyectos={loadingProyectos}
            onRefresh={fetchProyectos}
            onLoadProject={handleLoadProject}
            onDeleteProject={handleDeleteProject}
            puedeBorrar={puedeBorrar}
            perfil={perfil}
          />
        )}
      </div>
    </div>
  );
}
