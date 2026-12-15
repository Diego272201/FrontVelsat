'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowBigDownDash,
  ArrowBigUpDash,
  ArrowDown,
  ArrowUp,
  Bell,
  BookOpen,
  Calendar,
  CarFront,
  ChevronDown,
  CircleAlert,
  Columns3,
  Download,
  Gauge,
  Hourglass,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Settings2,
  Siren,
  SlidersHorizontal,
  Spline,
  Timer,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useUsername } from '@/hooks/useUsername';
import { FONT } from '../EChartTel';
import { nf } from '../ui';
import {
  CAMPOS_CONFIG,
  CONFIG_POR_DEFECTO,
  ConfigPuntaje,
  EficienciaApiError,
  FiltroPeriodo,
  MetricasEficiencia,
  NOTAS_VACIAS,
  NotasEficiencia,
  PERIODOS_API,
  PeriodoApi,
  PeriodoResuelto,
  aInputFecha,
  calcularPuntos,
  descargarExcel,
  duracionCorta,
  etiquetaPeriodo,
  guardarConfiguracion,
  hhmm,
  obtenerConductores,
  obtenerConfiguracion,
  obtenerVehiculos,
  validarRango,
} from '../eficienciaApi';

/* ------------------------------------------------------------------ */
/* Modelo de la tabla                                                  */
/* ------------------------------------------------------------------ */

type Vista = 'simple' | 'detalle';
type Clasificar = 'vehiculos' | 'conductores';
type Nivel = 'bueno' | 'alerta' | 'malo';

/** Fila normalizada: un vehículo o un conductor */
interface Fila extends MetricasEficiencia {
  clave: string;
  titulo: string;
  /** Llave iButton leída pero no dada de alta en Conductores */
  noRegistrado?: boolean;
  ibutton?: string;
  /** Vista vehículos: conductores que lo manejaron. Vista conductores: placas que manejó */
  otros: string[];
}

const NINGUNO = 'Ningún conductor';

const fmtIbutton = (c?: string | null) => (c ? c.replace(/(.{4})(?=.)/g, '$1 ') : '');

function nombreConductor(c: { nombre?: string | null; codigoIbutton?: string | null; registrado?: boolean }) {
  if (c.nombre) return c.nombre;
  if (c.codigoIbutton) return `${fmtIbutton(c.codigoIbutton)} (no registrado)`;
  return NINGUNO;
}

/** Indicadores de la vista detallada */
type IndId = 'acelBaja' | 'acelAlta' | 'frenoBajo' | 'frenoAlto' | 'giros' | 'excesos' | 'ralentiExc' | 'rpm' | 'alarmas' | 'ralenti';

interface Indicador {
  id: IndId;
  nombre: string;
  corto: string;
  icono: LucideIcon;
  valor: (f: MetricasEficiencia) => number;
  /** El valor es un tiempo en segundos (si no, es una cantidad) */
  tiempo?: boolean;
  /** Nota de 1 a 10 que manda el backend: define el color de la barra */
  nota?: (n: NotasEficiencia) => number | null;
  /** Puntos que descuenta cada evento del puntaje (solo los que entran en la fórmula) */
  pts?: (c: ConfigPuntaje) => number;
  /** Solo se muestra el dato, sin nota ni barra (ralentí total: la ignición aún no está conectada) */
  informativo?: boolean;
  /** Columna nueva: se puede activar en "Columnas" */
  ocultaPorDefecto?: boolean;
}

const INDICADORES: Indicador[] = [
  { id: 'acelBaja', nombre: 'Aceleración brusca a baja velocidad', corto: 'Acel. baja', icono: ArrowBigUpDash, valor: (f) => f.aceleracionesBaja, nota: (n) => n.aceleracionesBaja, pts: (c) => c.ptsAceleracion },
  { id: 'acelAlta', nombre: 'Aceleración brusca a alta velocidad', corto: 'Acel. alta', icono: ArrowBigUpDash, valor: (f) => f.aceleracionesAlta, nota: (n) => n.aceleracionesAlta, pts: (c) => c.ptsAceleracion },
  { id: 'frenoBajo', nombre: 'Frenada brusca a baja velocidad', corto: 'Frenada baja', icono: ArrowBigDownDash, valor: (f) => f.frenadasBaja, nota: (n) => n.frenadasBaja, pts: (c) => c.ptsFrenada },
  { id: 'frenoAlto', nombre: 'Frenada brusca a alta velocidad', corto: 'Frenada alta', icono: ArrowBigDownDash, valor: (f) => f.frenadasAlta, nota: (n) => n.frenadasAlta, pts: (c) => c.ptsFrenada },
  { id: 'giros', nombre: 'Giros bruscos', corto: 'Giros', icono: Spline, valor: (f) => f.giros, nota: (n) => n.giros, pts: (c) => c.ptsGiro },
  { id: 'excesos', nombre: 'Excesos de velocidad', corto: 'Exceso vel.', icono: Siren, valor: (f) => f.excesos, nota: (n) => n.excesos, pts: (c) => c.ptsExceso },
  { id: 'ralentiExc', nombre: 'Tiempo excesivo en ralentí', corto: 'Ralentí exc.', icono: Hourglass, valor: (f) => f.ralentiExcesivoSeg, tiempo: true, nota: (n) => n.ralentiExcesivo, ocultaPorDefecto: true },
  { id: 'rpm', nombre: 'Tiempo con exceso de RPM', corto: 'RPM exceso', icono: Gauge, valor: (f) => f.rpmExcesoSeg, tiempo: true, nota: (n) => n.rpmExceso },
  { id: 'alarmas', nombre: 'Alarmas', corto: 'Alarmas', icono: Bell, valor: (f) => f.alarmas, nota: (n) => n.alarmas, ocultaPorDefecto: true },
  { id: 'ralenti', nombre: 'Ralentí', corto: 'Ralentí', icono: Timer, valor: (f) => f.ralentiSeg, tiempo: true, informativo: true },
];

const AVISO_RALENTI =
  'Tiempo detenido con la ignición encendida y el motor girando. La ignición aún no está conectada en los equipos, así que puede haber diferencias.';

const DESCRIPCION: Partial<Record<IndId, string>> = {
  ralentiExc: 'Solo cuentan las paradas de más de 5 minutos seguidos con el motor encendido; cada una se suma completa.',
  alarmas: 'Excesos de velocidad más las alarmas del equipo que no son de conducción (corte de energía, SOS, etc.).',
};

const CONSEJOS: Record<IndId, string> = {
  acelBaja: 'Al salir de paraderos y semáforos, pisar el acelerador de forma progresiva.',
  acelAlta: 'Planificar los adelantamientos con anticipación en lugar de acelerar a fondo.',
  frenoBajo: 'Mantener más distancia con el vehículo de adelante para frenar con suavidad.',
  frenoAlto: 'Anticipar el tráfico y soltar el acelerador antes: las frenadas fuertes a alta velocidad son las más riesgosas.',
  giros: 'Reducir la velocidad antes de la curva, no durante.',
  excesos: 'Respetar el límite de velocidad de la unidad.',
  ralentiExc: 'Apagar el motor en las paradas de más de 5 minutos.',
  rpm: 'Hacer los cambios dentro de la zona verde del tacómetro.',
  alarmas: 'Revisar los excesos de velocidad y las alarmas del equipo (corte de energía, SOS).',
  ralenti: 'Apagar el motor en las detenciones largas.',
};

