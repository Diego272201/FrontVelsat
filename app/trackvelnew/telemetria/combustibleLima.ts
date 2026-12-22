/**
 * Precio diario del combustible en Lima (microservicio notificaciones-trackbell, guía "API de Precios de Combustible en Lima").
 * Sale de Osinergmin una vez al día (23:00): mediana de los grifos de Lima. Sin token.
 */
import { pedir } from './eficienciaApi';

const BASE = 'https://do.velsat.pe:8443/notificaciones-trackbell/api/combustible';

export type TipoCombustible = 'diesel' | 'regular' | 'premium';

export const NOMBRE_COMBUSTIBLE: Record<TipoCombustible, string> = { diesel: 'Diésel', regular: 'Gasohol regular', premium: 'Gasohol premium' };

/**
 * El backend aún no guarda el combustible de cada unidad: mientras tanto el costo automático
 * usa el diésel, que es lo que usan las unidades pesadas de la flota.
 */
export const COMBUSTIBLE_POR_DEFECTO: TipoCombustible = 'diesel';

export interface PrecioCombustible {
  combustible: TipoCombustible;
  precioGalon: number;
  minimo: number;
  maximo: number;
  grifos: number;
}

export interface PreciosDelDia {
  fecha: string;
  /** Día guardado que se devolvió; null si aún no hay nada guardado */
  fechaPrecio: string | null;
  precios: PrecioCombustible[];
}

export interface DiaPrecios {
  fecha: string; // yyyy-MM-dd
  diesel: number | null;
  regular: number | null;
  premium: number | null;
}

export const obtenerPreciosDelDia = (fecha?: string, signal?: AbortSignal) =>
  pedir<PreciosDelDia>(`${BASE}/precios${fecha ? `?fecha=${encodeURIComponent(fecha)}` : ''}`, { signal });

/** Solo trae los días guardados, del más antiguo al más reciente. Máximo 366 días */
export const obtenerPreciosRango = (desde: string, hasta: string, signal?: AbortSignal) =>
  pedir<{ dias: DiaPrecios[] }>(`${BASE}/precios/rango?desde=${desde}&hasta=${hasta}`, { signal }).then((r) => (Array.isArray(r?.dias) ? r.dias : []));

/** Día en Perú (UTC−5 todo el año), corrido `dias` hacia atrás: "2026-12-21" */
export const diaPeru = (dias = 0) => new Date(Date.now() - 5 * 3600000 - dias * 86400000).toISOString().slice(0, 10);

/** "19/12/2026 13:13:25" → "2026-12-19" */
export const fechaDeHora = (hora: string) => {
  const m = hora.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

/**
 * Precio de un combustible en una fecha, con la misma regla del microservicio:
 * si ese día no se guardó, el último día anterior; antes del primer día guardado, el primero.
 */
export function precioEn(dias: DiaPrecios[], fecha: string, c: TipoCombustible = COMBUSTIBLE_POR_DEFECTO): number | null {
  let elegido: number | null = null;
  for (const d of dias) {
    if (d[c] === null) continue;
    if (d.fecha > fecha) return elegido ?? d[c];
    elegido = d[c];
  }
  return elegido;
}
