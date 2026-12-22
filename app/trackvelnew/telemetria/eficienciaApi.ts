/**
 * API de Conducción eficiente (backend de telemetría).
 * Guía: "Conducción eficiente: guía para el front". Sin autenticación, igual que el resto de telemetría.
 */

const BASE = 'https://do.velsat.pe:2083/api/conduccioneficiente';

export type PeriodoApi =
  | 'hoy'
  | 'ayer'
  | 'esta_semana'
  | 'ultima_semana'
  | 'ultimos_7_dias'
  | 'ultimos_30_dias'
  | 'este_mes'
  | 'ultimo_mes'
  | 'personalizado';

export const PERIODOS_API: { id: PeriodoApi; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: 'esta_semana', label: 'Esta semana' },
  { id: 'ultima_semana', label: 'Última semana' },
  { id: 'ultimos_7_dias', label: 'Últimos 7 días' },
  { id: 'ultimos_30_dias', label: 'Últimos 30 días' },
  { id: 'este_mes', label: 'Este mes' },
  { id: 'ultimo_mes', label: 'Último mes' },
  { id: 'personalizado', label: 'Rango personalizado' },
];

/** Máximo de días por consulta (el backend responde 400 si se pasa) */
export const MAX_DIAS = 31;

export interface PeriodoResuelto {
  tipo: PeriodoApi;
  desde: string; // hora de Perú, sin convertir
  hasta: string;
  desdeUnix: number;
  hastaUnix: number;
}

/** Métricas comunes a las dos vistas */
export interface MetricasEficiencia {
  sinConductor: boolean;
  /** 0 a 10; null = menos de los km mínimos */
  puntos: number | null;
  km: number;
  tiempoConduccionSeg: number;
  /** null = sin datos de combustible */
  consumoMedioKmGal: number | null;
  frenadas: number;
  frenadasBaja: number;
  frenadasAlta: number;
  aceleraciones: number;
  aceleracionesBaja: number;
  aceleracionesAlta: number;
  giros: number;
  excesos: number;
  rpmExcesoSeg: number;
  /**
   * Detenido, ignición encendida y RPM > 0. Puede diferir hasta que la ignición
   * esté conectada físicamente en los equipos.
   */
  ralentiSeg: number;
  /** Solo paradas de más de 5 min seguidos con el motor encendido (cada una completa) */
  ralentiExcesivoSeg: number;
  /** Excesos de velocidad + alarmas del equipo que no son de conducción (corte de energía, SOS…) */
  alarmas: number;
  /** Nota de 1 a 10 de cada columna de la vista detallada (calibrada con Frotcom) */
  notas: NotasEficiencia;
  /** null = sin datos de combustible */
  consumoTotalGal: number | null;
  velocidadPromedioKmh: number | null;
  /** % del tiempo de conducción por debajo de las RPM máximas */
  bajoRpmMaxPct: number | null;
  /** Ralentí total ÷ tiempo de conducción (puede pasar de 100) */
  ralentiPct: number | null;
}

/**
 * Eventos: según cantidad por cada 100 km (null con menos de los km mínimos).
 * Tiempos: según el % del tiempo de conducción (null si no hubo conducción).
 */
export interface NotasEficiencia {
  aceleracionesBaja: number | null;
  aceleracionesAlta: number | null;
  frenadasBaja: number | null;
  frenadasAlta: number | null;
  giros: number | null;
  excesos: number | null;
  alarmas: number | null;
  ralentiExcesivo: number | null;
  rpmExceso: number | null;
}

export const NOTAS_VACIAS: NotasEficiencia = {
  aceleracionesBaja: null,
  aceleracionesAlta: null,
  frenadasBaja: null,
  frenadasAlta: null,
  giros: null,
  excesos: null,
  alarmas: null,
  ralentiExcesivo: null,
  rpmExceso: null,
};

export interface ConductorDeVehiculo {
  nombre?: string | null;
  codigoIbutton?: string | null;
  registrado?: boolean;
}

export interface VehiculoEficiencia extends MetricasEficiencia {
  placa: string;
  /** Ordenados: primero el que más km manejó */
  conductores: ConductorDeVehiculo[];
}

