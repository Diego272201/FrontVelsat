/**
 * Conducción eficiente — DATOS ESTÁTICOS DE DEMOSTRACIÓN.
 *
 * Simula, día por día, lo que reportarían los equipos Teltonika cuando cada conductor pase su
 * llave iButton (driverUniqueId): kilómetros, tiempo, combustible y eventos de manejo.
 * Todo es determinista (mismo resultado en cada carga) y se agrega según el periodo elegido.
 * Al conectar el backend, reemplazar `registrosDelPeriodo` por la respuesta del API.
 *
 * Origen esperado de cada dato en el equipo (Teltonika, formato Traccar):
 *  - Aceleración / frenado / giro brusco: Green Driving (io253 tipo, io254 valor) + velocidad del momento
 *  - Exceso de velocidad: evento de velocidad (io255) o velocidad CAN (io81) sobre el límite
 *  - Ralentí: ignición encendida (ignition) con velocidad 0 y RPM > 0 (io85)
 *  - RPM excesivas: io85 sobre el umbral del motor
 *  - Control de crucero: estado de crucero del CAN/FMS (solo en equipos FMS)
 *  - Combustible: consumido total (io83) entre el inicio y el fin del periodo
 */
import { FLOTA_TELEMETRIA } from './telemetriaData';

/* ------------------------------------------------------------------ */
/* Pseudoaleatorio determinista                                        */
/* ------------------------------------------------------------------ */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const entre = (r: () => number, min: number, max: number) => min + r() * (max - min);

/** Cantidad de eventos con media `media` (aproximación de Poisson suficiente para la demo) */
function eventos(r: () => number, media: number) {
  if (media <= 0) return 0;
  let n = 0;
  let p = Math.exp(-Math.min(media, 30));
  let s = p;
  const u = r();
  while (u > s && n < 200) {
    n++;
    p *= Math.min(media, 30) / n;
    s += p;
  }
  return media > 30 ? Math.round(n * (media / 30)) : n;
}

/* ------------------------------------------------------------------ */
/* Métricas                                                            */
/* ------------------------------------------------------------------ */

export type MetricaId =
  | 'acelBaja'
  | 'acelAlta'
  | 'frenoBajo'
  | 'frenoAlto'
  | 'acelFreno'
  | 'giros'
  | 'exceso'
  | 'ralenti'
  | 'rpm'
  | 'alarmas'
  | 'sinCrucero'
  | 'acelCrucero';

export interface Metrica {
  id: MetricaId;
  nombre: string;
  corto: string;
  descripcion: string;
  /** Eventos: se mide por cada 100 km. Tiempo: % del tiempo de referencia */
  tipo: 'eventos' | 'tiempo';
  /** Hasta `bueno` es verde, hasta `alerta` es ámbar, más es rojo */
  bueno: number;
  alerta: number;
  peso: number;
  fuente: string;
  /** Solo existe en vehículos cuyo equipo lee el crucero (FMS) */
  requiereCrucero?: boolean;
}

