/**
 * Eventos de una unidad desde Traccar (GET /api/reports/events), igual que Reports → Events.
 * Credenciales: NEXT_PUBLIC_TRACCAR_EMAIL / NEXT_PUBLIC_TRACCAR_PASSWORD, como en geocercas.
 */
import axios from 'axios';
import {
  buildTraccarDeviceIndex,
  cleanTraccarUrl,
  getTraccarAuthHeader,
  getTraccarDevices,
  getTraccarGeofences,
  TraccarDevice,
} from '@/app/trackvelnew/geocercas/traccarApi';

/* ------------------------------------------------------------------ */
/* Catálogo                                                            */
/* ------------------------------------------------------------------ */

/** Tres grupos, un color cada uno: así la pantalla no se llena de colores */
export type Categoria = 'conduccion' | 'operacion' | 'equipo';

export const CATEGORIAS: { id: Categoria; label: string; color: string; desc: string }[] = [
  { id: 'conduccion', label: 'Conducción', color: '#A14A07', desc: 'Frenadas, aceleraciones, giros y excesos de velocidad' },
  { id: 'operacion', label: 'Operación', color: '#1F4FD1', desc: 'Encendidos, apagados, arranques y paradas' },
  { id: 'equipo', label: 'Equipo y otros', color: '#5F6E84', desc: 'Conexión del GPS, alarmas del equipo, geocercas y demás' },
];

export const COLOR_CATEGORIA: Record<Categoria, string> = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c.color])) as Record<
  Categoria,
  string
>;

/** Eventos de conducción: siempre se muestran, aunque estén en 0 */
export const TIPOS_CONDUCCION = ['hardBraking', 'hardAcceleration', 'hardCornering', 'overspeed'] as const;
export type TipoConduccion = (typeof TIPOS_CONDUCCION)[number];

const ETIQUETA: Record<string, string> = {
  // Conducción (alarmas del GPS)
  hardBraking: 'Frenada brusca',
  hardAcceleration: 'Aceleración brusca',
  hardCornering: 'Giro brusco',
  overspeed: 'Exceso de velocidad',
  // Operación
  ignitionOn: 'Encendido del motor',
  ignitionOff: 'Apagado del motor',
  deviceMoving: 'Inició movimiento',
  deviceStopped: 'Se detuvo',
  // Equipo
  deviceOnline: 'Equipo en línea',
  deviceOffline: 'Equipo fuera de línea',
  deviceUnknown: 'Estado desconocido',
  deviceInactive: 'Equipo inactivo',
  geofenceEnter: 'Entrada a geocerca',
  geofenceExit: 'Salida de geocerca',
  deviceFuelDrop: 'Caída de combustible',
  deviceFuelIncrease: 'Aumento de combustible',
  maintenance: 'Mantenimiento requerido',
  driverChanged: 'Cambio de conductor',
  media: 'Multimedia',
  commandResult: 'Resultado de comando',
  queuedCommandSent: 'Comando en cola enviado',
  unaccompaniedMotion: 'Movimiento sin conductor',
  proximityEnter: 'Unidad vinculada cerca',
  proximityExit: 'Unidad vinculada lejos',
  // Otras alarmas del GPS
  'alarm:sos': 'Botón de pánico (SOS)',
  'alarm:powerCut': 'Corte de energía',
  'alarm:powerRestored': 'Energía restablecida',
  'alarm:powerOff': 'Equipo apagado',
  'alarm:powerOn': 'Equipo encendido',
  'alarm:lowPower': 'Energía baja',
  'alarm:lowBattery': 'Batería baja',
  'alarm:tampering': 'Manipulación del equipo',
  'alarm:removing': 'Equipo retirado',
  'alarm:accident': 'Posible accidente',
  'alarm:jamming': 'Bloqueo de señal',
  'alarm:gpsAntennaCut': 'Antena GPS cortada',
  'alarm:vibration': 'Vibración',
  'alarm:movement': 'Movimiento no autorizado',
  'alarm:idle': 'Ralentí prolongado',
  'alarm:fatigueDriving': 'Conducción con fatiga',
  'alarm:door': 'Puerta abierta',
  'alarm:fallDown': 'Caída',
  'alarm:parking': 'Estacionado',
  'alarm:temperature': 'Temperatura',
  'alarm:geofence': 'Alarma de geocerca',
  'alarm:geofenceEnter': 'Entrada a geocerca',
  'alarm:geofenceExit': 'Salida de geocerca',
  'alarm:fuelLeak': 'Fuga de combustible',
  'alarm:fuelTheft': 'Robo de combustible',
  'alarm:bonnet': 'Capó abierto',
  'alarm:laneChange': 'Cambio de carril brusco',
  'alarm:tow': 'Remolque',
};

