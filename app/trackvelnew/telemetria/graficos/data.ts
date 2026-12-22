import axios from 'axios';

export interface SpeedPoint {
  t: number;
  speed: number;
}

export interface GeneralPoint extends SpeedPoint {
  odometer: number;
}

export interface RoutePoint extends SpeedPoint {
  distanceKm: number;
}

export interface StopItem {
  start: number;
  end: number;
  minutes: number;
  address: string;
}

export interface KmItem {
  deviceId: string;
  km: number;
}

// Las APIs devuelven fechas como "dd/MM/yyyy" o "yyyy-MM-dd" y horas "HH:mm[:ss]" (a veces con a. m./p. m.)
export function parseDateTime(date?: string, time?: string): number {
  if (!date) return NaN;
  let d = date.trim();
  let t = (time ?? '').trim();

  if (d.includes('T')) {
    const [datePart, timePart] = d.split('T');
    d = datePart;
    if (!t) t = timePart;
  } else if (d.includes(' ') && !t) {
    const [datePart, ...rest] = d.split(' ');
    d = datePart;
    t = rest.join(' ');
  }

  let year: number;
  let month: number;
  let day: number;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(d)) {
    [year, month, day] = d.split('-').map(Number);
  } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(d)) {
    [day, month, year] = d.split('/').map(Number);
  } else {
    return Date.parse(`${date} ${time ?? ''}`.trim());
  }

  const match = t.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?/i);
  let hours = match ? Number(match[1]) : 0;
  const minutes = match ? Number(match[2]) : 0;
  const seconds = match?.[3] ? Number(match[3]) : 0;
  const meridiem = match?.[4]?.toLowerCase();
  if (meridiem === 'p' && hours < 12) hours += 12;
  if (meridiem === 'a' && hours === 12) hours = 0;

  return new Date(year, month - 1, day, hours, minutes, seconds).getTime();
}