export const METRICAS: Metrica[] = [
  {
    id: 'acelBaja',
    nombre: 'Aceleración brusca a baja velocidad',
    corto: 'Acel. baja',
    descripcion: 'Arranques fuertes por debajo de 50 km/h: en paraderos, semáforos o al salir de un giro.',
    tipo: 'eventos',
    bueno: 1.5,
    alerta: 3,
    peso: 1,
    fuente: 'Green Driving (io253 = aceleración) con velocidad < 50 km/h',
  },
  {
    id: 'acelAlta',
    nombre: 'Aceleración brusca a alta velocidad',
    corto: 'Acel. alta',
    descripcion: 'Aceleraciones fuertes por encima de 50 km/h, típicas al adelantar.',
    tipo: 'eventos',
    bueno: 0.5,
    alerta: 1.2,
    peso: 1.2,
    fuente: 'Green Driving (io253 = aceleración) con velocidad ≥ 50 km/h',
  },
  {
    id: 'frenoBajo',
    nombre: 'Frenado brusco a baja velocidad',
    corto: 'Frenada baja',
    descripcion: 'Frenadas fuertes por debajo de 50 km/h. Suelen indicar poca distancia con el vehículo de adelante.',
    tipo: 'eventos',
    bueno: 2,
    alerta: 4,
    peso: 1.2,
    fuente: 'Green Driving (io253 = frenado) con velocidad < 50 km/h',
  },
  {
    id: 'frenoAlto',
    nombre: 'Frenado brusco a alta velocidad',
    corto: 'Frenada alta',
    descripcion: 'Frenadas fuertes por encima de 50 km/h. Son las de mayor riesgo para los pasajeros.',
    tipo: 'eventos',
    bueno: 0.6,
    alerta: 1.5,
    peso: 1.5,
    fuente: 'Green Driving (io253 = frenado) con velocidad ≥ 50 km/h',
  },
  {
    id: 'acelFreno',
    nombre: 'Aceleración seguida de frenado brusco',
    corto: 'Acel. / freno',
    descripcion: 'Acelerar fuerte y frenar fuerte en pocos segundos: manejo a "tirones".',
    tipo: 'eventos',
    bueno: 0.3,
    alerta: 0.8,
    peso: 1,
    fuente: 'Aceleración y frenado brusco con menos de 10 s de diferencia',
  },
  {
    id: 'giros',
    nombre: 'Giros bruscos',
    corto: 'Giros',
    descripcion: 'Curvas tomadas con demasiada fuerza lateral.',
    tipo: 'eventos',
    bueno: 1,
    alerta: 2.5,
    peso: 1,
    fuente: 'Green Driving (io253 = giro)',
  },
  {
    id: 'exceso',
    nombre: 'Excesos de velocidad',
    corto: 'Exceso vel.',
    descripcion: 'Veces que superó el límite de velocidad configurado para la unidad.',
    tipo: 'eventos',
    bueno: 0.5,
    alerta: 1.5,
    peso: 1.6,
    fuente: 'Velocidad del vehículo (io81) sobre el límite de la unidad',
  },
  {
    id: 'ralenti',
    nombre: 'Tiempo excesivo en ralentí',
    corto: 'Ralentí',
    descripcion: 'Motor encendido con el vehículo detenido más de 5 minutos seguidos. Gasta combustible sin avanzar.',
    tipo: 'tiempo',
    bueno: 8,
    alerta: 15,
    peso: 0.8,
    fuente: 'Ignición encendida, velocidad 0 y RPM > 0 (io85)',
  },
  {
    id: 'rpm',
    nombre: 'Tiempo con RPM excesivas',
    corto: 'RPM altas',
    descripcion: 'Tiempo con el motor sobre 2 300 RPM (fuera de la zona verde del tacómetro).',
    tipo: 'tiempo',
    bueno: 1.5,
    alerta: 4,
    peso: 0.8,
    fuente: 'RPM del motor (io85) > 2 300',
  },
  {
    id: 'alarmas',
    nombre: 'Alarmas',
    corto: 'Alarmas',
    descripcion: 'Botón de pánico, desconexión del equipo o manipulación durante el manejo.',
    tipo: 'eventos',
    bueno: 0,
    alerta: 0.2,
    peso: 0.6,
    fuente: 'Eventos de alarma del equipo',
  },
  {
    id: 'sinCrucero',
    nombre: 'Tiempo sin usar el control de crucero',
    corto: 'Sin crucero',
    descripcion: 'Tiempo a velocidad constante en carretera (más de 70 km/h) sin el control de crucero activado.',
    tipo: 'tiempo',
    bueno: 10,
    alerta: 25,
    peso: 0.3,
    fuente: 'Estado del control de crucero (CAN/FMS)',
    requiereCrucero: true,
  },
  {
    id: 'acelCrucero',
    nombre: 'Acelerador usado con el crucero activo',
    corto: 'Acel. crucero',
    descripcion: 'Veces que pisó el acelerador con el control de crucero activo, lo que anula el ahorro.',
    tipo: 'eventos',
    bueno: 0.3,
    alerta: 0.8,
    peso: 0.3,
    fuente: 'Pedal del acelerador (io82) > 0 con crucero activo (CAN/FMS)',
    requiereCrucero: true,
  },
];

export const METRICA = Object.fromEntries(METRICAS.map((m) => [m.id, m])) as Record<MetricaId, Metrica>;

/* ------------------------------------------------------------------ */
/* Conductores y vehículos de la demo                                  */
/* ------------------------------------------------------------------ */

