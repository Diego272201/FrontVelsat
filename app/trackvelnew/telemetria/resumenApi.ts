/**
 * APIs del Resumen de Telemetría (guía "APIs del Resumen de Telemetría: guía para el front").
 * A diferencia del resto de telemetría exigen token, y `codusuario` debe ser la cuenta de ese token.
 */
import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { EficienciaApiError, FiltroPeriodo, PeriodoResuelto, consulta, pedir } from './eficienciaApi';

const BASE = 'https://do.velsat.pe:2083/api';

export interface Cuenta {
  codusuario: string;
  token: string;
}

/** Cuenta y token de la sesión; null mientras carga o si no hay sesión */
export function useCuenta(): Cuenta | null {
  const { data } = useSession();
  const codusuario = data?.user?.username;
  const token = data?.user?.token;
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  useEffect(() => setCuenta(codusuario && token ? { codusuario, token } : null), [codusuario, token]);
  return cuenta;
}

const conToken = <T,>(c: Cuenta, ruta: string, init?: RequestInit) =>
  pedir<T>(`${BASE}/${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${c.token}`, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
  });

const cuentaQ = (c: Cuenta) => `codusuario=${encodeURIComponent(c.codusuario)}`;

/** Acepta coma o punto decimal; null si está vacío, NaN si no es un número */
export const aNumero = (t: string) => (t.trim() === '' ? null : Number(t.trim().replace(',', '.')));

export const mensajeError = (e: unknown) => (e instanceof EficienciaApiError ? e.message : 'Ocurrió un error inesperado.');

/* ------------------------------------------------------------------ */
/* Eventos de combustible                                              */
/* ------------------------------------------------------------------ */

export interface EventoCombustible {
  placa: string;
  tipo: 'recarga' | 'caida';
  /** Hora de Perú como texto: "19/12/2026 13:13:25" */
  hora: string;
  horaUnix: number;
  duracionSeg: number;
  nivelAntesPct: number;
  nivelDespuesPct: number;
  /** null si la unidad no tiene capacidad de tanque configurada */
  galones: number | null;
  latitud: number | null;
  longitud: number | null;
  direccion: string | null;
  codigoIbutton: string;
  conductor: string | null;
}

export interface RespuestaCombustible {
  periodo: PeriodoResuelto;
  totales: { recargas: number; galonesRecargados: number | null; caidas: number; galonesCaida: number | null };
  eventos: EventoCombustible[];
}

export const obtenerEventosCombustible = (c: Cuenta, f: FiltroPeriodo, signal?: AbortSignal) =>
  conToken<RespuestaCombustible>(c, `telemetria/combustible/eventos?${consulta(c.codusuario, f)}`, { signal });

/* ------------------------------------------------------------------ */
/* Serie diaria                                                        */
/* ------------------------------------------------------------------ */

export interface DiaSerie {
  fecha: string; // yyyy-MM-dd
  unidadesActivas: number;
  km: number;
  consumoTotalGal: number | null;
  consumoMedioKmGal: number | null;
  puntos: number | null;
  tiempoConduccionSeg: number;
  ralentiSeg: number;
  ralentiExcesivoSeg: number;
  frenadas: number;
  aceleraciones: number;
  giros: number;
  excesos: number;
  alarmas: number;
}

export const obtenerSerieDiaria = (c: Cuenta, f: FiltroPeriodo, signal?: AbortSignal) =>
  conToken<{ periodo: PeriodoResuelto; dias: DiaSerie[] }>(c, `conduccioneficiente/serie-diaria?${consulta(c.codusuario, f)}`, { signal });

/* ------------------------------------------------------------------ */
/* Mantenimientos                                                      */
/* ------------------------------------------------------------------ */

/** Cuerpo de POST y PUT. El PUT reemplaza todos los campos */
export interface MantenimientoInput {
  placa: string;
  servicio: string;
  cadaKm: number | null;
  ultimoKm: number | null;
  cadaHoras: number | null;
  /** Del contador del equipo, no del tablero */
  ultimoHoras: number | null;
  ultimaFecha: string | null; // yyyy-MM-dd
  observacion: string | null;
}

export type EstadoMantenimiento = 'vencido' | 'proximo' | 'ok' | 'sin_dato';

export interface Mantenimiento extends MantenimientoInput {
  id: number;
  kmActual: number | null;
  /** Negativo = vencido por esa cantidad */
  kmRestantes: number | null;
  horasActual: number | null;
  horasRestantes: number | null;
  avancePct: number | null;
  estado: EstadoMantenimiento;
}

const RUTA_MANT = 'telemetria/mantenimientos';

export const listarMantenimientos = (c: Cuenta, signal?: AbortSignal) =>
  conToken<Mantenimiento[]>(c, `${RUTA_MANT}?${cuentaQ(c)}`, { signal }).then((l) => (Array.isArray(l) ? l : []));

export const crearMantenimiento = (c: Cuenta, m: MantenimientoInput) =>
  conToken<Mantenimiento>(c, `${RUTA_MANT}?${cuentaQ(c)}`, { method: 'POST', body: JSON.stringify(m) });