export interface ConductorEficiencia extends MetricasEficiencia {
  id: number | null;
  codigoIbutton: string;
  nombre: string | null;
  /** false con codigoIbutton lleno: llave leída pero no dada de alta */
  registrado: boolean;
  placas: string[];
}

/** Todo se calcula en el momento de la consulta: ya no hay fecha de "última actualización" */
interface RespuestaBase {
  periodo: PeriodoResuelto;
}
export interface RespuestaVehiculos extends RespuestaBase {
  vehiculos: VehiculoEficiencia[];
}
export interface RespuestaConductores extends RespuestaBase {
  conductores: ConductorEficiencia[];
}

export interface ConfigPuntaje {
  ptsFrenada: number;
  ptsAceleracion: number;
  ptsGiro: number;
  ptsExceso: number;
  velAltaKmh: number;
  rpmMax: number;
  kmMinimo: number;
}

export const CONFIG_POR_DEFECTO: ConfigPuntaje = {
  ptsFrenada: 1,
  ptsAceleracion: 0.5,
  ptsGiro: 0.75,
  ptsExceso: 1,
  velAltaKmh: 50,
  rpmMax: 2500,
  kmMinimo: 10,
};

export interface CampoConfig {
  campo: keyof ConfigPuntaje;
  etiqueta: string;
  ayuda: string;
  min: number;
  max: number;
  /** Cuánto suman o restan los botones − y + */
  paso: number;
  /** Decimales que acepta el campo */
  decimales: number;
  unidad: string;
}

/** Puntos que descuenta cada evento, por cada 100 km */
export const CAMPOS_PUNTOS: CampoConfig[] = [
  { campo: 'ptsFrenada', etiqueta: 'Frenada brusca', ayuda: 'Por cada frenada, a baja o alta velocidad', min: 0, max: 10, paso: 0.05, decimales: 2, unidad: 'puntos' },
  { campo: 'ptsAceleracion', etiqueta: 'Aceleración brusca', ayuda: 'Por cada aceleración, a baja o alta velocidad', min: 0, max: 10, paso: 0.05, decimales: 2, unidad: 'puntos' },
  { campo: 'ptsGiro', etiqueta: 'Giro brusco', ayuda: 'Por cada giro', min: 0, max: 10, paso: 0.05, decimales: 2, unidad: 'puntos' },
  { campo: 'ptsExceso', etiqueta: 'Exceso de velocidad', ayuda: 'Por cada exceso', min: 0, max: 10, paso: 0.05, decimales: 2, unidad: 'puntos' },
];

export const CAMPOS_UMBRALES: CampoConfig[] = [
  { campo: 'velAltaKmh', etiqueta: 'Velocidad alta', ayuda: 'Desde esta velocidad, una frenada o aceleración cuenta como “alta”', min: 1, max: 250, paso: 5, decimales: 0, unidad: 'km/h' },
  { campo: 'rpmMax', etiqueta: 'RPM máximas', ayuda: 'Por encima de estas RPM se acumula exceso de revoluciones', min: 500, max: 10000, paso: 50, decimales: 0, unidad: 'RPM' },
  { campo: 'kmMinimo', etiqueta: 'Kilometraje mínimo', ayuda: 'Con menos kilómetros en el periodo no se calcula el puntaje', min: 0, max: 1000, paso: 1, decimales: 2, unidad: 'km' },
];

export const CAMPOS_CONFIG: CampoConfig[] = [...CAMPOS_PUNTOS, ...CAMPOS_UMBRALES];

export class EficienciaApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store', ...init });
  } catch {
    throw new EficienciaApiError(0, 'No se pudo conectar con el servidor.');
  }
  const texto = await res.text();
  let cuerpo: any = null;
  try {
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    /* respuesta no JSON */
  }
  if (!res.ok) {
    throw new EficienciaApiError(res.status, cuerpo?.mensaje || `Error ${res.status} del servidor.`);
  }
  return cuerpo as T;
}

export interface FiltroPeriodo {
  periodo: PeriodoApi;
  /** Solo personalizado: yyyy-MM-ddTHH:mm, hora de Perú */
  desde?: string;
  hasta?: string;
}

/** "2026-12-08T02:00" → segundos (como si fuera UTC: solo sirve para comparar y restar) */
function segundosDe(valor: string): number | null {
  const m = valor.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) / 1000;
}