export interface ConductorDemo {
  id: string;
  dni: string;
  nombre: string;
  ibutton: string;
  /** 0.4 = muy suave … 1.8 = muy agresivo */
  estilo: number;
  vehiculos: string[];
}

export interface VehiculoDemo {
  placa: string;
  modelo: string;
  crucero: boolean;
  /** Algunos equipos aún no leen el consumo del CAN */
  combustible: boolean;
  rendimientoBase: number; // km/gal
}

const NOMBRES = [
  'ALVARADO CUEVA RENZO MARTIN', 'BACA TORRES EDGAR JAVIER', 'CAHUANA LIMA HECTOR', 'CCAHUANA ROJAS FELIPE',
  'CHUQUILLANQUI PAZ ANDRES', 'CONDORI VILCA RUBEN', 'CORDOVA MEZA LUIS ALBERTO', 'ESPINOZA ROCA DANIEL',
  'FARFAN QUISPE WILBER', 'GAMARRA SOTO JULIO CESAR', 'HUAYTA RAMOS NESTOR', 'INGA PALOMINO CRISTIAN',
  'LAURA CASTRO MARIO', 'LLANOS VEGA SANTIAGO', 'MAYTA ORTIZ GERMAN', 'NINA SALAS ROLANDO',
  'OCHOA BENITES FRANKLIN', 'PALACIOS RIVERA OMAR', 'QUISPE ANCCO TEODORO', 'RAMIREZ LOZA ERNESTO',
  'SALAZAR NUÑEZ PERCY', 'TICONA YUPANQUI ABEL', 'URBINA CHAVEZ MARCO', 'VALDIVIA HUERTA ISAAC',
  'YAURI POMA DIONICIO', 'ZEVALLOS ARCE KEVIN',
];

export const VEHICULOS: VehiculoDemo[] = FLOTA_TELEMETRIA.map((u, i) => {
  const r = rng(hash(u.placa + '#efic'));
  return {
    placa: u.placa,
    modelo: u.modelo,
    crucero: u.equipo.includes('FMS'),
    combustible: i % 9 !== 4,
    rendimientoBase: Math.round(entre(r, 8.5, 16) * 10) / 10,
  };
});

const VEH = Object.fromEntries(VEHICULOS.map((v) => [v.placa, v])) as Record<string, VehiculoDemo>;

export const CONDUCTORES_DEMO: ConductorDemo[] = NOMBRES.map((nombre, i) => {
  const r = rng(hash(nombre + '#cond'));
  const dni = String(Math.floor(entre(r, 10_000_000, 48_999_999))).padStart(8, '0');
  const principal = VEHICULOS[i % VEHICULOS.length].placa;
  const vehiculos = [principal];
  if (r() < 0.35) vehiculos.push(VEHICULOS[(i * 7 + 3) % VEHICULOS.length].placa);
  const hex = Array.from({ length: 6 }, () => Math.floor(r() * 256).toString(16).padStart(2, '0')).join('');
  return {
    id: dni,
    dni,
    nombre,
    ibutton: `01${hex}00`.toUpperCase(),
    // Mayoría prudente y unos pocos agresivos, como en una flota real
    estilo: Math.round((r() < 0.75 ? entre(r, 0.35, 1) : entre(r, 1, 1.9)) * 100) / 100,
    vehiculos: [...new Set(vehiculos)],
  };
});

/** Conductor de los viajes hechos sin pasar la llave */
export const SIN_IDENTIFICAR = 'sin-identificar';

/* ------------------------------------------------------------------ */
/* Registros diarios                                                   */
/* ------------------------------------------------------------------ */

export type Conteos = Record<MetricaId, number>;

export interface RegistroDia {
  fecha: string; // yyyy-mm-dd
  conductorId: string; // SIN_IDENTIFICAR si no pasó llave
  placa: string;
  km: number;
  minConduccion: number;
  /** Minutos con el motor encendido (conducción + detenido) */
  minMotor: number;
  /** Minutos en carretera a velocidad constante (base del crucero) */
  minCarretera: number;
  galones?: number;
  /** Eventos (cantidad) o tiempo (minutos), según la métrica */
  valores: Partial<Conteos>;
}