const OPERACION = new Set(['ignitionOn', 'ignitionOff', 'deviceMoving', 'deviceStopped']);

/** 1 nudo = 1.852 km/h (Traccar guarda las velocidades en nudos) */
export const nudosAKmh = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) * 1.852 : null);

/* ------------------------------------------------------------------ */
/* Modelo                                                              */
/* ------------------------------------------------------------------ */

export interface EventoUnidad {
  id: number;
  t: number;
  /** Clave del tipo: hardBraking, ignitionOn, alarm:powerCut… */
  clave: string;
  label: string;
  categoria: Categoria;
  positionId: number;
  geofenceId: number;
  /** Para excesos: velocidad y límite en km/h */
  velocidadKmh: number | null;
  limiteKmh: number | null;
  conductor: string | null;
}

export interface PosicionEvento {
  velocidadKmh: number | null;
  direccion: string | null;
  lat: number;
  lng: number;
}

function normalizar(raw: any): EventoUnidad | null {
  const t = Date.parse(raw?.eventTime);
  if (!Number.isFinite(t)) return null;
  const type = String(raw?.type ?? '');
  const attrs = raw?.attributes ?? {};
  let clave = type;
  if (type === 'alarm') {
    const alarm = String(attrs.alarm ?? '').split(',')[0].trim();
    clave = (TIPOS_CONDUCCION as readonly string[]).includes(alarm) ? alarm : `alarm:${alarm || 'general'}`;
  }
  // El exceso que calcula el servidor (deviceOverspeed) y el que reporta el GPS (alarm overspeed) son lo mismo para el usuario
  if (type === 'deviceOverspeed') clave = 'overspeed';

  const categoria: Categoria = (TIPOS_CONDUCCION as readonly string[]).includes(clave)
    ? 'conduccion'
    : OPERACION.has(clave)
      ? 'operacion'
      : 'equipo';

  const label = ETIQUETA[clave] ?? (clave.startsWith('alarm:') ? `Alarma del equipo (${clave.slice(6)})` : type || 'Evento');

  return {
    id: Number(raw.id),
    t,
    clave,
    label,
    categoria,
    positionId: Number(raw.positionId) || 0,
    geofenceId: Number(raw.geofenceId) || 0,
    velocidadKmh: nudosAKmh(attrs.speed),
    limiteKmh: nudosAKmh(attrs.speedLimit),
    conductor: attrs.driverUniqueId ? String(attrs.driverUniqueId) : null,
  };
}

export const etiquetaDe = (clave: string) => ETIQUETA[clave] ?? clave;

/** Texto de la columna Detalle: velocidad (y límite en excesos), geocerca y conductor */
export function detalleEvento(e: EventoUnidad, pos?: PosicionEvento, geocercas?: Map<number, string>): string[] {
  const out: string[] = [];
  if (e.clave === 'overspeed' && e.velocidadKmh !== null) {
    out.push(`${Math.round(e.velocidadKmh)} km/h${e.limiteKmh ? ` (límite ${Math.round(e.limiteKmh)} km/h)` : ''}`);
  } else if (pos && pos.velocidadKmh !== null) {
    out.push(`${Math.round(pos.velocidadKmh)} km/h`);
  }
  if (e.geofenceId && geocercas?.get(e.geofenceId)) out.push(`Geocerca: ${geocercas.get(e.geofenceId)}`);
  if (e.conductor) out.push(`Conductor: ${e.conductor}`);
  return out;
}