/** Puntos que descuenta un indicador del puntaje en esa fila (eventos × puntos × 100 ÷ km) */
function descuento(ind: Indicador, f: MetricasEficiencia, c: ConfigPuntaje) {
  if (!ind.pts || f.km <= 0) return 0;
  return (ind.valor(f) * ind.pts(c) * 100) / f.km;
}

/** Color por nota (igual que el Excel): 8–10 verde, 5–7 naranja, 1–4 rojo */
const nivelNota = (n: number): Nivel => (n >= 8 ? 'bueno' : n >= 5 ? 'alerta' : 'malo');

/** Nota del backend para esa columna; null = sin nota (pocos km o sin conducción) → barra gris */
function notaIndicador(ind: Indicador, f: MetricasEficiencia): { nota: number; nivel: Nivel } | null {
  const n = ind.nota?.(f.notas ?? NOTAS_VACIAS);
  return n === null || n === undefined ? null : { nota: n, nivel: nivelNota(n) };
}

const nivelPuntos = (p: number): Nivel => (p >= 8.5 ? 'bueno' : p >= 7 ? 'alerta' : 'malo');
const PUNTAJE_ATENCION = 7;

const COLOR: Record<Nivel, string> = { bueno: '#22c55e', alerta: '#f97316', malo: '#ef4444' };
const COLOR_SIN_NOTA = '#cbd5e1';
const TEXTO_NIVEL: Record<Nivel, string> = { bueno: 'text-emerald-700', alerta: 'text-orange-600', malo: 'text-red-600' };
const ETIQUETA_PUNTOS: Record<Nivel, string> = { bueno: 'Buena conducción', alerta: 'Puede mejorar', malo: 'Requiere atención' };
const ETIQUETA_NOTA: Record<Nivel, string> = { bueno: 'Bien', alerta: 'Regular', malo: 'Mal' };

const valorIndicador = (ind: Indicador, f: MetricasEficiencia) => (ind.tiempo ? duracionCorta(ind.valor(f)) : nf(ind.valor(f)));

/** Suma de varias filas (fila de total y comparación con la flota). Las notas no se suman: quedan vacías */
function sumar(filas: MetricasEficiencia[], c: ConfigPuntaje): MetricasEficiencia {
  const t: MetricasEficiencia = {
    sinConductor: false,
    puntos: null,
    km: 0,
    tiempoConduccionSeg: 0,
    consumoMedioKmGal: null,
    frenadas: 0,
    frenadasBaja: 0,
    frenadasAlta: 0,
    aceleraciones: 0,
    aceleracionesBaja: 0,
    aceleracionesAlta: 0,
    giros: 0,
    excesos: 0,
    rpmExcesoSeg: 0,
    ralentiSeg: 0,
    ralentiExcesivoSeg: 0,
    alarmas: 0,
    notas: NOTAS_VACIAS,
    consumoTotalGal: null,
    velocidadPromedioKmh: null,
    bajoRpmMaxPct: null,
    ralentiPct: null,
  };
  let kmConsumo = 0;
  let galones = 0;
  let galonesTotal = 0;
  let hayConsumoTotal = false;
  for (const f of filas) {
    t.km += f.km;
    t.tiempoConduccionSeg += f.tiempoConduccionSeg;
    t.frenadas += f.frenadas;
    t.frenadasBaja += f.frenadasBaja;
    t.frenadasAlta += f.frenadasAlta;
    t.aceleraciones += f.aceleraciones;
    t.aceleracionesBaja += f.aceleracionesBaja;
    t.aceleracionesAlta += f.aceleracionesAlta;
    t.giros += f.giros;
    t.excesos += f.excesos;
    t.rpmExcesoSeg += f.rpmExcesoSeg;
    t.ralentiSeg += f.ralentiSeg;
    t.ralentiExcesivoSeg += f.ralentiExcesivoSeg ?? 0;
    t.alarmas += f.alarmas ?? 0;
    if (f.consumoMedioKmGal && f.km > 0) {
      kmConsumo += f.km;
      galones += f.km / f.consumoMedioKmGal;
    }
    if (f.consumoTotalGal !== null && f.consumoTotalGal !== undefined) {
      galonesTotal += f.consumoTotalGal;
      hayConsumoTotal = true;
    }
  }
  t.consumoMedioKmGal = galones > 0 ? kmConsumo / galones : null;
  t.consumoTotalGal = hayConsumoTotal ? galonesTotal : null;
  // Mismas definiciones del backend, sobre el total del tiempo de conducción
  if (t.tiempoConduccionSeg > 0) {
    t.velocidadPromedioKmh = t.km / (t.tiempoConduccionSeg / 3600);
    t.ralentiPct = (t.ralentiSeg / t.tiempoConduccionSeg) * 100;
    t.bajoRpmMaxPct = Math.max(0, 100 - (t.rpmExcesoSeg / t.tiempoConduccionSeg) * 100);
  }
  t.puntos = calcularPuntos(t, c);
  return t;
}

/* ------------------------------------------------------------------ */
/* Columnas                                                            */
/* ------------------------------------------------------------------ */

/** Columnas de la vista simplificada que también van en la detallada */
type ExtraId = 'consumoTotal' | 'velPromedio' | 'bajoRpm' | 'ralentiPct';
type ColId = 'estado' | 'nombre' | 'otros' | 'puntos' | IndId | 'km' | 'tiempo' | 'consumo' | ExtraId;

interface Columna {
  id: ColId;
  titulo: string;
  corto?: string;
  icono?: LucideIcon;
  vistas: Vista[];
  fija?: boolean;
  /** Columna nueva: arranca oculta y se activa en "Columnas" */
  ocultaPorDefecto?: boolean;
  alinear?: 'left' | 'right' | 'center';
  ancho: string;
  orden?: (f: Fila) => number | string | null;
}

function columnas(clasificar: Clasificar): Columna[] {
  const porVehiculo = clasificar === 'vehiculos';
  const ambas: Vista[] = ['simple', 'detalle'];
  return [
    { id: 'estado', titulo: 'Estado', corto: '', vistas: ambas, fija: true, alinear: 'center', ancho: 'w-[34px] min-w-[34px] sticky left-0', orden: (f) => (f.puntos === null ? null : f.puntos) },
    { id: 'nombre', titulo: porVehiculo ? 'Vehículo' : 'Conductor', vistas: ambas, fija: true, ancho: 'sticky left-[34px] shadow-[1px_0_0_#e2e8f0]', orden: (f) => (f.sinConductor && !porVehiculo ? '￿' : f.titulo) },
    { id: 'otros', titulo: porVehiculo ? 'Conductores' : 'Vehículos', vistas: ambas, ancho: 'min-w-[140px]', orden: (f) => f.otros.join(', ') },
    { id: 'puntos', titulo: 'Puntos de conducción', corto: 'Puntos', vistas: ambas, ancho: 'min-w-[150px]', orden: (f) => f.puntos },
    ...INDICADORES.map<Columna>((i) => ({
      id: i.id,
      titulo: i.nombre,
      corto: i.corto,
      icono: i.icono,
      vistas: ['detalle'],
      ocultaPorDefecto: i.ocultaPorDefecto,
      ancho: 'min-w-[88px]',
      orden: (f) => i.valor(f),
    })),
    { id: 'km', titulo: 'Kilometraje', vistas: ambas, alinear: 'right', ancho: 'min-w-[100px]', orden: (f) => f.km },
    { id: 'tiempo', titulo: 'Tiempo de conducción', corto: 'Tiempo cond.', vistas: ambas, alinear: 'right', ancho: 'min-w-[96px]', orden: (f) => f.tiempoConduccionSeg },
    { id: 'consumo', titulo: 'Consumo medio', vistas: ambas, alinear: 'right', ancho: 'min-w-[104px]', orden: (f) => f.consumoMedioKmGal },
    { id: 'consumoTotal', titulo: 'Consumo total', vistas: ambas, ocultaPorDefecto: true, alinear: 'right', ancho: 'min-w-[96px]', orden: (f) => f.consumoTotalGal },
    { id: 'velPromedio', titulo: 'Promedio de la velocidad', corto: 'Vel. promedio', vistas: ambas, ocultaPorDefecto: true, alinear: 'right', ancho: 'min-w-[100px]', orden: (f) => f.velocidadPromedioKmh },
    { id: 'bajoRpm', titulo: 'Bajo RPM máximas', corto: 'Bajo RPM máx.', vistas: ambas, ocultaPorDefecto: true, alinear: 'right', ancho: 'min-w-[100px]', orden: (f) => f.bajoRpmMaxPct },
    { id: 'ralentiPct', titulo: 'Ralentí / Tiempo de conducción %', corto: 'Ralentí %', vistas: ambas, ocultaPorDefecto: true, alinear: 'right', ancho: 'min-w-[88px]', orden: (f) => f.ralentiPct },
  ];
}