const MEDIA_100KM: Partial<Record<MetricaId, number>> = {
  acelBaja: 1.1,
  acelAlta: 0.35,
  frenoBajo: 1.5,
  frenoAlto: 0.42,
  acelFreno: 0.22,
  giros: 0.75,
  exceso: 0.4,
  alarmas: 0.03,
  acelCrucero: 0.25,
};

function generarDia(fecha: string, conductorId: string, estilo: number, placa: string, r: () => number): RegistroDia {
  const v = VEH[placa];
  const km = Math.round(entre(r, r() < 0.12 ? 2 : 35, r() < 0.2 ? 520 : 330) * 10) / 10;
  const velMedia = entre(r, 19, 38);
  const minConduccion = Math.round((km / velMedia) * 60);
  const ralenti = Math.round(minConduccion * entre(r, 0.02, 0.13) * estilo);
  const minCarretera = v.crucero ? Math.round(minConduccion * entre(r, 0.1, 0.45)) : 0;
  const ruido = () => entre(r, 0.6, 1.4);

  const valores: Partial<Conteos> = {};
  for (const m of METRICAS) {
    if (m.requiereCrucero && !v.crucero) continue;
    if (m.tipo === 'eventos') {
      valores[m.id] = eventos(r, (MEDIA_100KM[m.id] ?? 0) * (km / 100) * estilo * ruido());
    } else if (m.id === 'ralenti') {
      valores.ralenti = ralenti;
    } else if (m.id === 'rpm') {
      valores.rpm = Math.round(minConduccion * 0.012 * estilo * estilo * ruido());
    } else if (m.id === 'sinCrucero') {
      valores.sinCrucero = Math.round(minCarretera * Math.min(0.9, entre(r, 0.04, 0.22) * estilo));
    }
  }

  // Manejo agresivo y ralentí empeoran el rendimiento
  const rendimiento = v.rendimientoBase * (1.12 - 0.14 * estilo) * entre(r, 0.94, 1.06);
  return {
    fecha,
    conductorId,
    placa,
    km,
    minConduccion,
    minMotor: minConduccion + ralenti,
    minCarretera,
    galones: v.combustible ? km / rendimiento + ralenti * 0.012 : undefined,
    valores,
  };
}

const cacheDias = new Map<string, RegistroDia[]>();

/** Todos los viajes de un día: conductores con llave y algunos sin identificar */
export function registrosDelDia(fecha: string): RegistroDia[] {
  const enCache = cacheDias.get(fecha);
  if (enCache) return enCache;
  const lista: RegistroDia[] = [];
  for (const c of CONDUCTORES_DEMO) {
    const r = rng(hash(`${c.id}|${fecha}`));
    if (r() > 0.8) continue; // día libre
    const placa = c.vehiculos.length > 1 && r() < 0.3 ? c.vehiculos[1] : c.vehiculos[0];
    lista.push(generarDia(fecha, c.id, Math.max(0.3, c.estilo * entre(r, 0.85, 1.15)), placa, r));
  }
  for (const v of VEHICULOS) {
    const r = rng(hash(`${v.placa}|sin|${fecha}`));
    if (r() < 0.14) lista.push(generarDia(fecha, SIN_IDENTIFICAR, entre(r, 0.6, 1.4), v.placa, r));
  }
  cacheDias.set(fecha, lista);
  return lista;
}

/* ------------------------------------------------------------------ */
/* Periodos                                                            */
/* ------------------------------------------------------------------ */

export type Periodo = 'hoy' | 'ayer' | '7d' | '30d' | 'semana' | 'mes';

export const PERIODOS: { id: Periodo; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: 'semana', label: 'Esta semana' },
  { id: '7d', label: 'Últimos 7 días' },
  { id: 'mes', label: 'Este mes' },
  { id: '30d', label: 'Últimos 30 días' },
];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const sumarDias = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

const fechaCorta = (d: Date, anio = false) =>
  d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short', ...(anio ? { year: 'numeric' } : {}) }).replace('.', '');

export interface Rango {
  dias: string[];
  etiqueta: string;
}

