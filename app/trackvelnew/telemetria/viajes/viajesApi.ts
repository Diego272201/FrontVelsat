/**
 * Reporte de viajes (GET /api/Reporting/viajes/{desde}/{hasta}/{placa}/{cuenta}). Guía: "Reporte de viajes".
 * Un viaje empieza al moverse (≥ 2 km/h) y termina tras más de 5 min detenido o al cambiar de conductor.
 */
import axios from 'axios';
import { parseDateTime } from '../graficos/data';

/** Máximo de días por consulta (el backend devuelve lista vacía si se pasa) */
export const MAX_DIAS_VIAJES = 15;

export interface Viaje {
  item: number;
  salidaT: number;
  salida: string | null;
  salidaLat: number | null;
  salidaLon: number | null;
  llegadaT: number;
  llegada: string | null;
  llegadaLat: number | null;
  llegadaLon: number | null;
  /** Nombre, o el código iButton si la llave no está registrada */
  conductor: string | null;
  km: number;
  duracionSeg: number;
  /** null en el último viaje */
  paradaSeg: number | null;
  kmAlLlegar: number | null;
  kmCanbus: number | null;
  kmGps: number | null;
}

export interface TotalesViajes {
  viajes: number;
  km: number;
  kmCanbus: number | null;
  kmGps: number | null;
  duracionSeg: number;
  paradaSeg: number;
}

export interface ReporteViajes {
  viajes: Viaje[];
  totales: TotalesViajes | null;
  mensaje: string | null;
}

const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export async function obtenerViajes(baseUrl: string, desde: string, hasta: string, placa: string, cuenta: string): Promise<ReporteViajes> {
  const enc = encodeURIComponent;
  const { data } = await axios.get(`${baseUrl}/api/Reporting/viajes/${enc(desde)}/${enc(hasta)}/${enc(placa)}/${enc(cuenta)}`);

  const viajes: Viaje[] = (Array.isArray(data?.viajes) ? data.viajes : [])
    .map((r: any) => ({
      item: Number(r.item) || 0,
      salidaT: parseDateTime(r.horaSalida),
      salida: r.salida ? String(r.salida) : null,
      salidaLat: num(r.salidaLat),
      salidaLon: num(r.salidaLon),
      llegadaT: parseDateTime(r.horaLlegada),
      llegada: r.llegada ? String(r.llegada) : null,
      llegadaLat: num(r.llegadaLat),
      llegadaLon: num(r.llegadaLon),
      conductor: (r.conductor && String(r.conductor).trim()) || (r.codigoIbutton && String(r.codigoIbutton).trim()) || null,
      km: num(r.kilometraje) ?? 0,
      duracionSeg: num(r.duracionSeg) ?? 0,
      paradaSeg: num(r.paradaSeg),
      kmAlLlegar: num(r.kilometrosAlLlegar),
      kmCanbus: num(r.kilometrajeCanbus),
      kmGps: num(r.kilometrajeGps),
    }))
    .filter((v: Viaje) => Number.isFinite(v.salidaT))
    .sort((a: Viaje, b: Viaje) => a.salidaT - b.salidaT);

  const t = data?.totales;
  const totales: TotalesViajes | null =
    t && viajes.length
      ? {
          viajes: num(t.viajes) ?? viajes.length,
          km: num(t.kilometraje) ?? 0,
          kmCanbus: num(t.kilometrajeCanbus),
          kmGps: num(t.kilometrajeGps),
          duracionSeg: num(t.duracionSeg) ?? 0,
          paradaSeg: num(t.paradaSeg) ?? 0,
        }
      : null;

  return {
    viajes,
    totales,
    mensaje: typeof data?.mensaje === 'string' && data.mensaje.trim() ? data.mensaje.trim() : null,
  };
}

/** Suma de una lista de viajes (para el pie de la tabla cuando se ocultan viajes cortos) */
export function sumar(viajes: Viaje[]): TotalesViajes {
  const sumaNull = (f: (v: Viaje) => number | null) =>
    viajes.some((v) => f(v) !== null) ? viajes.reduce((a, v) => a + (f(v) ?? 0), 0) : null;
  return {
    viajes: viajes.length,
    km: viajes.reduce((a, v) => a + v.km, 0),
    kmCanbus: sumaNull((v) => v.kmCanbus),
    kmGps: sumaNull((v) => v.kmGps),
    duracionSeg: viajes.reduce((a, v) => a + v.duracionSeg, 0),
    paradaSeg: viajes.reduce((a, v) => a + (v.paradaSeg ?? 0), 0),
  };
}

/* ------------------------------------------------------------------ */
/* Formatos (como en la guía / Frotcom)                                */
/* ------------------------------------------------------------------ */

/** 334918.2 → "334,918.2": miles con coma y decimales con punto, igual que en todo el módulo */
export function numero(n: number, decimales = 1): string {
  const [ent, dec] = Math.abs(n).toFixed(decimales).split('.');
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const txt = dec && Number(dec) !== 0 ? `${miles}.${dec.replace(/0+$/, '')}` : miles;
  return n < 0 ? `-${txt}` : txt;
}

export const km = (n: number | null, decimales = 1) => (n === null ? '—' : `${numero(n, decimales)} km`);

/** Segundos → "26 s", "24 m" o "2:44" */
export function duracion(seg: number | null): string {
  if (seg === null) return '—';
  if (seg < 60) return `${Math.round(seg)} s`;
  if (seg < 3600) return `${Math.round(seg / 60)} m`;
  const min = Math.round(seg / 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "08 dic, 07:02" */
export function fechaHora(t: number): string {
  const d = new Date(t);
  return `${pad(d.getDate())} ${MESES[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "07:02" */
export const hora = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "Lunes 08 dic" */
export function diaLargo(t: number): string {
  const d = new Date(t);
  const dia = DIAS[d.getDay()];
  return `${dia[0].toUpperCase()}${dia.slice(1)} ${pad(d.getDate())} ${MESES[d.getMonth()]}`;
}

export const claveDia = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