/* ------------------------------------------------------------------ */
/* Filtro por tipo                                                     */
/* ------------------------------------------------------------------ */

/** Clave de las demás alarmas del GPS (SOS, corte de energía…): no tienen opción propia en el filtro */
export const CLAVE_ALARMAS = 'alarm:*';

export interface OpcionTipo {
  clave: string;
  label: string;
  categoria: Categoria;
}

/**
 * Exactamente los tipos de "Event Types" de Traccar (GET /api/notifications/types), en español.
 * "Alarm" se reemplaza por sus tres alarmas de conducción; "Speed limit exceeded" es Exceso de velocidad.
 */
export const OPCIONES_TIPO: OpcionTipo[] = [
  ...TIPOS_CONDUCCION.map((clave) => ({ clave, label: ETIQUETA[clave], categoria: 'conduccion' as const })),
  ...['ignitionOn', 'ignitionOff', 'deviceMoving', 'deviceStopped'].map((clave) => ({
    clave,
    label: ETIQUETA[clave],
    categoria: 'operacion' as const,
  })),
  // Mismo orden que en Traccar
  ...[
    'commandResult',
    'deviceOnline',
    'deviceUnknown',
    'deviceOffline',
    'deviceInactive',
    'queuedCommandSent',
    'deviceFuelDrop',
    'deviceFuelIncrease',
    'geofenceEnter',
    'geofenceExit',
    'proximityEnter',
    'proximityExit',
    'unaccompaniedMotion',
    'maintenance',
    'driverChanged',
    'media',
  ].map((clave) => ({ clave, label: ETIQUETA[clave], categoria: 'equipo' as const })),
];

/** Clave de la opción del filtro a la que pertenece un evento */
export const opcionDe = (e: Pick<EventoUnidad, 'clave'>) => (e.clave.startsWith('alarm:') ? CLAVE_ALARMAS : e.clave);

/* ------------------------------------------------------------------ */
/* Consultas                                                           */
/* ------------------------------------------------------------------ */

export class TraccarSinCredenciales extends Error {}
export class UnidadNoEnTraccar extends Error {}

function auth() {
  const a = getTraccarAuthHeader();
  if (!a) throw new TraccarSinCredenciales('Las credenciales de Traccar no están configuradas');
  return a;
}

// La lista de dispositivos es grande (cientos) y no cambia en la sesión: se pide una vez por servidor
const indicePorServidor = new Map<string, Promise<(placa: string) => TraccarDevice | null>>();

export async function resolverDispositivo(traccarUrl: string, placa: string): Promise<TraccarDevice> {
  const key = cleanTraccarUrl(traccarUrl);
  let indice = indicePorServidor.get(key);
  if (!indice) {
    indice = getTraccarDevices(key, auth()).then(buildTraccarDeviceIndex);
    indicePorServidor.set(key, indice);
    indice.catch(() => indicePorServidor.delete(key));
  }
  const device = (await indice)(placa);
  if (!device) throw new UnidadNoEnTraccar(`La unidad ${placa.toUpperCase()} no está registrada en Traccar`);
  return device;
}

/** desde / hasta: valores de input datetime-local (hora de Perú); Traccar recibe UTC */
export async function obtenerEventos(traccarUrl: string, placa: string, desde: string, hasta: string): Promise<EventoUnidad[]> {
  const device = await resolverDispositivo(traccarUrl, placa);
  const params = new URLSearchParams({
    deviceId: String(device.id),
    from: new Date(desde).toISOString(),
    to: new Date(new Date(hasta).getTime() + 59999).toISOString(),
  });
  const { data } = await axios.get(`${cleanTraccarUrl(traccarUrl)}/reports/events?${params}`, {
    headers: { Authorization: auth(), Accept: 'application/json' },
    timeout: 30000,
  });
  return (Array.isArray(data) ? data : [])
    .map(normalizar)
    .filter((e): e is EventoUnidad => e !== null)
    .sort((a, b) => a.t - b.t);
}

/** Máximo de eventos por petición del endpoint */
const LOTE_POSICIONES = 2000;