function parseDurationToMinutes(value: string): number {
  if (!value) return 0;
  const h = value.match(/(\d+)\s*h/i);
  const m = value.match(/(\d+)\s*m/i);
  const s = value.match(/(\d+)\s*s/i);
  if (h || m || s) {
    return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (s ? +s[1] / 60 : 0);
  }
  const parts = value.split(':').map(Number);
  if (parts.length === 3 && !parts.some(isNaN)) return parts[0] * 60 + parts[1] + parts[2] / 60;
  if (parts.length === 2 && !parts.some(isNaN)) return parts[0] * 60 + parts[1];
  return 0;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const byTime = <T extends { t: number }>(a: T, b: T) => a.t - b.t;

export async function fetchSpeed(
  baseUrl: string,
  start: string,
  end: string,
  deviceId: string,
  username: string,
): Promise<SpeedPoint[]> {
  const { data } = await axios.get(
    `${baseUrl}/api/Reporting/speed/${start}/${end}/${deviceId}/0/${username}`,
  );
  const rows: any[] = Array.isArray(data?.result) ? data.result : [];
  return rows
    .map((r) => ({ t: parseDateTime(r.date, r.time), speed: Number(r.speedKPH) || 0 }))
    .filter((p) => Number.isFinite(p.t))
    .sort(byTime);
}

export async function fetchGeneral(
  baseUrl: string,
  start: string,
  end: string,
  deviceId: string,
  username: string,
): Promise<GeneralPoint[]> {
  const { data } = await axios.get(
    `${baseUrl}/api/Reporting/general/${start}/${end}/${deviceId}/${username}`,
  );
  const rows: any[] = Array.isArray(data?.result?.listaTablas) ? data.result.listaTablas : [];
  return rows
    .map((r) => ({
      t: parseDateTime(r.fecha, r.hora),
      speed: Number(r.speedKPH) || 0,
      odometer: Number(r.odometerKM) || 0,
    }))
    .filter((p) => Number.isFinite(p.t))
    .sort(byTime);
}

export async function fetchRoute(
  baseUrl: string,
  start: string,
  end: string,
  deviceId: string,
  username: string,
): Promise<RoutePoint[]> {
  const enc = encodeURIComponent;
  const { data } = await axios.get(
    `${baseUrl}/api/Reporting/details/${enc(start)}/${enc(end)}/${enc(deviceId)}/${enc(username)}`,
  );
  const rows: any[] = Array.isArray(data?.result) ? data.result : [];
  const sorted = rows
    .map((r) => ({
      t: parseDateTime(r.date, r.time),
      speed: Number(r.speed) || 0,
      lat: Number(r.latitude),
      lng: Number(r.longitude),
    }))
    .filter((p) => Number.isFinite(p.t))
    .sort(byTime);

  let total = 0;
  return sorted.map((p, i) => {
    const prev = sorted[i - 1];
    if (prev && Number.isFinite(prev.lat) && Number.isFinite(p.lat)) {
      total += haversineKm(prev.lat, prev.lng, p.lat, p.lng);
    }
    return { t: p.t, speed: p.speed, distanceKm: total };
  });
}

export async function fetchStops(
  baseUrl: string,
  start: string,
  end: string,
  deviceId: string,
  username: string,
): Promise<StopItem[]> {
  const { data } = await axios.get(
    `${baseUrl}/api/Reporting/stops/${start}/${end}/${deviceId}/${username}`,
  );
  const rows: any[] = Array.isArray(data?.result) ? data.result : [];
  return rows
    .map((r) => {
      const s = parseDateTime(r.startDate, r.startTime);
      const e = parseDateTime(r.endDate, r.endTime);
      const minutes =
        Number.isFinite(s) && Number.isFinite(e) && e > s
          ? (e - s) / 60000
          : parseDurationToMinutes(r.totalTime);
      return {
        start: s,
        end: Number.isFinite(e) && e > s ? e : s + minutes * 60000,
        minutes,
        address: r.address || '',
      };
    })
    .filter((s) => Number.isFinite(s.start))
    .sort((a, b) => a.start - b.start);
}

/* ------------------------------------------------------------------ */
/* Combustible                                                         */
/* ------------------------------------------------------------------ */

export interface FuelPoint extends SpeedPoint {
  /** Nivel del tanque (CAN), 0–100; null = sin lectura */
  level: number | null;
  /** Litros consumidos desde el inicio del rango (contador del motor) */
  consumedL: number;
  /** Contador total de litros del motor en ese momento (io83) */
  counterL: number | null;
  rpm: number;
}

export interface FuelSummary {
  km: number | null;
  kmPerGal: number | null;
  liters: number | null;
  startPct: number | null;
  endPct: number | null;
}

export interface FuelEvent {
  type: 'recarga' | 'caida';
  t: number;
  from: number;
  to: number;
}

export interface FuelReport {
  points: FuelPoint[];
  summary: FuelSummary | null;
  events: FuelEvent[];
}

export const EMPTY_FUEL: FuelReport = { points: [], summary: null, events: [] };

const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// Subida mínima del nivel (puntos %) para contar una recarga, y bajada mínima con la unidad detenida para una caída brusca.
// El sensor del tanque oscila ±5 % (oleaje), por eso se compara la mediana y no la lectura suelta.
const RECARGA_MIN = 15;
const CAIDA_MIN = 12;
const VENTANA_MS = 20 * 60000;

function medianaMovil(values: number[], radio: number): number[] {
  return values.map((_, i) => {
    const w = values.slice(Math.max(0, i - radio), i + radio + 1).sort((a, b) => a - b);
    return w[Math.floor(w.length / 2)];
  });
}

/** Recargas (el nivel sube de golpe) y caídas bruscas (baja mucho con la unidad detenida) */
export function detectFuelEvents(points: FuelPoint[]): FuelEvent[] {
  const v = points.filter((p) => p.level !== null);
  if (v.length < 3) return [];
  const sm = medianaMovil(v.map((p) => p.level as number), 2);
  const events: FuelEvent[] = [];

  let a = 0;
  while (a < v.length - 1) {
    // Hasta dónde llega la ventana; si hay un hueco largo (equipo apagado) se compara directo con el siguiente punto
    let b = a + 1;
    if (v[b].t - v[a].t <= VENTANA_MS) {
      while (b + 1 < v.length && v[b + 1].t - v[a].t <= VENTANA_MS) b++;
    }
    const diff = sm[b] - sm[a];
    const detenido = v.slice(a, b + 1).every((p) => p.speed <= 5);

    if (diff >= RECARGA_MIN) {
      while (b + 1 < v.length && sm[b + 1] > sm[b]) b++;
      events.push({ type: 'recarga', t: v[b].t, from: sm[a], to: sm[b] });
      a = b + 1;
    } else if (diff <= -CAIDA_MIN && detenido) {
      while (b + 1 < v.length && sm[b + 1] < sm[b] && v[b + 1].speed <= 5) b++;
      events.push({ type: 'caida', t: v[b].t, from: sm[a], to: sm[b] });
      a = b + 1;
    } else {
      a++;
    }
  }
  return events;
}

export async function fetchFuel(
  baseUrl: string,
  start: string,
  end: string,
  deviceId: string,
  username: string,
): Promise<FuelReport> {
  const enc = encodeURIComponent;
  const { data } = await axios.get(
    `${baseUrl}/api/Reporting/combustible/${enc(start)}/${enc(end)}/${enc(deviceId)}/${enc(username)}`,
  );
  const rows: any[] = Array.isArray(data?.puntos) ? data.puntos : [];
  const points = rows
    .map((r) => ({
      t: parseDateTime(r.fecha, r.hora),
      speed: Number(r.speedKph) || 0,
      rpm: Number(r.rpm) || 0,
      level: numOrNull(r.nivelTanquePct),
      consumedL: Number(r.litrosAcumulados) || 0,
      counterL: numOrNull(r.contadorLitros),
    }))
    .filter((p) => Number.isFinite(p.t))
    .sort(byTime);

  // Sin nivel ni consumo en todo el rango: la unidad no reporta combustible
  if (!points.some((p) => p.level !== null || p.consumedL > 0)) return EMPTY_FUEL;

  const r = data?.resumen;
  const summary: FuelSummary | null = r
    ? {
        km: numOrNull(r.km),
        kmPerGal: numOrNull(r.kmPorGalon),
        liters: numOrNull(r.litros),
        startPct: numOrNull(r.nivelInicialPct),
        endPct: numOrNull(r.nivelFinalPct),
      }
    : null;

  return { points, summary, events: detectFuelEvents(points) };
}

/* ------------------------------------------------------------------ */
/* Ignición                                                            */
/* ------------------------------------------------------------------ */

export type IgnitionState = 'encendido' | 'apagado' | 'sin_dato';

export interface IgnitionPeriod {
  state: IgnitionState;
  start: number;
  end: number;
  seconds: number;
}

/** Tramo encendido y detenido (ralentí), sacado de los puntos */
export interface IdleSpan {
  start: number;
  end: number;
}

export interface IgnitionSummary {
  onSec: number;
  offSec: number;
  noDataSec: number;
  idleSec: number;
  timesOn: number;
}

export interface IgnitionReport {
  periods: IgnitionPeriod[];
  idle: IdleSpan[];
  summary: IgnitionSummary | null;
  /** Mensaje del servidor cuando no hay datos (p. ej. rango mayor a 15 días) */
  message: string | null;
}

export const EMPTY_IGNITION: IgnitionReport = { periods: [], idle: [], summary: null, message: null };

/** El servidor aún no publica el reporte (404) */
export class ReportNotAvailableError extends Error {}

// Igual que el backend: encendido, detenido (< 2 km/h) y RPM > 0; un hueco de más de 10 min corta el tramo
const RALENTI_VEL_MAX = 2;
const HUECO_MAX_MS = 10 * 60000;

function tramosRalenti(points: { t: number; on: boolean | null; speed: number; rpm: number }[]): IdleSpan[] {
  const spans: IdleSpan[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i];
    const next = points[i + 1];
    if (!(p.on === true && p.speed < RALENTI_VEL_MAX && p.rpm > 0)) continue;
    if (next.t - p.t > HUECO_MAX_MS) continue;
    const last = spans[spans.length - 1];
    if (last && last.end === p.t) last.end = next.t;
    else spans.push({ start: p.t, end: next.t });
  }
  return spans;
}