/** Fechas del periodo. `desplazamiento` -1 = el periodo anterior, -2 = el de antes, etc. */
export function rangoPeriodo(p: Periodo, desplazamiento: number, hoy = new Date()): Rango {
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  let desde: Date;
  let hasta: Date;
  if (p === 'hoy' || p === 'ayer') {
    desde = hasta = sumarDias(base, (p === 'ayer' ? -1 : 0) + desplazamiento);
  } else if (p === '7d' || p === '30d') {
    const n = p === '7d' ? 7 : 30;
    hasta = sumarDias(base, desplazamiento * n);
    desde = sumarDias(hasta, -(n - 1));
  } else if (p === 'semana') {
    const lunes = sumarDias(base, -((base.getDay() + 6) % 7) + desplazamiento * 7);
    desde = lunes;
    hasta = desplazamiento === 0 ? base : sumarDias(lunes, 6);
  } else {
    desde = new Date(base.getFullYear(), base.getMonth() + desplazamiento, 1);
    hasta = desplazamiento === 0 ? base : new Date(base.getFullYear(), base.getMonth() + desplazamiento + 1, 0);
  }
  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(iso(d));
  const etiqueta =
    dias.length === 1
      ? fechaCorta(desde, true)
      : `${fechaCorta(desde)} – ${fechaCorta(hasta, true)}`;
  return { dias, etiqueta };
}

export function registrosDelPeriodo(r: Rango): RegistroDia[] {
  return r.dias.flatMap(registrosDelDia);
}

/* ------------------------------------------------------------------ */
/* Agregación y puntaje                                                */
/* ------------------------------------------------------------------ */

export type Agrupar = 'conductor' | 'vehiculo' | 'ambos';

export interface FilaEficiencia {
  clave: string;
  conductorId?: string;
  conductor: string;
  dni?: string;
  placas: string[];
  conductores: string[];
  km: number;
  minConduccion: number;
  minMotor: number;
  minCarretera: number;
  galones?: number;
  kmConCombustible: number;
  dias: number;
  valores: Partial<Conteos>;
  /** Por 100 km (eventos) o % (tiempo); undefined si la métrica no aplica */
  tasas: Partial<Record<MetricaId, number>>;
  puntaje: number;
  rendimiento?: number; // km/gal
  pocosDatos: boolean;
  requiereAtencion: boolean;
}

export const KM_MINIMOS = 20;
/** Por debajo de este puntaje el conductor requiere atención */
export const PUNTAJE_ATENCION = 7;

export function nivelPuntaje(p: number): Nivel {
  if (p >= 8.5) return 'bueno';
  if (p >= PUNTAJE_ATENCION) return 'alerta';
  return 'malo';
}

const NOMBRE = Object.fromEntries(CONDUCTORES_DEMO.map((c) => [c.id, c])) as Record<string, ConductorDemo>;

export const nombreConductor = (id: string) =>
  id === SIN_IDENTIFICAR ? 'Sin conductor identificado' : NOMBRE[id]?.nombre ?? id;

export const conductorDemo = (id?: string) => (id ? NOMBRE[id] : undefined);

export function tasa(m: Metrica, f: Pick<FilaEficiencia, 'valores' | 'km' | 'minMotor' | 'minConduccion' | 'minCarretera'>) {
  const v = f.valores[m.id];
  if (v === undefined) return undefined;
  if (m.tipo === 'eventos') return f.km > 0 ? (v / f.km) * 100 : 0;
  const base = m.id === 'ralenti' ? f.minMotor : m.id === 'sinCrucero' ? f.minCarretera : f.minConduccion;
  return base > 0 ? (v / base) * 100 : 0;
}

/**
 * Nota de 0 a 10 de una métrica. Dentro de lo aceptable (hasta `bueno`) se pierde como mucho
 * 1.5 puntos; por encima cae más rápido y llega a 0 al doble del umbral de alerta.
 */
export function notaMetrica(m: Metrica, t: number) {
  if (t <= m.bueno) return m.bueno > 0 ? 10 - 1.5 * (t / m.bueno) : 10;
  const tope = Math.max(m.alerta * 2, m.bueno + 0.2);
  return Math.max(0, 8.5 * (1 - (t - m.bueno) / (tope - m.bueno)));
}

export type Nivel = 'bueno' | 'alerta' | 'malo';

export function nivelMetrica(m: Metrica, t: number): Nivel {
  if (t <= m.bueno) return 'bueno';
  if (t <= m.alerta) return 'alerta';
  return 'malo';
}