/**
 * Velocidad, dirección y coordenadas de cada evento, de cualquier fecha (hasta ~6 meses):
 * POST /api/telemetria/posiciones-eventos de la API interna, que busca el registro de la unidad
 * más cercano a la hora del evento (±60 s). No se usa /api/positions de Traccar porque borra
 * las posiciones a los 4 días.
 * Devuelve las posiciones por id de evento; los que no tienen registro cercano no aparecen.
 */
export async function obtenerPosiciones(baseUrl: string, codusuario: string, placa: string, eventos: EventoUnidad[]): Promise<Map<number, PosicionEvento>> {
  const out = new Map<number, PosicionEvento>();
  const lotes: EventoUnidad[][] = [];
  for (let i = 0; i < eventos.length; i += LOTE_POSICIONES) lotes.push(eventos.slice(i, i + LOTE_POSICIONES));

  await Promise.all(
    lotes.map(async (lote) => {
      const { data } = await axios.post(
        `${baseUrl.replace(/\/+$/, '')}/api/telemetria/posiciones-eventos`,
        {
          codusuario,
          placa,
          eventos: lote.map((e) => ({ positionId: e.positionId || null, hora: new Date(e.t).toISOString() })),
        },
        { timeout: 60000 },
      );
      // Responde un elemento por evento, en el mismo orden
      (Array.isArray(data) ? data : []).forEach((p, i) => {
        const e = lote[i];
        if (!e || typeof p?.latitud !== 'number' || typeof p?.longitud !== 'number') return;
        out.set(e.id, {
          velocidadKmh: typeof p.velocidadKmh === 'number' ? p.velocidadKmh : null,
          direccion: p.direccion ? String(p.direccion) : null,
          lat: p.latitud,
          lng: p.longitud,
        });
      });
    }),
  );
  return out;
}

/** Nombres de las geocercas (solo si hay eventos de geocerca) */
export async function obtenerNombresGeocercas(traccarUrl: string): Promise<Map<number, string>> {
  const lista = await getTraccarGeofences(cleanTraccarUrl(traccarUrl), auth()).catch(() => []);
  return new Map(lista.map((g) => [g.id, g.name]));
}

/* ------------------------------------------------------------------ */
/* Tramos (para la línea de tiempo)                                    */
/* ------------------------------------------------------------------ */

export interface Tramo {
  start: number;
  end: number;
}

/**
 * Une eventos de inicio y fin en tramos: Inició movimiento → Se detuvo, Encendido → Apagado.
 * Si el rango empieza a mitad de un tramo (el primer evento es el de fin), el tramo arranca al inicio del rango;
 * si termina abierto, se cierra al final del rango (o ahora, si es antes).
 */
export function tramos(eventos: EventoUnidad[], inicio: string, fin: string, rango: Tramo): Tramo[] {
  const out: Tramo[] = [];
  let abierto: number | null = null;
  let visto = false;
  for (const e of eventos) {
    if (e.clave === inicio) {
      if (abierto === null) abierto = e.t;
      visto = true;
    } else if (e.clave === fin) {
      const desde = abierto ?? (visto ? null : rango.start);
      if (desde !== null && e.t > desde) out.push({ start: desde, end: e.t });
      abierto = null;
      visto = true;
    }
  }
  if (abierto !== null) out.push({ start: abierto, end: Math.min(rango.end, Date.now()) });
  return out;
}

/** Tramos sin conexión: desde que el equipo deja de reportar hasta que vuelve a estar en línea */
export function tramosSinConexion(eventos: EventoUnidad[], rango: Tramo): Tramo[] {
  const out: Tramo[] = [];
  let desde: number | null = null;
  for (const e of eventos) {
    if (e.clave === 'deviceOffline' || e.clave === 'deviceUnknown' || e.clave === 'deviceInactive') {
      if (desde === null) desde = e.t;
    } else if (e.clave === 'deviceOnline' && desde !== null) {
      out.push({ start: desde, end: e.t });
      desde = null;
    }
  }
  if (desde !== null) out.push({ start: desde, end: Math.min(rango.end, Date.now()) });
  return out;
}