const ESTADOS: IgnitionState[] = ['encendido', 'apagado', 'sin_dato'];

export async function fetchIgnition(
  baseUrl: string,
  start: string,
  end: string,
  deviceId: string,
  username: string,
): Promise<IgnitionReport> {
  const enc = encodeURIComponent;
  let data: any;
  try {
    ({ data } = await axios.get(
      `${baseUrl}/api/Reporting/ignicion/${enc(start)}/${enc(end)}/${enc(deviceId)}/${enc(username)}`,
    ));
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 404) throw new ReportNotAvailableError();
    throw err;
  }

  const periods: IgnitionPeriod[] = (Array.isArray(data?.periodos) ? data.periodos : [])
    .map((r: any) => {
      const s = parseDateTime(r.desde);
      const e = parseDateTime(r.hasta);
      return {
        state: ESTADOS.includes(r.estado) ? (r.estado as IgnitionState) : 'sin_dato',
        start: s,
        end: e,
        seconds: Number(r.duracionSeg) || Math.max(0, (e - s) / 1000),
      };
    })
    .filter((p: IgnitionPeriod) => Number.isFinite(p.start) && Number.isFinite(p.end) && p.end >= p.start)
    .sort((a: IgnitionPeriod, b: IgnitionPeriod) => a.start - b.start);

  const points = (Array.isArray(data?.puntos) ? data.puntos : [])
    .map((r: any) => ({
      t: parseDateTime(r.fecha, r.hora),
      on: r.ignicion === null || r.ignicion === undefined ? null : Number(r.ignicion) === 1,
      speed: Number(r.speedKph) || 0,
      rpm: Number(r.rpm) || 0,
    }))
    .filter((p: { t: number }) => Number.isFinite(p.t))
    .sort(byTime);

  const r = data?.resumen;
  const summary: IgnitionSummary | null =
    r && periods.length
      ? {
          onSec: Number(r.encendidoSeg) || 0,
          offSec: Number(r.apagadoSeg) || 0,
          noDataSec: Number(r.sinDatoSeg) || 0,
          idleSec: Number(r.ralentiSeg) || 0,
          timesOn: Number(r.vecesEncendido) || 0,
        }
      : null;

  return {
    periods,
    idle: tramosRalenti(points),
    summary,
    message: typeof data?.mensaje === 'string' && data.mensaje.trim() ? data.mensaje.trim() : null,
  };
}

export async function fetchKilometers(
  baseUrl: string,
  start: string,
  end: string,
  username: string,
): Promise<KmItem[]> {
  const { data } = await axios.get(
    `${baseUrl}/api/Kilometer/kilometerall/${start}/${end}/${username}`,
  );
  const rows: any[] = Array.isArray(data?.listaKilometros) ? data.listaKilometros : [];
  return rows
    .map((r) => ({
      deviceId: String(r.deviceId ?? ''),
      km: Math.max(0, (Number(r.maximo) || 0) - (Number(r.minimo) || 0)),
    }))
    .filter((r) => r.deviceId)
    .sort((a, b) => b.km - a.km);
}
