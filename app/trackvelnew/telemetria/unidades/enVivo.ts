/**
 * Unidades con telemetría en vivo: la misma API del mapa (GET /api/DeviceList/{usuario}, cada 8 s),
 * leída con `leerTelemetria` para que los valores sean los mismos que en el mapa.
 */
import { useCallback, useEffect, useState } from 'react';
import { leerTelemetria, TelAttrs, TelemetriaLeida, tieneTelemetria } from '@/app/request/telemetriaTeltonika';
import type { EstadoUnidad } from '../telemetriaData';
import type { FuelPoint } from '../graficos/data';

const CADA_MS = 8000;
/** Detenida, la unidad reporta cada 1–2 min: pasado este tiempo se considera sin señal */
const SIN_SENAL_MS = 15 * 60000;
/** Igual que el backend: en movimiento desde 2 km/h; un hueco de más de 10 min no cuenta como ralentí */
export const VEL_MOVIMIENTO = 2;
const HUECO_MAX_MS = 10 * 60000;

export interface UnidadEnVivo {
  id: string;
  placa: string;
  /** Hora del último reporte del GPS (ms) */
  t: number;
  lat: number;
  lng: number;
  direccion: string;
  /** Del vehículo (CAN); si el equipo no la envía, la del GPS */
  velocidad: number;
  tel: TelemetriaLeida;
}

interface DeviceRaw {
  deviceId: string;
  lastValidLatitude: number;
  lastValidLongitude: number;
  lastGPSTimestamp: number;
  lastValidSpeed: number;
  direccion: string | null;
  ignition?: boolean | null;
  telemetria?: unknown;
  attributes?: unknown;
}

function aUnidad(d: DeviceRaw & { attributes: TelAttrs }): UnidadEnVivo {
  const tel = leerTelemetria(d.attributes, d.ignition);
  return {
    id: d.deviceId,
    placa: d.deviceId.toUpperCase(),
    t: d.lastGPSTimestamp * 1000,
    lat: d.lastValidLatitude,
    lng: d.lastValidLongitude,
    direccion: d.direccion ?? '',
    velocidad: Math.round(tel.velocidadCan ?? d.lastValidSpeed ?? 0),
    tel,
  };
}

/** Según las RPM (motor girando) y no la ignición, que aún no está conectada en los equipos */
export function estadoDe(u: UnidadEnVivo, ahora: number): EstadoUnidad {
  if (ahora - u.t > SIN_SENAL_MS) return 'Sin señal';
  if (u.velocidad >= VEL_MOVIMIENTO) return 'En marcha';
  const motor = u.tel.rpm !== undefined ? u.tel.rpm > 0 : u.tel.contacto === true;
  return motor ? 'Ralentí' : 'Apagado';
}

export function haceTexto(t: number, ahora: number) {
  const s = Math.max(0, Math.round((ahora - t) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

export function useUnidadesEnVivo(baseUrl: string, username: string | null) {
  const [unidades, setUnidades] = useState<UnidadEnVivo[]>([]);
  const [cargado, setCargado] = useState(false);
  const [error, setError] = useState(false);
  /** Diferencia entre la hora del servidor y la de esta PC */
  const [desfase, setDesfase] = useState(0);

  useEffect(() => {
    if (!baseUrl || !username) return;
    const ctrl = new AbortController();
    let id: ReturnType<typeof setInterval> | null = null;
    let pidiendo = false;
    setUnidades([]);
    setCargado(false);

    const pedir = async () => {
      if (pidiendo) return;
      pidiendo = true;
      try {
        const res = await fetch(`${baseUrl}/api/DeviceList/${encodeURIComponent(username)}`, { cache: 'no-store', signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (ctrl.signal.aborted) return;
        const lista: DeviceRaw[] = Array.isArray(data?.datosDevice) ? data.datosDevice : [];
        setUnidades(
          lista
            .filter((d): d is DeviceRaw & { attributes: TelAttrs } => tieneTelemetria(d))
            .map(aUnidad)
            .sort((a, b) => a.placa.localeCompare(b.placa, undefined, { numeric: true })),
        );
        const servidor = Date.parse(data?.fechaActual);
        // Solo si cambia de verdad: la demora de la red mueve unos milisegundos en cada consulta
        if (Number.isFinite(servidor)) {
          const nuevo = servidor - Date.now();
          setDesfase((d) => (Math.abs(nuevo - d) > 2000 ? nuevo : d));
        }
        setCargado(true);
        setError(false);
      } catch {
        if (!ctrl.signal.aborted) setError(true);
      } finally {
        pidiendo = false;
      }
    };

    // Con la pestaña oculta no se consulta (igual que el mapa)
    const alternar = () => {
      if (id) clearInterval(id);
      id = null;
      if (document.visibilityState !== 'visible') return;
      pedir();
      id = setInterval(pedir, CADA_MS);
    };
    alternar();
    document.addEventListener('visibilitychange', alternar);
    return () => {
      ctrl.abort();
      if (id) clearInterval(id);
      document.removeEventListener('visibilitychange', alternar);
    };
  }, [baseUrl, username]);

  return { unidades, cargado, error, desfase };
}

/** Hora del servidor, para los "hace X s" */
export function useAhora(desfase: number) {
  const [ahora, setAhora] = useState(() => Date.now());
  const leer = useCallback(() => setAhora(Date.now() + desfase), [desfase]);
  useEffect(() => {
    leer();
    const id = setInterval(leer, 1000);
    return () => clearInterval(id);
  }, [leer]);
  return ahora;
}

/** Reporte en vivo como un punto más del historial de combustible */
export function puntoEnVivo(u: UnidadEnVivo): FuelPoint {
  return {
    t: u.t,
    speed: u.velocidad,
    rpm: u.tel.rpm ?? 0,
    level: u.tel.combustiblePct ?? null,
    consumedL: 0,
    counterL: u.tel.consumidoL ?? null,
  };
}

/** Litros consumidos y ralentí (detenido con el motor girando) desde `desde` */
export function resumenDesde(puntos: FuelPoint[], desde: number) {
  const p = puntos.filter((x) => x.t >= desde);
  const contador = p.filter((x) => x.counterL !== null && x.counterL > 0);
  let ralentiMs = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const dt = p[i + 1].t - p[i].t;
    if (p[i].speed < VEL_MOVIMIENTO && p[i].rpm > 0 && dt <= HUECO_MAX_MS) ralentiMs += dt;
  }
  return {
    litros: contador.length ? Math.max(0, contador[contador.length - 1].counterL! - contador[0].counterL!) : null,
    ralentiMs: p.length > 1 ? ralentiMs : null,
  };
}