/**
 * Valida el rango personalizado con las mismas reglas del backend:
 * "hasta" incluye todo ese minuto (18:00 → 18:00:59) y "hasta" a las 00:00 es el fin
 * de ese día; máximo 31 días.
 */
export function validarRango(desde: string, hasta: string): string | null {
  const a = segundosDe(desde);
  const b = segundosDe(hasta);
  if (a === null || b === null) return 'Elige la fecha y hora de inicio y de fin.';
  const finDeDia = /T00:00$/.test(hasta) || !hasta.includes('T');
  const fin = b + (finDeDia ? 86399 : 59);
  if (fin < a) return 'La fecha final no puede ser anterior a la inicial.';
  if (fin + 1 - a > MAX_DIAS * 86400) return `El rango no puede superar ${MAX_DIAS} días.`;
  return null;
}

export function consulta(codusuario: string, f: FiltroPeriodo) {
  const p = new URLSearchParams({ codusuario, periodo: f.periodo });
  if (f.periodo === 'personalizado') {
    if (f.desde) p.set('desde', f.desde);
    if (f.hasta) p.set('hasta', f.hasta);
  }
  return p.toString();
}

export const obtenerVehiculos = (codusuario: string, f: FiltroPeriodo, signal?: AbortSignal) =>
  pedir<RespuestaVehiculos>(`${BASE}/vehiculos?${consulta(codusuario, f)}`, { signal });

export const obtenerConductores = (codusuario: string, f: FiltroPeriodo, signal?: AbortSignal) =>
  pedir<RespuestaConductores>(`${BASE}/conductores?${consulta(codusuario, f)}`, { signal });

export const obtenerConfiguracion = (codusuario: string) =>
  pedir<ConfigPuntaje>(`${BASE}/configuracion?codusuario=${encodeURIComponent(codusuario)}`);

/* ------------------------------------------------------------------ */
/* Eventos en el mapa                                                  */
/* ------------------------------------------------------------------ */

export type TipoEventoApi = 'frenada' | 'aceleracion' | 'giro' | 'exceso' | 'alarma';

/** Un evento de los que forman el puntaje, con dónde y cuándo ocurrió */
export interface EventoConduccion {
  placa: string;
  tipo: TipoEventoApi;
  /** Solo en "alarma": la alarma del equipo (ej. powerCut) */
  alarma: string | null;
  /** Frenada o aceleración a velocidad alta (en los demás tipos siempre false) */
  alta: boolean;
  /** Hora de Perú como texto: "16/12/2026 09:43:52" */
  hora: string;
  horaUnix: number;
  /** null si no hay posición a menos de 60 s del evento: no se dibuja */
  latitud: number | null;
  longitud: number | null;
  velocidadKmh: number | null;
  codigoIbutton: string;
  conductorId: number | null;
  conductor: string | null;
  conductorRegistrado: boolean;
}

export interface RespuestaEventos {
  periodo: PeriodoResuelto;
  total: number;
  /** Cuántos eventos no se pueden dibujar (sin posición) */
  sinUbicacion: number;
  eventos: EventoConduccion[];
}

export interface FiltroEventos {
  /** Placas completas (ej. 834-d6y950) */
  placas?: string;
  /** Códigos iButton, o "ninguno" para los eventos sin conductor */
  conductores?: string;
}

export function obtenerEventos(codusuario: string, f: FiltroPeriodo, extra: FiltroEventos, signal?: AbortSignal) {
  const p = new URLSearchParams(consulta(codusuario, f));
  if (extra.placas) p.set('placas', extra.placas);
  if (extra.conductores) p.set('conductores', extra.conductores);
  return pedir<RespuestaEventos>(`${BASE}/eventos?${p}`, { signal });
}

export interface OpcionesExcel {
  clasificarPor: 'vehiculos' | 'conductores';
  vista: 'simplificada' | 'detallada';
  filtro: FiltroPeriodo;
  /** Placas separadas por comas */
  placas?: string;
}

/**
 * Descarga el Excel que arma el backend (mismo estilo que los demás reportes de Velsat).
 * Devuelve el archivo y su nombre; si el servidor responde error, lanza EficienciaApiError con su mensaje.
 */
