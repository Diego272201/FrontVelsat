/**
 * Telemetría (CAN / OBD de equipos Teltonika) — DATOS ESTÁTICOS DE DEMOSTRACIÓN.
 *
 * Solo lo usa el módulo /trackvelnew/telemetria (dashboard). Todo es simulado y determinista
 * (mismo resultado en cada carga) hasta que el backend envíe los datos reales; entonces
 * reemplazar FLOTA_TELEMETRIA y demás por los datos del API.
 *
 * Referencia de AVL IDs Teltonika (confirmar según modelo: OBD / LV-CAN / FMS):
 *  OBD: 36 RPM · 32 temp. refrigerante · 48 nivel combustible % · 30 n.º DTC
 *  LV-CAN/ALL-CAN: 85 RPM · 89 combustible % · 84 combustible L · 83 combustible consumido
 *  Generales: 239 ignición · 66 voltaje externo · 16 odómetro total
 */

/* ------------------------------------------------------------------ */
/* Generador pseudoaleatorio determinista                              */
/* ------------------------------------------------------------------ */

function hashString(s: string): number {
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

const between = (r: () => number, min: number, max: number, dec = 0) => {
  const v = min + r() * (max - min);
  const f = 10 ** dec;
  return Math.round(v * f) / f;
};

/* ------------------------------------------------------------------ */
/* Fallas (DTC) — se declaran antes porque las usan las unidades        */
/* ------------------------------------------------------------------ */

export type Severidad = 'Alta' | 'Media' | 'Baja';

export interface FallaDTC {
  placa: string;
  codigo: string;
  descripcion: string;
  severidad: Severidad;
  detectado: string;
  estado: 'Activa' | 'Intermitente' | 'Resuelta';
}

export const FALLAS_DTC: FallaDTC[] = [
  { placa: '318-DAI406', codigo: 'P0217', descripcion: 'Sobrecalentamiento del motor', severidad: 'Alta', detectado: '24/11 13:42', estado: 'Activa' },
  { placa: 'H447-BVS644', codigo: 'P0087', descripcion: 'Presión del riel de combustible muy baja', severidad: 'Alta', detectado: '24/11 09:15', estado: 'Activa' },
  { placa: '312-DAJ135', codigo: 'P2463', descripcion: 'Acumulación de hollín en filtro DPF', severidad: 'Media', detectado: '23/11 18:02', estado: 'Intermitente' },
  { placa: 'H450-BXQ494', codigo: 'P0562', descripcion: 'Voltaje del sistema bajo', severidad: 'Media', detectado: '23/11 06:30', estado: 'Activa' },
  { placa: '834-D6Y750', codigo: 'P0401', descripcion: 'Flujo insuficiente de recirculación EGR', severidad: 'Baja', detectado: '22/11 15:48', estado: 'Intermitente' },
  { placa: 'H443-BXR383', codigo: 'C0035', descripcion: 'Sensor de velocidad de rueda delantera izq.', severidad: 'Baja', detectado: '21/11 11:20', estado: 'Resuelta' },
];

/* ------------------------------------------------------------------ */
/* Telemetría instantánea de una unidad (popup del mapa)               */
/* ------------------------------------------------------------------ */

export interface TelemetriaInstantanea {
  ignicion: boolean;
  rpm: number;
  combustiblePct: number;
  combustibleL: number;
  tanqueL: number;
  tempMotor: number;
  bateriaV: number;
  horasMotor: number;
  fallas: number;
  cargaMotor: number;
}

export function getTelemetriaUnidad(deviceId: string, speed: number): TelemetriaInstantanea {
  const r = rng(hashString(String(deviceId).toUpperCase()));
  const tanqueL = [200, 250, 300][Math.floor(r() * 3)];
  const combustiblePct = between(r, 18, 94);
  const enMarcha = speed > 0;
  const ignicion = enMarcha || r() > 0.55;
  const rpm = !ignicion ? 0 : enMarcha ? Math.min(2600, Math.round(900 + speed * 21)) : 720;
  return {
    ignicion,
    rpm,
    combustiblePct,
    combustibleL: Math.round((tanqueL * combustiblePct) / 100),
    tanqueL,
    tempMotor: ignicion ? between(r, 82, 97) : between(r, 28, 45),
    bateriaV: ignicion ? between(r, 13.6, 14.3, 1) : between(r, 12.2, 12.8, 1),
    horasMotor: between(r, 3200, 14800),
    fallas: FALLAS_DTC.filter((f) => f.placa === String(deviceId).toUpperCase() && f.estado !== 'Resuelta').length,
    cargaMotor: enMarcha ? between(r, 28, 74) : ignicion ? between(r, 8, 15) : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Flota con telemetría (dashboard)                                    */
/* ------------------------------------------------------------------ */

export type EstadoUnidad = 'En marcha' | 'Ralentí' | 'Apagado' | 'Sin señal';

export interface UnidadTelemetria extends TelemetriaInstantanea {
  placa: string;
  conductor: string;
  modelo: string;
  equipo: string;
  estado: EstadoUnidad;
  velocidad: number;
  odometro: number;
  kmHoy: number;
  consumoHoyL: number;
  rendimiento: number; // km/L
  ralentiMin: number;
  ultimoReporte: string;
}

const PLACAS = [
  '306-DAL462', '312-DAJ135', '314-CZY432', '316-DAJ264', '317-DAJ588',
  '318-DAI406', '320-DAH636', '834-D6Y750', '7088-DAI186', 'H442-BXR197',
  'H443-BXR383', 'H444-BXQ001', 'H445-BXR380', 'H446-BXQ153', 'H447-BVS644',
  'H449-BXR060', 'H450-BXQ494', 'H451-BXR387', 'H452-BZL442', 'H453-BXR401',
];

export const CONDUCTORES = [
  'Carlos Quispe', 'Luis Mamani', 'Jorge Huamán', 'Miguel Flores', 'Pedro Rojas',
  'José Chávez', 'Raúl Vargas', 'Víctor Torres', 'Juan Ramos', 'Hugo Castillo',
  'Óscar Mendoza', 'Edwin Paredes', 'Walter Díaz', 'César Gutiérrez', 'Alberto Ríos',
  'Javier Salazar', 'Fredy Cruz', 'Manuel Herrera', 'Ronald Medina', 'Elmer Sánchez',
];

const MODELOS = ['Mercedes-Benz O500', 'Volvo B420R', 'Scania K410', 'Hyundai Universe', 'Mercedes-Benz Sprinter'];
const EQUIPOS = ['FMC650 (FMS)', 'FMB640 (FMS)', 'FMC150 (CAN)', 'FMB140 + LV-CAN200'];

export const FLOTA_TELEMETRIA: UnidadTelemetria[] = PLACAS.map((placa, i) => {
  const r = rng(hashString(placa + '#flota'));
  const estadoRoll = r();
  const estado: EstadoUnidad =
    estadoRoll < 0.5 ? 'En marcha' : estadoRoll < 0.68 ? 'Ralentí' : estadoRoll < 0.93 ? 'Apagado' : 'Sin señal';
  const velocidad = estado === 'En marcha' ? between(r, 22, 92) : 0;
  const base = getTelemetriaUnidad(placa, velocidad);
  const ignicion = estado === 'En marcha' || estado === 'Ralentí';
  const kmHoy = between(r, 40, 420);
  const rendimiento = between(r, 2.6, 4.4, 1);
  return {
    ...base,
    ignicion,
    rpm: estado === 'En marcha' ? base.rpm : estado === 'Ralentí' ? between(r, 680, 780) : 0,
    tempMotor: ignicion ? between(r, 82, 97) : between(r, 26, 44),
    bateriaV: ignicion ? between(r, 13.5, 14.3, 1) : between(r, 12.0, 12.8, 1),
    placa,
    conductor: CONDUCTORES[i],
    modelo: MODELOS[Math.floor(r() * MODELOS.length)],
    equipo: EQUIPOS[Math.floor(r() * EQUIPOS.length)],
    estado,
    velocidad,
    odometro: between(r, 48000, 412000),
    kmHoy,
    consumoHoyL: Math.round(kmHoy / rendimiento),
    rendimiento,
    ralentiMin: between(r, 6, 95),
    ultimoReporte: estado === 'Sin señal' ? 'hace 3 h' : `hace ${between(r, 5, 55)} s`,
  };
});

/* ------------------------------------------------------------------ */
/* Puntaje de conductores                                              */
/* ------------------------------------------------------------------ */

export interface PuntajeConductor {
  conductor: string;
  placa: string;
  km: number;
  puntaje: number;
  tendencia: number; // diferencia vs semana anterior
  frenadas: number;
  aceleraciones: number;
  giros: number;
  excesoVelocidad: number;
  excesoRpm: number;
  ralentiMin: number;
}

export const PUNTAJE_CONDUCTORES: PuntajeConductor[] = FLOTA_TELEMETRIA.map((u) => {
  const r = rng(hashString(u.conductor + '#score'));
  const km = between(r, 900, 3400);
  const frenadas = Math.floor(r() * 18);
  const aceleraciones = Math.floor(r() * 15);
  const giros = Math.floor(r() * 10);
  const excesoVelocidad = Math.floor(r() * 12);
  const excesoRpm = Math.floor(r() * 9);
  const ralentiMin = between(r, 30, 420);
  const penal =
    (frenadas * 1.6 + aceleraciones * 1.2 + giros * 1.0 + excesoVelocidad * 2.0 + excesoRpm * 0.8) / (km / 1000) +
    ralentiMin / 60;
  const puntaje = Math.max(41, Math.min(99, Math.round(100 - penal * 2.2)));
  return {
    conductor: u.conductor,
    placa: u.placa,
    km,
    puntaje,
    tendencia: between(r, -6, 6),
    frenadas,
    aceleraciones,
    giros,
    excesoVelocidad,
    excesoRpm,
    ralentiMin,
  };
}).sort((a, b) => b.puntaje - a.puntaje);

export const PUNTAJE_FLOTA_SEMANAL = [
  { semana: 'Sem 40', puntaje: 74 },
  { semana: 'Sem 41', puntaje: 76 },
  { semana: 'Sem 42', puntaje: 75 },
  { semana: 'Sem 43', puntaje: 78 },
  { semana: 'Sem 44', puntaje: 80 },
  { semana: 'Sem 45', puntaje: 79 },
  { semana: 'Sem 46', puntaje: 82 },
  { semana: 'Sem 47', puntaje: 83 },
];

export function colorPuntaje(p: number) {
  if (p >= 85) return { text: 'text-[var(--success)]', bg: 'bg-[var(--success-subtle)]', ring: 'ring-[var(--success-subtle)]', hex: '#0E7A54', label: 'Excelente' };
  if (p >= 70) return { text: 'text-[var(--primary)]', bg: 'bg-[var(--primary-subtle)]', ring: 'ring-[var(--primary-subtle)]', hex: '#1F4FD1', label: 'Bueno' };
  if (p >= 55) return { text: 'text-[var(--warning)]', bg: 'bg-[var(--warning-subtle)]', ring: 'ring-[var(--warning-subtle)]', hex: '#A14A07', label: 'Regular' };
  return { text: 'text-[var(--danger)]', bg: 'bg-[var(--danger-subtle)]', ring: 'ring-[var(--danger-subtle)]', hex: '#C2312F', label: 'Riesgoso' };
}

/* ------------------------------------------------------------------ */
/* Consumo de combustible                                              */
/* ------------------------------------------------------------------ */

export const PRECIO_DIESEL = 16.9; // S/ por galón (referencial)
export const LITROS_POR_GALON = 3.785;

export const CONSUMO_7_DIAS = [
  { dia: 'Lun 18', litros: 2140, km: 7420 },
  { dia: 'Mar 19', litros: 2285, km: 7810 },
  { dia: 'Mié 20', litros: 2012, km: 7105 },
  { dia: 'Jue 21', litros: 2398, km: 8150 },
  { dia: 'Vie 22', litros: 2520, km: 8490 },
  { dia: 'Sáb 23', litros: 1890, km: 6620 },
  { dia: 'Dom 24', litros: 1610, km: 5710 },
];

/** Nivel de combustible (%) y velocidad de las últimas 24 h, cada 30 min, para una unidad */
export function serie24h(placa: string) {
  const r = rng(hashString(placa + '#24h'));
  const puntos: { hora: string; combustible: number; velocidad: number; rpm: number; temp: number }[] = [];
  let nivel = between(r, 70, 96);
  const recarga = 14 + Math.floor(r() * 10); // índice de la recarga
  const caida = r() > 0.6 ? 30 + Math.floor(r() * 12) : -1; // posible descarga sospechosa
  for (let i = 0; i < 48; i++) {
    const h = Math.floor(i / 2);
    const nocturno = h < 5;
    const vel = nocturno ? 0 : Math.max(0, Math.round(between(r, -15, 88)));
    if (vel > 0) nivel -= between(r, 0.8, 2.2, 1);
    else if (!nocturno) nivel -= 0.2;
    if (i === recarga) nivel = Math.min(98, nivel + 55);
    if (i === caida) nivel -= 14;
    nivel = Math.max(6, nivel);
    puntos.push({
      hora: `${String(h).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
      combustible: Math.round(nivel * 10) / 10,
      velocidad: vel,
      rpm: vel > 0 ? Math.min(2600, 900 + vel * 21) : nocturno ? 0 : 720,
      temp: nocturno ? 30 : vel > 0 ? between(r, 86, 96) : between(r, 78, 88),
    });
  }
  return { puntos, recarga, caida };
}

export interface EventoCombustible {
  fecha: string;
  placa: string;
  tipo: 'Recarga' | 'Descarga sospechosa';
  litros: number;
  ubicacion: string;
}

export const EVENTOS_COMBUSTIBLE: EventoCombustible[] = [
  { fecha: '24/11 07:12', placa: '312-DAJ135', tipo: 'Recarga', litros: 162, ubicacion: 'Grifo Primax, Bagua Grande' },
  { fecha: '24/11 06:40', placa: 'H445-BXR380', tipo: 'Recarga', litros: 148, ubicacion: 'Repsol, Chachapoyas' },
  { fecha: '24/11 02:15', placa: '318-DAI406', tipo: 'Descarga sospechosa', litros: 38, ubicacion: 'Cochera Pedro Ruiz Gallo' },
  { fecha: '23/11 19:58', placa: '306-DAL462', tipo: 'Recarga', litros: 171, ubicacion: 'Grifo Petroperú, Jaén' },
  { fecha: '23/11 16:22', placa: 'H450-BXQ494', tipo: 'Recarga', litros: 120, ubicacion: 'Primax, Moyobamba' },
  { fecha: '23/11 03:05', placa: '834-D6Y750', tipo: 'Descarga sospechosa', litros: 24, ubicacion: 'Terminal Chiclayo' },
];

/* ------------------------------------------------------------------ */
/* Eventos de conducción                                               */
/* ------------------------------------------------------------------ */

export const TIPOS_EVENTO = [
  'Frenada brusca',
  'Aceleración brusca',
  'Giro brusco',
  'Exceso de velocidad',
  'Exceso de RPM',
  'Ralentí prolongado',
] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export const COLOR_EVENTO: Record<TipoEvento, string> = {
  'Frenada brusca': '#dc2626',
  'Aceleración brusca': '#f97316',
  'Giro brusco': '#eab308',
  'Exceso de velocidad': '#7c3aed',
  'Exceso de RPM': '#2563eb',
  'Ralentí prolongado': '#64748b',
};

export interface EventoConduccion {
  id: number;
  fecha: string;
  hora: number;
  placa: string;
  conductor: string;
  tipo: TipoEvento;
  valor: string;
  ubicacion: string;
}

const UBICACIONES = [
  'Ctra. Fernando Belaúnde Terry km 284',
  'Av. Salaverry, Chiclayo',
  'Panamericana Norte km 772',
  'Ctra. Pedro Ruiz – Chachapoyas km 12',
  'Av. Mesones Muro, Jaén',
  'Óvalo Bagua Grande',
  'Ctra. Olmos – Corral Quemado km 90',
  'Jr. Amazonas, Moyobamba',
];

function valorEvento(tipo: TipoEvento, r: () => number) {
  switch (tipo) {
    case 'Frenada brusca':
      return `-${between(r, 0.42, 0.75, 2)} g`;
    case 'Aceleración brusca':
      return `+${between(r, 0.35, 0.6, 2)} g`;
    case 'Giro brusco':
      return `${between(r, 0.38, 0.65, 2)} g lateral`;
    case 'Exceso de velocidad':
      return `${between(r, 92, 118)} km/h (máx. 90)`;
    case 'Exceso de RPM':
      return `${between(r, 2350, 2900)} rpm`;
    default:
      return `${between(r, 11, 42)} min`;
  }
}

export const EVENTOS_CONDUCCION: EventoConduccion[] = (() => {
  const r = rng(hashString('eventos-conduccion'));
  const out: EventoConduccion[] = [];
  for (let i = 0; i < 64; i++) {
    const u = FLOTA_TELEMETRIA[Math.floor(r() * FLOTA_TELEMETRIA.length)];
    const tipo = TIPOS_EVENTO[Math.floor(r() * TIPOS_EVENTO.length)];
    const hora = 5 + Math.floor(r() * 18);
    const minuto = Math.floor(r() * 60);
    out.push({
      id: i + 1,
      fecha: `24/11 ${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`,
      hora,
      placa: u.placa,
      conductor: u.conductor,
      tipo,
      valor: valorEvento(tipo, r),
      ubicacion: UBICACIONES[Math.floor(r() * UBICACIONES.length)],
    });
  }
  return out.sort((a, b) => b.fecha.localeCompare(a.fecha));
})();

/* ------------------------------------------------------------------ */
/* Mantenimiento y fallas (DTC)                                        */
/* ------------------------------------------------------------------ */

export interface Mantenimiento {
  placa: string;
  servicio: string;
  cadaKm: number;
  recorridoKm: number;
}

export const MANTENIMIENTOS: Mantenimiento[] = FLOTA_TELEMETRIA.slice(0, 10).map((u) => {
  const r = rng(hashString(u.placa + '#mant'));
  const servicios = ['Cambio de aceite y filtros', 'Revisión de frenos', 'Cambio de filtro de aire', 'Mantenimiento preventivo general'];
  const cadaKm = [10000, 15000, 20000, 30000][Math.floor(r() * 4)];
  return {
    placa: u.placa,
    servicio: servicios[Math.floor(r() * servicios.length)],
    cadaKm,
    recorridoKm: Math.round(cadaKm * between(r, 0.35, 1.08, 2)),
  };
}).sort((a, b) => b.recorridoKm / b.cadaKm - a.recorridoKm / a.cadaKm);