/** Columnas ocultas elegidas por el usuario; sin nada guardado, las nuevas arrancan ocultas */
const CLAVE_COLUMNAS = 'telemetria_eficiencia_columnas_ocultas_v3';
const CLAVE_COLUMNAS_ANTERIOR = 'telemetria_eficiencia_columnas_ocultas_v2';
const OCULTAS_POR_DEFECTO: ColId[] = columnas('vehiculos')
  .filter((c) => c.ocultaPorDefecto)
  .map((c) => c.id);

const hoyIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ------------------------------------------------------------------ */
/* Componente principal                                                */
/* ------------------------------------------------------------------ */

export default function ConduccionEficiente() {
  const { username, isReady } = useUsername();
  const [vista, setVista] = useState<Vista>('simple');
  const [clasificar, setClasificar] = useState<Clasificar>('vehiculos');
  /** Lo elegido en el selector; el rango personalizado se consulta recién al pulsar "Aplicar" */
  const [periodo, setPeriodo] = useState<PeriodoApi>('ultimos_7_dias');
  const [desde, setDesde] = useState(() => `${hoyIso()}T00:00`);
  const [hasta, setHasta] = useState(() => `${hoyIso()}T23:59`);
  /** Filtro con el que se consulta */
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'ultimos_7_dias' });
  const [recarga, setRecarga] = useState(0);

  const [filas, setFilas] = useState<Fila[]>([]);
  const [periodoResuelto, setPeriodoResuelto] = useState<PeriodoResuelto | null>(null);
  const [consultadoEn, setConsultadoEn] = useState<Date | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<ConfigPuntaje>(CONFIG_POR_DEFECTO);

  const [query, setQuery] = useState('');
  const [estado, setEstado] = useState<'todos' | 'atencion'>('todos');
  const [ocultarSinActividad, setOcultarSinActividad] = useState(false);
  const [placa, setPlaca] = useState('');
  const [orden, setOrden] = useState<{ col: ColId; asc: boolean }>({ col: 'puntos', asc: true });
  const [ocultas, setOcultas] = useState<Set<ColId>>(() => new Set(OCULTAS_POR_DEFECTO));
  const [detalle, setDetalle] = useState<Fila | null>(null);
  const [leyenda, setLeyenda] = useState(false);
  const [configAbierta, setConfigAbierta] = useState(false);

  const codusuario = username || '';

  useEffect(() => {
    try {
      const guardado = localStorage.getItem(CLAVE_COLUMNAS);
      if (guardado !== null) {
        const v = JSON.parse(guardado);
        if (Array.isArray(v)) setOcultas(new Set(v));
        return;
      }
      // Lo que el usuario ya había ocultado antes + las columnas nuevas
      const anterior = JSON.parse(localStorage.getItem(CLAVE_COLUMNAS_ANTERIOR) || '[]');
      if (Array.isArray(anterior) && anterior.length) setOcultas(new Set([...OCULTAS_POR_DEFECTO, ...anterior]));
    } catch {}
  }, []);

  // Configuración del puntaje (para la fila de total, las barras y la leyenda)
  useEffect(() => {
    if (!codusuario) return;
    obtenerConfiguracion(codusuario)
      .then(setConfig)
      .catch(() => setConfig(CONFIG_POR_DEFECTO));
  }, [codusuario]);

  // Rango personalizado: se valida con las reglas del backend antes de consultar
  const errorRango = periodo === 'personalizado' ? validarRango(desde, hasta) : null;
  const rangoPendiente = periodo === 'personalizado' && (filtro.periodo !== 'personalizado' || filtro.desde !== desde || filtro.hasta !== hasta);

  const cambiarPeriodo = (p: PeriodoApi) => {
    setPeriodo(p);
    if (p !== 'personalizado') {
      setFiltro({ periodo: p });
    } else if (periodoResuelto) {
      // Parte del rango que se está viendo
      setDesde(aInputFecha(periodoResuelto.desde));
      setHasta(aInputFecha(periodoResuelto.hasta));
    }
  };

  const aplicarRango = () => {
    if (errorRango) return;
    if (rangoPendiente) setFiltro({ periodo: 'personalizado', desde, hasta });
    else setRecarga((n) => n + 1);
  };

  useEffect(() => {
    if (!isReady) return;
    if (!codusuario) {
      setCargando(false);
      setError('No se encontró la cuenta del usuario. Vuelve a iniciar sesión.');
      return;
    }
    const ctrl = new AbortController();
    setCargando(true);
    setError(null);
    const peticion =
      clasificar === 'vehiculos'
        ? obtenerVehiculos(codusuario, filtro, ctrl.signal).then((r) => ({
            periodo: r.periodo,
            filas: (r.vehiculos ?? []).map<Fila>((v) => ({
              ...v,
              clave: `v|${v.placa}`,
              titulo: v.placa.toUpperCase(),
              otros: [...(v.conductores ?? []).map(nombreConductor), ...(v.sinConductor ? [NINGUNO] : [])],
            })),
          }))
        : obtenerConductores(codusuario, filtro, ctrl.signal).then((r) => ({
            periodo: r.periodo,
            filas: (r.conductores ?? []).map<Fila>((c, i) => ({
              ...c,
              clave: `c|${c.sinConductor ? 'ninguno' : c.codigoIbutton || c.id || i}`,
              titulo: c.sinConductor ? NINGUNO : nombreConductor(c),
              noRegistrado: !c.sinConductor && !c.registrado && !!c.codigoIbutton,
              ibutton: c.codigoIbutton || undefined,
              otros: (c.placas ?? []).map((p) => p.toUpperCase()),
            })),
          }));
    peticion
      .then((r) => {
        setFilas(r.filas);
        setPeriodoResuelto(r.periodo);
        setConsultadoEn(new Date());
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setFilas([]);
        setError(e instanceof EficienciaApiError ? e.message : 'No se pudieron cargar los datos.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCargando(false);
      });
    return () => ctrl.abort();
  }, [isReady, codusuario, clasificar, filtro, recarga]);

  const alternarColumna = (id: ColId) =>
    setOcultas((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      try {
        localStorage.setItem(CLAVE_COLUMNAS, JSON.stringify([...s]));
      } catch {}
      return s;
    });

  const cols = useMemo(() => columnas(clasificar).filter((c) => c.vistas.includes(vista)), [clasificar, vista]);
  const visibles = cols.filter((c) => c.fija || !ocultas.has(c.id));

  const placas = useMemo(
    () => [...new Set(filas.flatMap((f) => (clasificar === 'vehiculos' ? [f.titulo] : f.otros)))].sort(),
    [filas, clasificar],
  );

  const lista = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qHex = query.replace(/\s/g, '').toUpperCase();
    const l = filas.filter((f) => {
      if (estado === 'atencion' && !(f.puntos !== null && f.puntos < PUNTAJE_ATENCION)) return false;
      if (ocultarSinActividad && f.km <= 0) return false;
      if (placa && !(clasificar === 'vehiculos' ? f.titulo === placa : f.otros.includes(placa))) return false;
      if (!q) return true;
      return (
        f.titulo.toLowerCase().includes(q) ||
        f.otros.some((o) => o.toLowerCase().includes(q)) ||
        (!!qHex && !!f.ibutton && f.ibutton.toUpperCase().includes(qHex))
      );
    });
    const col = columnas(clasificar).find((c) => c.id === orden.col);
    if (col?.orden) {
      const fn = col.orden;
      l.sort((a, b) => {
        const va = fn(a);
        const vb = fn(b);
        // Los vacíos (puntos "--", consumo sin datos) siempre al final
        if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
        const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es');
        return orden.asc ? r : -r;
      });
    }
    return l;
  }, [filas, query, estado, ocultarSinActividad, placa, clasificar, orden]);

  const total = useMemo(() => sumar(lista, config), [lista, config]);
  const flota = useMemo(() => sumar(filas, config), [filas, config]);
  const filtrosActivos = (estado !== 'todos' ? 1 : 0) + (ocultarSinActividad ? 1 : 0) + (placa ? 1 : 0);

  const ordenarPor = (id: ColId) =>
    setOrden((o) => (o.col === id ? { col: id, asc: !o.asc } : { col: id, asc: id === 'nombre' || id === 'otros' || id === 'puntos' }));

  // Excel del backend con la misma selección de la pantalla (periodo aplicado, clasificación, vista y vehículo)
  const [descargando, setDescargando] = useState(false);
  const exportar = async () => {
    if (!codusuario || descargando) return;
    setDescargando(true);
    try {
      const { archivo, nombre } = await descargarExcel(codusuario, {
        clasificarPor: clasificar,
        vista: vista === 'simple' ? 'simplificada' : 'detallada',
        filtro,
        placas: placa || undefined,
      });
      // Mismo nombre que manda el servidor: conduccion_eficiente_vehiculos_20261205_20261211.xlsx
      const fecha = (iso?: string) => (iso ?? '').slice(0, 10).replace(/-/g, '');
      const url = URL.createObjectURL(archivo);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre || `conduccion_eficiente_${clasificar}_${fecha(periodoResuelto?.desde)}_${fecha(periodoResuelto?.hasta)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast.error(e instanceof EficienciaApiError ? e.message : 'No se pudo descargar el Excel.');
    } finally {
      setDescargando(false);
    }
  };

  const recargar = useCallback(() => setRecarga((n) => n + 1), []);

  return (
    <div className="flex flex-col gap-3">
      <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
        {/* Vista */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 pt-2">
          <div className="flex gap-1">
            {(
              [
                ['simple', 'Vista simplificada'],
                ['detalle', 'Vista detallada'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setVista(id)}
                className={`-mb-px border-b-2 px-3 pb-2 text-[12.5px] font-semibold transition-colors ${
                  vista === id ? 'border-[#113EB9] text-[#113EB9]' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mb-1.5 flex items-center gap-1">
            <button
              onClick={() => setConfigAbierta(true)}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <Settings2 size={14} /> Configurar puntaje
            </button>
            <button
              onClick={() => setLeyenda(true)}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <BookOpen size={14} /> Leyenda
            </button>
          </div>
        </div>

        {/* Barra de herramientas */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5">
          <div className="flex h-8 min-w-[200px] flex-1 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 focus-within:border-[#113EB9] focus-within:bg-white sm:max-w-[260px]">
            <Search size={14} className="text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={clasificar === 'vehiculos' ? 'Placa o conductor' : 'Conductor, iButton o placa'}
              className="h-full w-full bg-transparent text-[12.5px] outline-none placeholder:text-slate-400"
            />
            {query && (
              <button onClick={() => setQuery('')} className="text-slate-400 hover:text-slate-700" title="Limpiar">
                <X size={13} />
              </button>
            )}
          </div>

          {/* Periodo */}
          <label className="relative flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] font-semibold text-slate-700">
            <Calendar size={14} className="text-slate-400" />
            <select value={periodo} onChange={(e) => cambiarPeriodo(e.target.value as PeriodoApi)} className="cursor-pointer appearance-none bg-transparent pr-5 outline-none">
              {PERIODOS_API.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <ChevronDown size={13} className="pointer-events-none absolute right-2 text-slate-400" />
          </label>
          {periodo === 'personalizado' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                aplicarRango();
              }}
              className="flex items-center gap-1.5 text-[12px] text-slate-500"
            >
              <input
                type="datetime-local"
                value={desde}
                max={`${hoyIso()}T23:59`}
                onChange={(e) => setDesde(e.target.value)}
                title="Desde (hora de Perú)"
                className="h-8 rounded-md border border-slate-200 px-2 text-[12.5px] text-slate-700 outline-none focus:border-[#113EB9]"
              />
              a
              <input
                type="datetime-local"
                value={hasta}
                max={`${hoyIso()}T23:59`}
                onChange={(e) => setHasta(e.target.value)}
                title="Hasta (incluye todo ese minuto)"
                className="h-8 rounded-md border border-slate-200 px-2 text-[12.5px] text-slate-700 outline-none focus:border-[#113EB9]"
              />
              <button
                type="submit"
                disabled={!!errorRango || cargando}
                className={`h-8 rounded-md px-3 text-[12.5px] font-semibold disabled:opacity-50 ${
                  rangoPendiente ? 'bg-[#113EB9] text-white hover:bg-[#0e34a0]' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Aplicar
              </button>
            </form>
          )}
          {periodoResuelto && !errorRango && !rangoPendiente && <span className="text-[12px] font-medium text-slate-500">{etiquetaPeriodo(periodoResuelto)}</span>}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Clasificar por
              <select
                value={clasificar}
                onChange={(e) => {
                  setClasificar(e.target.value as Clasificar);
                  setPlaca('');
                }}
                className="h-8 cursor-pointer rounded-md border border-slate-200 bg-white px-2 text-[12.5px] font-semibold normal-case tracking-normal text-slate-700 outline-none focus:border-[#113EB9]"
              >
                <option value="vehiculos">Vehículos</option>
                <option value="conductores">Conductores</option>
              </select>
            </label>

            <Desplegable
              boton={(abierto) => (
                <span
                  className={`flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-semibold ${
                    filtrosActivos || abierto ? 'border-[#113EB9] bg-blue-50 text-[#113EB9]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal size={14} /> Filtro
                  {filtrosActivos > 0 && <span className="rounded-full bg-[#113EB9] px-1.5 text-[10.5px] leading-4 text-white">{filtrosActivos}</span>}
                </span>
              )}
            >
              <div className="w-[260px] p-3">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Estado</p>
                <div className="mb-3 flex flex-col gap-1">
                  {(
                    [
                      ['todos', 'Todos'],
                      ['atencion', `Solo con puntaje menor a ${PUNTAJE_ATENCION}`],
                    ] as const
                  ).map(([id, label]) => (
                    <label key={id} className="flex cursor-pointer items-center gap-2 text-[12.5px] text-slate-700">
                      <input type="radio" checked={estado === id} onChange={() => setEstado(id)} className="accent-[#113EB9]" />
                      {label}
                    </label>
                  ))}
                </div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Vehículo</p>
                <select
                  value={placa}
                  onChange={(e) => setPlaca(e.target.value)}
                  className="mb-3 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12.5px] text-slate-700 outline-none focus:border-[#113EB9]"
                >
                  <option value="">Todos los vehículos</option>
                  {placas.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-slate-700">
                  <input type="checkbox" checked={ocultarSinActividad} onChange={(e) => setOcultarSinActividad(e.target.checked)} className="accent-[#113EB9]" />
                  Ocultar sin actividad (0 km)
                </label>
                {filtrosActivos > 0 && (
                  <button
                    onClick={() => {
                      setEstado('todos');
                      setOcultarSinActividad(false);
                      setPlaca('');
                    }}
                    className="mt-3 text-[12px] font-semibold text-[#113EB9] hover:underline"
                  >
                    Quitar filtros
                  </button>
                )}
              </div>
            </Desplegable>

            <Desplegable
              alinear="right"
              boton={(abierto) => (
                <span
                  title="Columnas"
                  className={`flex h-8 w-8 items-center justify-center rounded-md border ${
                    abierto ? 'border-[#113EB9] bg-blue-50 text-[#113EB9]' : 'border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <Columns3 size={15} />
                </span>
              )}
            >
              <div className="max-h-[360px] w-[270px] overflow-y-auto p-2">
                <p className="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Columnas visibles</p>
                {cols
                  .filter((c) => !c.fija)
                  .map((c) => {
                    const Icono = c.icono;
                    return (
                      <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[12.5px] text-slate-700 hover:bg-slate-50">
                        <input type="checkbox" checked={!ocultas.has(c.id)} onChange={() => alternarColumna(c.id)} className="accent-[#113EB9]" />
                        {Icono && <Icono size={14} className="text-slate-400" />}
                        <span className="truncate">{c.titulo}</span>
                      </label>
                    );
                  })}
              </div>
            </Desplegable>

            <button
              onClick={recargar}
              disabled={cargando}
              title="Actualizar"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
            >
              <RefreshCw size={14} className={cargando ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={exportar}
              disabled={!filas.length || descargando || cargando}
              title={descargando ? 'Preparando el Excel…' : `Descargar Excel (${vista === 'simple' ? 'vista simplificada' : 'vista detallada'})`}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-40"
            >
              {descargando ? <Loader2 size={15} className="animate-spin text-[#113EB9]" /> : <Download size={15} />}
            </button>
          </div>
        </div>

        {(errorRango || error) && (
          <div className="flex items-center gap-1.5 border-b border-red-200 bg-red-50 px-4 py-1.5 text-[12.5px] font-medium text-red-700">
            <CircleAlert size={14} /> {errorRango || error}
          </div>
        )}

        {/* Tabla */}
        <div className="relative max-h-[calc(100vh-290px)] min-h-[260px] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-[12.5px]">
            <thead className="sticky top-0 z-10">
              <tr>
                {visibles.map((c) => {
                  const Icono = c.icono;
                  const activo = orden.col === c.id;
                  return (
                    <th
                      key={c.id}
                      title={c.titulo}
                      className={`border-b border-slate-200 bg-slate-50 px-2.5 py-2 align-bottom font-semibold text-slate-600 ${c.ancho} ${c.ancho.includes('sticky') ? 'z-[2]' : ''} ${
                        c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      <button
                        onClick={() => ordenarPor(c.id)}
                        className={`inline-flex items-end gap-1 hover:text-slate-900 ${activo ? 'text-[#113EB9]' : ''} ${c.alinear === 'right' ? 'flex-row-reverse' : ''}`}
                      >
                        {Icono ? (
                          <span className="flex flex-col items-start gap-0.5">
                            <Icono size={17} strokeWidth={2} className={activo ? 'text-[#113EB9]' : 'text-slate-500'} />
                            <span className="whitespace-nowrap text-[11px] leading-none">{c.corto}</span>
                          </span>
                        ) : (
                          <span className="whitespace-nowrap">{c.corto ?? c.titulo}</span>
                        )}
                        {activo && (orden.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.clave} onClick={() => setDetalle(f)} className="group cursor-pointer" title="Ver el detalle">
                  {visibles.map((c) => (
                    <td
                      key={c.id}
                      className={`border-b border-slate-100 bg-white px-2.5 py-1.5 group-hover:bg-[#eef3ff] ${c.ancho.includes('sticky') ? c.ancho : ''} ${
                        c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      <Celda id={c.id} f={f} clasificar={clasificar} vista={vista} config={config} />
                    </td>
                  ))}
                </tr>
              ))}
              {!lista.length && !cargando && (
                <tr>
                  <td colSpan={visibles.length} className="px-4 py-12 text-center text-[13px] text-slate-500">
                    {error
                      ? 'No se pudieron cargar los datos.'
                      : filas.length
                        ? 'No hay resultados con la búsqueda o los filtros.'
                        : clasificar === 'conductores'
                          ? 'Ningún conductor tuvo actividad en este periodo.'
                          : 'La cuenta no tiene unidades con telemetría.'}
                  </td>
                </tr>
              )}
            </tbody>
            {lista.length > 1 && (
              <tfoot className="sticky bottom-0 z-10">
                <tr>
                  {visibles.map((c) => (
                    <td
                      key={c.id}
                      className={`border-t border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold ${c.ancho.includes('sticky') ? c.ancho : ''} ${
                        c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {c.id === 'nombre' ? (
                        <span className="text-slate-700">Total</span>
                      ) : c.id === 'otros' ? (
                        <span className="text-[11.5px] font-normal text-slate-500">
                          {lista.length} {clasificar === 'vehiculos' ? 'vehículos' : 'filas'}
                        </span>
                      ) : c.id === 'estado' ? null : (
                        <Celda id={c.id} f={{ ...total, clave: 'total', titulo: 'Total', otros: [] }} clasificar={clasificar} vista={vista} config={config} />
                      )}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
          {cargando && (
            <div className="pointer-events-none absolute inset-0 flex items-start justify-center bg-white/60 pt-16">
              <span className="flex items-center gap-2 rounded-md bg-white px-3 py-1.5 text-[12.5px] text-slate-600 shadow">
                <Loader2 size={15} className="animate-spin text-[#113EB9]" /> Cargando…
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-3 py-2 text-[11.5px] text-slate-500">
          <span>Clic en una fila para ver el detalle</span>
          <span className="flex items-center gap-1">
            <TriangleAlert size={13} className="text-red-500" /> Puntaje menor a {PUNTAJE_ATENCION}
          </span>
          <span className="flex items-center gap-1">
            <Info size={13} className="text-sky-600" /> Menos de {config.kmMinimo} km: sin puntaje
          </span>
          {consultadoEn && (
            <span className="ml-auto">
              Calculado al consultar, a las {consultadoEn.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}
            </span>
          )}
        </div>
      </section>

      {detalle && <DetalleFila fila={detalle} clasificar={clasificar} periodo={periodoResuelto} flota={flota} config={config} onClose={() => setDetalle(null)} />}
      {leyenda && <Leyenda config={config} onClose={() => setLeyenda(false)} />}
      {configAbierta && (
        <ConfigModal
          codusuario={codusuario}
          inicial={config}
          onClose={() => setConfigAbierta(false)}
          onGuardado={(c) => {
            setConfig(c);
            setConfigAbierta(false);
            recargar();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Celdas                                                              */
/* ------------------------------------------------------------------ */

function Celda({ id, f, clasificar, vista, config }: { id: ColId; f: Fila; clasificar: Clasificar; vista: Vista; config: ConfigPuntaje }) {
  const sinActividad = f.km <= 0;
  if (id === 'estado') {
    if (f.puntos !== null && f.puntos < PUNTAJE_ATENCION)
      return (
        <span title={`Puntaje menor a ${PUNTAJE_ATENCION}`}>
          <TriangleAlert size={15} className="mx-auto text-red-500" />
        </span>
      );
    if (f.puntos === null && !sinActividad)
      return (
        <span title={`Menos de ${config.kmMinimo} km en el periodo: sin puntaje`}>
          <Info size={15} className="mx-auto text-sky-600" />
        </span>
      );
    return null;
  }
  if (id === 'nombre') {
    if (clasificar === 'vehiculos')
      return (
        <span className={`flex w-[130px] items-center gap-2 font-semibold ${sinActividad ? 'text-slate-400' : 'text-slate-800'}`}>
          <CarFront size={14} className="flex-shrink-0 text-slate-400" />
          {f.titulo}
        </span>
      );
    return (
      <span
        className={`flex items-center gap-1.5 truncate ${vista === 'simple' ? 'w-[280px]' : 'w-[210px]'} ${f.sinConductor ? 'italic text-slate-500' : 'font-semibold text-slate-800'}`}
        title={f.sinConductor ? 'Actividad sin llave iButton' : f.noRegistrado ? 'Llave iButton leída pero no registrada en Conductores' : f.titulo}
      >
        {f.noRegistrado && <KeyRound size={13} className="flex-shrink-0 text-amber-500" />}
        <span className="truncate">{f.titulo}</span>
      </span>
    );
  }
  if (id === 'otros') {
    const t = f.otros.join(', ');
    return (
      <span className={`block truncate text-slate-600 ${vista === 'simple' ? 'max-w-[260px]' : 'max-w-[130px]'}`} title={t}>
        {t || '—'}
      </span>
    );
  }
  if (id === 'puntos') {
    if (f.puntos === null)
      return (
        <span className="text-slate-400" title={sinActividad ? 'Sin actividad en el periodo' : `Menos de ${config.kmMinimo} km`}>
          --
        </span>
      );
    const n = nivelPuntos(f.puntos);
    return (
      <span className="flex items-center gap-2" title={`${nf(f.puntos, 1)} de 10 · ${ETIQUETA_PUNTOS[n]}`}>
        <Barra pct={f.puntos * 10} color={COLOR[n]} ancho={vista === 'simple' ? 110 : 64} />
        <span className={`w-7 text-right font-bold tabular-nums ${TEXTO_NIVEL[n]}`}>{nf(f.puntos, 1)}</span>
      </span>
    );
  }
  if (id === 'km') return <span className={`tabular-nums ${sinActividad ? 'text-slate-400' : 'text-slate-700'}`}>{nf(f.km, 2)} km</span>;
  if (id === 'tiempo') return <span className={`tabular-nums ${sinActividad ? 'text-slate-400' : 'text-slate-700'}`}>{hhmm(f.tiempoConduccionSeg)}</span>;
  if (id === 'consumo')
    return f.consumoMedioKmGal === null ? (
      <span className="text-slate-400" title="Sin datos de combustible">
        --
      </span>
    ) : (
      <span className="tabular-nums text-slate-700">{nf(f.consumoMedioKmGal, 2)} km/gal</span>
    );
  if (id === 'consumoTotal' || id === 'velPromedio' || id === 'bajoRpm' || id === 'ralentiPct') {
    const t = textoExtra(id, f);
    return t === null ? <span className="text-slate-400">--</span> : <span className="whitespace-nowrap tabular-nums text-slate-700">{t}</span>;
  }

  const ind = INDICADORES.find((i) => i.id === id)!;
  const v = ind.valor(f);
  if (sinActividad) return <span className="text-slate-300">{valorIndicador(ind, f)}</span>;
  if (ind.informativo)
    return (
      <span className="whitespace-nowrap text-[11.5px] tabular-nums text-slate-600" title={`${ind.nombre}: ${valorIndicador(ind, f)}. ${AVISO_RALENTI}`}>
        {valorIndicador(ind, f)}
      </span>
    );
  // Barra pintada con la nota de la columna (8–10 verde, 5–7 naranja, 1–4 rojo; sin nota, gris)
  const n = notaIndicador(ind, f);
  const d = descuento(ind, f, config);
  const detalleTitulo = [
    `${ind.nombre}: ${valorIndicador(ind, f)}`,
    n ? `nota ${nf(n.nota)} de 10 (${ETIQUETA_NOTA[n.nivel]})` : 'sin nota',
    ind.pts && !ind.tiempo ? `${nf((v * 100) / f.km, 2)} por 100 km · descuenta ${nf(d, 2)} pts del puntaje` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="flex items-center gap-1.5" title={detalleTitulo}>
      <Barra pct={n ? n.nota * 10 : 0} color={n ? COLOR[n.nivel] : COLOR_SIN_NOTA} ancho={34} />
      <span className={`whitespace-nowrap text-[11.5px] tabular-nums ${!n || n.nivel === 'bueno' ? 'text-slate-500' : TEXTO_NIVEL[n.nivel]}`}>{valorIndicador(ind, f)}</span>
    </span>
  );
}

/** Columnas nuevas de la simplificada; null = sin dato */
function textoExtra(id: ExtraId, f: MetricasEficiencia): string | null {
  if (id === 'consumoTotal') return f.consumoTotalGal == null ? null : `${nf(f.consumoTotalGal, 2)} gal`;
  if (id === 'velPromedio') return f.velocidadPromedioKmh == null ? null : `${nf(f.velocidadPromedioKmh, 0)} km/h`;
  if (id === 'bajoRpm') return f.bajoRpmMaxPct == null ? null : `${nf(f.bajoRpmMaxPct, 1)} %`;
  return f.ralentiPct == null ? null : `${nf(f.ralentiPct, 1)} %`;
}

function Barra({ pct, color, ancho }: { pct: number; color: string; ancho: number }) {
  return (
    <span className="block h-1.5 flex-shrink-0 overflow-hidden rounded-full bg-slate-200" style={{ width: ancho }}>
      <span className="block h-full rounded-full" style={{ width: `${Math.max(6, Math.min(100, pct))}%`, backgroundColor: color }} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Desplegable y modal                                                 */
/* ------------------------------------------------------------------ */

function Desplegable({ boton, children, alinear = 'left' }: { boton: (abierto: boolean) => React.ReactNode; children: React.ReactNode; alinear?: 'left' | 'right' }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAbierto((a) => !a)}>
        {boton(abierto)}
      </button>
      {abierto && (
        <div className={`absolute top-[calc(100%+6px)] z-30 rounded-lg border border-slate-200 bg-white shadow-xl ${alinear === 'right' ? 'right-0' : 'left-0'}`}>{children}</div>
      )}
    </div>
  );
}

function Modal({
  titulo,
  subtitulo,
  onClose,
  children,
  ancho = 'max-w-[900px]',
  pie,
}: {
  titulo: React.ReactNode;
  subtitulo?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  ancho?: string;
  pie?: React.ReactNode;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`flex max-h-[92vh] w-full ${ancho} flex-col overflow-hidden rounded-xl bg-white shadow-2xl`} style={{ fontFamily: FONT }}>
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold text-slate-900">{titulo}</h3>
            {subtitulo && <div className="mt-0.5 text-[12px] text-slate-500">{subtitulo}</div>}
          </div>
          <button onClick={onClose} title="Cerrar" className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <X size={16} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {pie && <footer className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">{pie}</footer>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detalle de un vehículo o conductor                                  */
/* ------------------------------------------------------------------ */

function DetalleFila({
  fila,
  clasificar,
  periodo,
  flota,
  config,
  onClose,
}: {
  fila: Fila;
  clasificar: Clasificar;
  periodo: PeriodoResuelto | null;
  flota: MetricasEficiencia;
  config: ConfigPuntaje;
  onClose: () => void;
}) {
  const n = fila.puntos !== null ? nivelPuntos(fila.puntos) : null;
  const dif = fila.puntos !== null && flota.puntos !== null ? fila.puntos - flota.puntos : null;
  const conEventos = INDICADORES.filter((i) => i.pts);
  const descuentoTotal = conEventos.reduce((s, i) => s + descuento(i, fila, config), 0);
  // Las columnas con peor nota (menos de 8), de la peor a la mejor
  const aMejorar = INDICADORES.map((i) => ({ i, n: notaIndicador(i, fila) }))
    .filter((x): x is { i: Indicador; n: { nota: number; nivel: Nivel } } => !!x.n && x.n.nivel !== 'bueno')
    .sort((a, b) => a.n.nota - b.n.nota)
    .slice(0, 3);

  return (
    <Modal
      titulo={clasificar === 'vehiculos' ? `Vehículo ${fila.titulo}` : fila.titulo}
      onClose={onClose}
      subtitulo={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {fila.ibutton && (
            <span className="flex items-center gap-1">
              <KeyRound size={12} /> {fmtIbutton(fila.ibutton)}
              {fila.noRegistrado && ' · no registrada'}
            </span>
          )}
          <span>{clasificar === 'vehiculos' ? `Conductores: ${fila.otros.join(', ') || '—'}` : `Vehículos: ${fila.otros.join(', ') || '—'}`}</span>
          {periodo && (
            <span className="flex items-center gap-1">
              <Calendar size={12} /> {etiquetaPeriodo(periodo)}
            </span>
          )}
        </span>
      }
    >
      <div className="grid gap-4 md:grid-cols-[230px_1fr]">
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-slate-200 p-3 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Puntos de conducción</p>
            {fila.puntos !== null && n ? (
              <>
                <p className={`mt-1 text-[40px] font-bold leading-none tabular-nums ${TEXTO_NIVEL[n]}`}>
                  {nf(fila.puntos, 1)}
                  <span className="text-[14px] font-semibold text-slate-400"> / 10</span>
                </p>
                <p className={`mt-1 text-[12.5px] font-semibold ${TEXTO_NIVEL[n]}`}>{ETIQUETA_PUNTOS[n]}</p>
                {dif !== null && (
                  <p className="mt-1.5 text-[11.5px] text-slate-500">
                    {dif === 0 ? 'Igual que' : `${dif > 0 ? '+' : ''}${nf(dif, 1)} vs.`} el total de la flota ({nf(flota.puntos!, 1)})
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="mt-1 text-[40px] font-bold leading-none text-slate-300">--</p>
                <p className="mt-2 text-[11.5px] text-slate-500">
                  {fila.km <= 0 ? 'Sin actividad en el periodo.' : `Recorrió menos de ${config.kmMinimo} km: no se calcula el puntaje.`}
                </p>
              </>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-2 text-[12px]">
            {(
              [
                ['Kilómetros', `${nf(fila.km, 2)} km`],
                ['Conducción', hhmm(fila.tiempoConduccionSeg)],
                ['Consumo medio', fila.consumoMedioKmGal !== null ? `${nf(fila.consumoMedioKmGal, 2)} km/gal` : '--'],
                ['Consumo total', textoExtra('consumoTotal', fila) ?? '--'],
                ['Vel. promedio', textoExtra('velPromedio', fila) ?? '--'],
                ['Bajo RPM máximas', textoExtra('bajoRpm', fila) ?? '--'],
                ['Ralentí / conducción', textoExtra('ralentiPct', fila) ?? '--'],
                ['Ralentí total', duracionCorta(fila.ralentiSeg)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-md bg-slate-50 px-2 py-1.5">
                <dt className="text-[10.5px] text-slate-500">{k}</dt>
                <dd className="font-semibold tabular-nums text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-[12px]">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Indicador</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Total</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Por 100 km</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Descuenta</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Nota</th>
                </tr>
              </thead>
              <tbody>
                {INDICADORES.map((i) => {
                  const Icono = i.icono;
                  const v = i.valor(fila);
                  const nv = notaIndicador(i, fila);
                  return (
                    <tr key={i.id} className="border-t border-slate-100">
                      <td className="px-2.5 py-1.5">
                        <span className="flex items-center gap-2 whitespace-nowrap text-slate-700">
                          <Icono size={14} className="flex-shrink-0 text-slate-400" />
                          {i.nombre}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums text-slate-800">{valorIndicador(i, fila)}</td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-slate-500">
                        {!i.tiempo && !i.informativo && fila.km > 0 ? nf((v * 100) / fila.km, 2) : '—'}
                      </td>
                      <td className={`whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums ${nv ? TEXTO_NIVEL[nv.nivel] : 'text-slate-300'}`}>
                        {i.pts && fila.km > 0 ? `${nf(descuento(i, fila, config), 2)} pts` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5">
                        {nv ? (
                          <span className="flex items-center gap-1.5" title={ETIQUETA_NOTA[nv.nivel]}>
                            <Barra pct={nv.nota * 10} color={COLOR[nv.nivel]} ancho={48} />
                            <span className={`w-4 text-right font-semibold tabular-nums ${TEXTO_NIVEL[nv.nivel]}`}>{nf(nv.nota)}</span>
                          </span>
                        ) : (
                          <span className="text-slate-300" title={i.informativo ? 'Informativo, sin nota' : 'Sin nota en este periodo'}>
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {fila.km > 0 && (
                  <tr className="border-t border-slate-200 bg-slate-50">
                    <td className="px-2.5 py-1.5 font-semibold text-slate-700" colSpan={3}>
                      Descuento total
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-bold tabular-nums text-slate-800">{nf(descuentoTotal, 2)} pts</td>
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            La nota de 1 a 10 de cada indicador da el color: 8–10 verde, 5–7 naranja, 1–4 rojo. El puntaje solo descuenta frenadas, aceleraciones, giros
            y excesos (baja y alta velocidad descuentan igual; el límite es {config.velAltaKmh} km/h). {AVISO_RALENTI}
          </p>

          <div className="rounded-lg border border-slate-200 p-3">
            <p className="mb-1.5 text-[12px] font-bold text-slate-800">Recomendaciones</p>
            {aMejorar.length ? (
              <ul className="flex flex-col gap-1.5">
                {aMejorar.map(({ i, n: nota }) => {
                  const Icono = i.icono;
                  return (
                    <li key={i.id} className="flex items-start gap-2 text-[12px] text-slate-700">
                      <Icono size={14} className="mt-px flex-shrink-0" style={{ color: COLOR[nota.nivel] }} />
                      <span>
                        <b>{i.nombre}:</b> {CONSEJOS[i.id]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[12px] text-slate-600">{fila.km > 0 ? 'Todos los indicadores están dentro de lo aceptable.' : 'Sin actividad en el periodo.'}</p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Leyenda                                                             */
/* ------------------------------------------------------------------ */

function Leyenda({ config, onClose }: { config: ConfigPuntaje; onClose: () => void }) {
  return (
    <Modal titulo="Leyenda de conducción eficiente" subtitulo="Qué muestra cada columna y cómo se calcula el puntaje" onClose={onClose} ancho="max-w-[720px]">
      <div className="overflow-hidden rounded-lg border border-slate-200">
        {INDICADORES.map((i, idx) => {
          const Icono = i.icono;
          return (
            <div key={i.id} className={`flex items-center gap-3 px-3 py-2.5 ${idx ? 'border-t border-slate-100' : ''}`}>
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-[#113EB9] text-white">
                <Icono size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-slate-800">{i.nombre}</p>
                <p className="text-[12px] text-slate-600">
                  {(i.id === 'acelBaja' || i.id === 'frenoBajo') && `Por debajo de ${config.velAltaKmh} km/h. `}
                  {(i.id === 'acelAlta' || i.id === 'frenoAlto') && `Desde ${config.velAltaKmh} km/h. `}
                  {i.id === 'rpm' && `Tiempo con el motor sobre ${nf(config.rpmMax)} RPM. `}
                  {i.id === 'ralenti' && `${AVISO_RALENTI} Se muestra sin nota. `}
                  {DESCRIPCION[i.id] && `${DESCRIPCION[i.id]} `}
                  {i.pts && `Cada evento descuenta ${nf(i.pts(config), 2)} puntos del puntaje por cada 100 km.`}
                  {i.nota && !i.pts && 'No descuenta puntos del puntaje.'}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[12px] text-slate-600">
        <p className="mb-1 font-semibold text-slate-800">Colores de la vista detallada</p>
        <p className="mb-1.5">
          Cada columna trae una nota de 1 a 10 (calibrada con los reportes de Frotcom). Eventos: según la cantidad por cada 100 km. Tiempos: según el % del
          tiempo de conducción.
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {(
            [
              ['bueno', '8 a 10 · Bien'],
              ['alerta', '5 a 7 · Regular'],
              ['malo', '1 a 4 · Mal'],
            ] as const
          ).map(([nivel, texto]) => (
            <span key={nivel} className="flex items-center gap-1.5">
              <Barra pct={100} color={COLOR[nivel]} ancho={22} /> {texto}
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <Barra pct={0} color={COLOR_SIN_NOTA} ancho={22} /> Sin nota (pocos km o sin conducción)
          </span>
        </div>
      </div>
      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[12px] text-slate-600">
        <p className="mb-1 font-semibold text-slate-800">¿Cómo se calcula el puntaje?</p>
        <p>Los puntos parten de 10 y se descuentan según los eventos, por cada 100 km recorridos:</p>
        <p className="my-1.5 rounded bg-white px-2 py-1 font-mono text-[11.5px] text-slate-700">
          puntos = 10 − (frenadas × {nf(config.ptsFrenada, 2)} + aceleraciones × {nf(config.ptsAceleracion, 2)} + giros × {nf(config.ptsGiro, 2)} + excesos ×{' '}
          {nf(config.ptsExceso, 2)}) × 100 ÷ km
        </p>
        <p>
          Nunca baja de 0 ni pasa de 10. Con menos de {config.kmMinimo} km en el periodo no se calcula (se muestra &quot;--&quot;). Los valores se cambian en{' '}
          <b>Configurar puntaje</b>.
        </p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Configuración del puntaje                                           */
/* ------------------------------------------------------------------ */

function ConfigModal({
  codusuario,
  inicial,
  onClose,
  onGuardado,
}: {
  codusuario: string;
  inicial: ConfigPuntaje;
  onClose: () => void;
  onGuardado: (c: ConfigPuntaje) => void;
}) {
  const [form, setForm] = useState<Record<keyof ConfigPuntaje, string>>(() =>
    Object.fromEntries(CAMPOS_CONFIG.map(({ campo }) => [campo, String(inicial[campo])])) as Record<keyof ConfigPuntaje, string>,
  );
  const [guardando, setGuardando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const errores = Object.fromEntries(
    CAMPOS_CONFIG.map(({ campo, min, max }) => {
      const v = Number(form[campo].replace(',', '.'));
      return [campo, form[campo].trim() === '' || !Number.isFinite(v) ? 'Obligatorio' : v < min || v > max ? `Entre ${nf(min)} y ${nf(max)}` : ''];
    }),
  ) as Record<keyof ConfigPuntaje, string>;
  const valido = Object.values(errores).every((e) => !e);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valido || guardando) return;
    setGuardando(true);
    setErrorServidor(null);
    try {
      const c = Object.fromEntries(CAMPOS_CONFIG.map(({ campo }) => [campo, Number(form[campo].replace(',', '.'))])) as unknown as ConfigPuntaje;
      const r = await guardarConfiguracion(codusuario, c);
      toast.success('Configuración del puntaje guardada');
      onGuardado(r ?? c);
    } catch (err) {
      setErrorServidor(err instanceof EficienciaApiError ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      titulo="Configurar puntaje"
      subtitulo="Cuántos puntos descuenta cada tipo de evento y los límites de la cuenta"
      onClose={() => !guardando && onClose()}
      ancho="max-w-[640px]"
      pie={
        <>
          <button
            type="button"
            onClick={() => setForm(Object.fromEntries(CAMPOS_CONFIG.map(({ campo }) => [campo, String(CONFIG_POR_DEFECTO[campo])])) as Record<keyof ConfigPuntaje, string>)}
            className="mr-auto text-[12.5px] font-semibold text-slate-500 hover:text-slate-800 hover:underline"
          >
            Valores por defecto
          </button>
          <button type="button" onClick={onClose} disabled={guardando} className="h-9 rounded-md border border-slate-200 px-4 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="submit"
            form="form-config-puntaje"
            disabled={!valido || guardando}
            className="flex h-9 items-center gap-1.5 rounded-md bg-[#FB7B0F] px-4 text-[12.5px] font-semibold text-white shadow-sm hover:bg-[#e56d09] disabled:opacity-50"
          >
            {guardando && <Loader2 size={14} className="animate-spin" />} Guardar
          </button>
        </>
      }
    >
      <form id="form-config-puntaje" onSubmit={guardar} className="flex flex-col gap-2.5">
        {CAMPOS_CONFIG.map(({ campo, etiqueta, min, max, paso, unidad }) => (
          <label key={campo} className="grid items-center gap-x-3 gap-y-0.5 sm:grid-cols-[1fr_150px]">
            <span className="text-[12.5px] text-slate-700">{etiqueta}</span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                inputMode="decimal"
                min={min}
                max={max}
                step={paso}
                value={form[campo]}
                onChange={(e) => {
                  setForm((f) => ({ ...f, [campo]: e.target.value }));
                  setErrorServidor(null);
                }}
                className={`h-8 w-full rounded-md border px-2 text-right text-[12.5px] tabular-nums outline-none focus:border-[#113EB9] ${errores[campo] ? 'border-red-300 bg-red-50' : 'border-slate-200'}`}
              />
              {unidad && <span className="w-9 text-[11px] text-slate-500">{unidad}</span>}
            </span>
            {errores[campo] && <span className="text-right text-[11px] text-red-600 sm:col-start-2">{errores[campo]}</span>}
          </label>
        ))}
        <p className="mt-1 rounded-md bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
          Los puntos y los km mínimos se aplican también a los días pasados. La velocidad alta y las RPM máximas solo afectan a los datos que se
          calculen desde ahora.
        </p>
        {errorServidor && (
          <p className="flex items-center gap-1.5 rounded-md bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">
            <CircleAlert size={14} /> {errorServidor}
          </p>
        )}
      </form>
    </Modal>
  );
}