export async function descargarExcel(codusuario: string, o: OpcionesExcel): Promise<{ archivo: Blob; nombre: string }> {
  const p = new URLSearchParams(consulta(codusuario, o.filtro));
  p.set('clasificarPor', o.clasificarPor);
  p.set('vista', o.vista);
  if (o.placas) p.set('placas', o.placas);

  let res: Response;
  try {
    res = await fetch(`https://do.velsat.pe:2083/api/ConduccionEficiente/excel?${p}`, { cache: 'no-store' });
  } catch {
    throw new EficienciaApiError(0, 'No se pudo conectar con el servidor.');
  }
  if (!res.ok) {
    let mensaje = res.status === 404 ? 'La descarga en Excel aún no está disponible en el servidor.' : `Error ${res.status} del servidor.`;
    try {
      const cuerpo = JSON.parse(await res.text());
      if (cuerpo?.mensaje) mensaje = cuerpo.mensaje;
    } catch {
      /* sin cuerpo JSON */
    }
    throw new EficienciaApiError(res.status, mensaje);
  }
  // El nombre viene en Content-Disposition, pero solo se puede leer si el servidor lo
  // expone por CORS (Access-Control-Expose-Headers); si no, el front arma el mismo nombre.
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  return { archivo: await res.blob(), nombre: m ? decodeURIComponent(m[1]) : '' };
}

/** Reemplaza toda la configuración: siempre los siete campos */
export const guardarConfiguracion = (codusuario: string, c: ConfigPuntaje) =>
  pedir<ConfigPuntaje>(`${BASE}/configuracion?codusuario=${encodeURIComponent(codusuario)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(c),
  });

/* ------------------------------------------------------------------ */
/* Utilidades de presentación                                          */
/* ------------------------------------------------------------------ */

/** Segundos → "h:mm" (17501 → "4:51") */
export function hhmm(seg: number) {
  const min = Math.floor(seg / 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
}

/** Duración corta para tiempos de exceso: "45 s", "12 min", "1:05" */
export function duracionCorta(seg: number) {
  if (seg < 60) return `${Math.round(seg)} s`;
  if (seg < 3600) return `${Math.round(seg / 60)} min`;
  return hhmm(seg);
}

/** Las fechas vienen en hora de Perú: se leen tal cual, sin convertir zonas */
export function partesFecha(iso: string) {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return { anio: m[1], mes: m[2], dia: m[3], hora: m[4], minuto: m[5] };
}

/** "08/12 – 10/12/2026", o con horas si el rango no son días completos: "08/12/2026 02:00 – 10:00" */
export function etiquetaPeriodo(p: PeriodoResuelto) {
  const a = partesFecha(p.desde);
  const b = partesFecha(p.hasta);
  if (!a || !b) return '';
  const mismoDia = a.anio === b.anio && a.mes === b.mes && a.dia === b.dia;
  const diasCompletos = (a.hora ?? '00') === '00' && (a.minuto ?? '00') === '00' && (b.hora ?? '23') === '23' && (b.minuto ?? '59') === '59';
  if (diasCompletos) {
    const fb = `${b.dia}/${b.mes}/${b.anio}`;
    return mismoDia ? fb : `${a.dia}/${a.mes} – ${fb}`;
  }
  const ha = `${a.hora}:${a.minuto}`;
  const hb = `${b.hora}:${b.minuto}`;
  return mismoDia ? `${a.dia}/${a.mes}/${a.anio} ${ha} – ${hb}` : `${a.dia}/${a.mes} ${ha} – ${b.dia}/${b.mes}/${b.anio} ${hb}`;
}

/** Recorta "2026-12-08T02:00:00" al formato de un input datetime-local ("2026-12-08T02:00") */
export const aInputFecha = (iso: string) => iso.slice(0, 16);

/** Puntaje con la fórmula del backend (para la fila de total) */
export function calcularPuntos(
  m: Pick<MetricasEficiencia, 'km' | 'frenadas' | 'aceleraciones' | 'giros' | 'excesos'>,
  c: ConfigPuntaje,
): number | null {
  if (m.km <= 0 || m.km < c.kmMinimo) return null;
  const descuento = ((m.frenadas * c.ptsFrenada + m.aceleraciones * c.ptsAceleracion + m.giros * c.ptsGiro + m.excesos * c.ptsExceso) * 100) / m.km;
  return Math.max(0, Math.min(10, Math.round((10 - descuento) * 10) / 10));
}