export const editarMantenimiento = (c: Cuenta, id: number, m: MantenimientoInput) =>
  conToken<Mantenimiento>(c, `${RUTA_MANT}/${id}?${cuentaQ(c)}`, { method: 'PUT', body: JSON.stringify(m) });

export const eliminarMantenimiento = (c: Cuenta, id: number) =>
  conToken<{ mensaje?: string }>(c, `${RUTA_MANT}/${id}?${cuentaQ(c)}`, { method: 'DELETE' });

/** "faltan 1,180 km" / "vencido por 320 km" (km y horas, lo que tenga el plan) */
export function textoRestante(m: Mantenimiento): string {
  const parte = (n: number | null, unidad: string) =>
    n === null ? null : `${n > 0 ? 'faltan' : 'vencido por'} ${Math.abs(Math.round(n)).toLocaleString('es-PE')} ${unidad}`;
  return [parte(m.cadaKm ? m.kmRestantes : null, 'km'), parte(m.cadaHoras ? m.horasRestantes : null, 'h')].filter(Boolean).join(' · ') || 'Sin dato del equipo';
}

/* ------------------------------------------------------------------ */
/* Configuración de unidades                                           */
/* ------------------------------------------------------------------ */

export interface ConfigUnidad {
  placa: string;
  capacidadTanqueGal: number | null;
  metaKmGal: number | null;
}

export interface ConfigUnidades {
  /** Soles por galón, uno para toda la cuenta */
  precioGalon: number | null;
  unidades: ConfigUnidad[];
}

export const LIMITES_CONFIG = { precioGalon: 100, capacidadTanqueGal: 1000, metaKmGal: 200 } as const;

const RUTA_CONFIG = 'telemetria/unidades/configuracion';

export const obtenerConfigUnidades = (c: Cuenta, signal?: AbortSignal) =>
  conToken<ConfigUnidades>(c, `${RUTA_CONFIG}?${cuentaQ(c)}`, { signal });

/** Cambia solo las unidades enviadas; en cada una van los dos valores (null = borrar) */
export const guardarConfigUnidades = (c: Cuenta, config: ConfigUnidades) =>
  conToken<ConfigUnidades>(c, `${RUTA_CONFIG}?${cuentaQ(c)}`, { method: 'PUT', body: JSON.stringify(config) });

/* ------------------------------------------------------------------ */
/* Periodo anterior (para las comparaciones)                           */
/* ------------------------------------------------------------------ */

export type PeriodoResumen = 'hoy' | 'ayer' | 'ultimos_7_dias' | 'ultimos_30_dias';
const DIAS_PERIODO: Record<PeriodoResumen, number> = { hoy: 1, ayer: 1, ultimos_7_dias: 7, ultimos_30_dias: 30 };
const DIA_MS = 86400000;

/** Hora de Perú (UTC−5 todo el año): "2026-12-21T10:23" */
const enPeru = (ms: number) => new Date(ms - 5 * 3600000).toISOString().slice(0, 16);

/**
 * El mismo tramo, un periodo antes. Los periodos que incluyen hoy se cortan a esta hora:
 * comparar media jornada con un día completo siempre daría "bajó".
 */
export function periodoAnterior(p: PeriodoResumen, ahora = Date.now()): FiltroPeriodo {
  const n = DIAS_PERIODO[p];
  if (p === 'ayer') {
    const d = enPeru(ahora - 2 * DIA_MS).slice(0, 10);
    return { periodo: 'personalizado', desde: `${d}T00:00`, hasta: `${d}T23:59` };
  }
  const hasta = enPeru(ahora - n * DIA_MS);
  return {
    periodo: 'personalizado',
    desde: `${enPeru(ahora - (2 * n - 1) * DIA_MS).slice(0, 10)}T00:00`,
    // Para el backend "hasta las 00:00" es el día entero
    hasta: hasta.endsWith('T00:00') ? hasta.replace('T00:00', 'T00:01') : hasta,
  };
}

/* ------------------------------------------------------------------ */
/* Consulta con carga, error y recarga                                 */
/* ------------------------------------------------------------------ */

export interface Consulta<T> {
  data: T | null;
  error: string | null;
  cargando: boolean;
}

/**
 * Pide de nuevo cuando cambia `clave` (null = todavía no) o `recarga`.
 * Al recargar se conserva lo que se estaba viendo; al cambiar la clave, no.
 */
export function useConsulta<T>(clave: string | null, pedirDatos: (signal: AbortSignal) => Promise<T>, recarga = 0): Consulta<T> {
  const [e, setE] = useState<Consulta<T> & { clave: string | null }>({ clave: null, data: null, error: null, cargando: true });
  const ref = useRef(pedirDatos);
  ref.current = pedirDatos;

  useEffect(() => {
    if (clave === null) return;
    const ctrl = new AbortController();
    setE((p) => ({ clave, data: p.clave === clave ? p.data : null, error: null, cargando: true }));
    ref
      .current(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setE({ clave, data, error: null, cargando: false }))
      .catch((err) => !ctrl.signal.aborted && setE((p) => ({ ...p, error: mensajeError(err), cargando: false })));
    return () => ctrl.abort();
  }, [clave, recarga]);

  return e.clave === clave && clave !== null ? e : { data: null, error: null, cargando: true };
}