export function calcularPuntaje(tasas: Partial<Record<MetricaId, number>>) {
  let suma = 0;
  let pesos = 0;
  for (const m of METRICAS) {
    const t = tasas[m.id];
    if (t === undefined) continue;
    suma += notaMetrica(m, t) * m.peso;
    pesos += m.peso;
  }
  return pesos ? Math.round((suma / pesos) * 10) / 10 : 10;
}

export function agregar(registros: RegistroDia[], agrupar: Agrupar): FilaEficiencia[] {
  const grupos = new Map<string, RegistroDia[]>();
  for (const r of registros) {
    const clave = agrupar === 'conductor' ? r.conductorId : agrupar === 'vehiculo' ? r.placa : `${r.conductorId}|${r.placa}`;
    const g = grupos.get(clave);
    if (g) g.push(r);
    else grupos.set(clave, [r]);
  }
  return [...grupos.entries()].map(([clave, lista]) => filaDe(clave, lista, agrupar));
}

function filaDe(clave: string, lista: RegistroDia[], agrupar: Agrupar): FilaEficiencia {
  const valores: Partial<Conteos> = {};
  let km = 0;
  let minConduccion = 0;
  let minMotor = 0;
  let minCarretera = 0;
  let galones = 0;
  let kmConCombustible = 0;
  const dias = new Set<string>();
  for (const r of lista) {
    km += r.km;
    minConduccion += r.minConduccion;
    minMotor += r.minMotor;
    minCarretera += r.minCarretera;
    dias.add(r.fecha);
    if (r.galones !== undefined) {
      galones += r.galones;
      kmConCombustible += r.km;
    }
    for (const [k, v] of Object.entries(r.valores) as [MetricaId, number][]) valores[k] = (valores[k] ?? 0) + v;
  }
  const base = { valores, km, minConduccion, minMotor, minCarretera };
  const tasas: Partial<Record<MetricaId, number>> = {};
  for (const m of METRICAS) {
    const t = tasa(m, base);
    if (t !== undefined) tasas[m.id] = t;
  }
  const conductorId = agrupar === 'vehiculo' ? undefined : lista[0].conductorId;
  const puntaje = calcularPuntaje(tasas);
  const pocosDatos = km < KM_MINIMOS;
  return {
    clave,
    conductorId,
    conductor: conductorId ? nombreConductor(conductorId) : '',
    dni: conductorId && conductorId !== SIN_IDENTIFICAR ? conductorId : undefined,
    placas: [...new Set(lista.map((r) => r.placa))].sort(),
    conductores: [...new Set(lista.map((r) => nombreConductor(r.conductorId)))].sort(),
    km,
    minConduccion,
    minMotor,
    minCarretera,
    galones: kmConCombustible > 0 ? galones : undefined,
    kmConCombustible,
    dias: dias.size,
    valores,
    tasas,
    puntaje,
    rendimiento: kmConCombustible > 0 && galones > 0 ? kmConCombustible / galones : undefined,
    pocosDatos,
    requiereAtencion: !pocosDatos && (puntaje < PUNTAJE_ATENCION || (valores.alarmas ?? 0) > 0),
  };
}

/** Totales de toda la selección (fila de promedio de la flota) */
export function totalFlota(registros: RegistroDia[]): FilaEficiencia {
  return filaDe('flota', registros.length ? registros : [], 'vehiculo');
}

/** Puntaje y km por día, para la tendencia del detalle */
export function seriePorDia(registros: RegistroDia[], dias: string[]) {
  return dias.map((fecha) => {
    const delDia = registros.filter((r) => r.fecha === fecha);
    if (!delDia.length) return { fecha, km: 0, puntaje: null as number | null };
    const f = filaDe(fecha, delDia, 'vehiculo');
    return { fecha, km: Math.round(f.km), puntaje: f.puntaje };
  });
}

/* ------------------------------------------------------------------ */
/* Formato                                                             */
/* ------------------------------------------------------------------ */

/** 125 min → "2:05" (horas:minutos); menos de 1 h → "45 m" */
export function fmtDuracion(min: number) {
  const m = Math.round(min);
  if (m < 60) return `${m} m`;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
