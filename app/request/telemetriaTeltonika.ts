/**
 * Traduce `attributes` de DeviceList (formato Traccar de equipos Teltonika) a datos legibles.
 * Solo aplica a unidades con `telemetria = true`.
 *
 * PRIORIDAD: se prefiere lo que lee el bus CAN del vehículo sobre lo que calcula el GPS.
 *  - Odómetro:       io87 (tablero)  >  odometer (equipo GPS)  >  totalDistance (Traccar)
 *  - Horas de motor: io102 (ECU)     >  io103 (contadas por CAN) >  hours (Traccar, por ignición)
 *  - Velocidad:      io81 (vehículo) se muestra junto a la del GPS
 *
 * IDs Teltonika con adaptador LV-CAN / ALL-CAN (confirmar si cambia el modelo del equipo):
 *  io81 velocidad km/h · io82 acelerador % · io83 combustible consumido (0.1 L) · io84 combustible (0.1 L)
 *  io85 RPM · io87 kilometraje total (m) · io89 combustible % · io90 puertas (bits)
 *  io102 horas motor (min) · io103 horas motor contadas (min) · io105 km contados (m)
 *  io107 combustible contado (0.1 L) · io110 consumo instantáneo (0.1 L/h) · io115 temp. motor (0.1 °C)
 * Equipo: io68 corriente batería interna (mA) · io69 estado GNSS · io200 modo reposo
 */

export type TelAttrs = Record<string, unknown>;

/** true solo si la API marca telemetría y trae attributes */
export function tieneTelemetria(d: { telemetria?: unknown; attributes?: unknown }): d is { attributes: TelAttrs } {
  const flag = d.telemetria === true || d.telemetria === 1 || d.telemetria === '1';
  return flag && !!d.attributes && typeof d.attributes === 'object';
}

const num = (a: TelAttrs, k: string): number | undefined => {
  const v = a[k];
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/**
 * En unidades con telemetría la velocidad es la del vehículo (CAN, io81), no la del GPS.
 * Se aplica al recibir los datos de la API para que todo (popup, lista, alertas, panel) use la misma.
 * Sin telemetría, o si el equipo no envía io81, queda la del GPS.
 */
export function conVelocidadCan<T extends { lastValidSpeed: number }>(d: T): T {
  const u: { telemetria?: unknown; attributes?: unknown } = d as object;
  if (!tieneTelemetria(u)) return d;
  const v = num(u.attributes, 'io81');
  return v === undefined ? d : { ...d, lastValidSpeed: v };
}

const bool = (a: TelAttrs, k: string): boolean | undefined => {
  const v = a[k];
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1' || v === 'true') return true;
  if (v === 0 || v === '0' || v === 'false') return false;
  return undefined;
};

const str = (a: TelAttrs, k: string): string | undefined => {
  const v = a[k];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : typeof v === 'number' ? String(v) : undefined;
};

/* ------------------------------------------------------------------ */
/* Catálogos                                                           */
/* ------------------------------------------------------------------ */

const OPERADORAS_PE: Record<string, string> = {
  '71606': 'Movistar',
  '71610': 'Claro',
  '71615': 'Bitel',
  '71617': 'Entel',
};

const GNSS: Record<number, string> = {
  0: 'Apagado',
  1: 'Con señal',
  2: 'Sin señal',
  3: 'En reposo',
};

const MODO_REPOSO: Record<number, string> = {
  0: 'Activo',
  1: 'Reposo GPS',
  2: 'Reposo profundo',
  3: 'Reposo en línea',
  4: 'Reposo ultra',
};

/* ------------------------------------------------------------------ */
/* Lectura principal                                                   */
/* ------------------------------------------------------------------ */

export type EstadoMotor = 'marcha' | 'contacto' | 'apagado' | 'desconocido';
export type Nivel = 'ok' | 'alerta' | 'critico' | 'neutro';

export interface TelemetriaLeida {
  // Motor
  contacto?: boolean;
  movimiento?: boolean;
  estadoMotor: EstadoMotor;
  rpm?: number;
  acelerador?: number;
  velocidadCan?: number;
  horasMotor?: number;
  horasMotorFuente?: string;
  horasIgnicion?: number; // `hours` de Traccar (calculadas por tiempo con contacto)
  tempMotor?: number;
  puertasAbiertas?: number; // cantidad de puertas abiertas (0 = cerradas)

  // Combustible
  combustiblePct?: number;
  combustibleL?: number;
  consumidoL?: number;
  consumoLh?: number;
  rendimientoKmL?: number;

  // Odómetro
  odometroKm?: number;
  odometroFuente?: 'tablero' | 'equipo GPS' | 'Traccar';
  kmContadosCan?: number;
  odometroGpsKm?: number;
  distanciaUltimoM?: number;
  distanciaTraccarKm?: number;

  // Eléctrico
  voltaje?: number;
  sistemaVolt?: 12 | 24;
  bateriaInterna?: number;
  corrienteBateriaMa?: number;

  // Conectividad / GPS
  senal?: number; // 0-5
  operador?: string;
  satelites?: number;
  hdop?: number;
  pdop?: number;
  gnss?: string;
  modoReposo?: string;
  prioridad?: string;
  eventoIo?: number;
  tipoReporte?: string;

  // Conductor
  conductorIbutton?: string;
}

/**
 * @param ignicion columna `ignition` de DeviceList (ahora viene fuera de attributes).
 *                 Si no llega, se intenta con attributes.ignition (formato anterior).
 */
export function leerTelemetria(a: TelAttrs, ignicion?: boolean | null): TelemetriaLeida {
  const contacto = typeof ignicion === 'boolean' ? ignicion : bool(a, 'ignition');
  const rpm = num(a, 'io85');
  const estadoMotor: EstadoMotor =
    contacto === false
      ? 'apagado'
      : rpm !== undefined && rpm > 0
        ? 'marcha'
        : contacto === true
          ? 'contacto'
          : 'desconocido';

  // Horas de motor: ECU > contadas por CAN > Traccar
  const io102 = num(a, 'io102');
  const io103 = num(a, 'io103');
  const hoursMs = num(a, 'hours');
  let horasMotor: number | undefined;
  let horasMotorFuente: string | undefined;
  if (io102 !== undefined && io102 > 0) {
    horasMotor = io102 / 60;
    horasMotorFuente = 'ECU del vehículo';
  } else if (io103 !== undefined && io103 > 0) {
    horasMotor = io103 / 60;
    horasMotorFuente = 'contadas por CAN';
  } else if (hoursMs !== undefined && hoursMs > 0) {
    horasMotor = hoursMs / 3_600_000;
    horasMotorFuente = 'calculadas por ignición';
  }

  // Odómetro: tablero > equipo GPS > Traccar
  const io87 = num(a, 'io87');
  const odometerGps = num(a, 'odometer');
  const totalDistance = num(a, 'totalDistance');
  let odometroKm: number | undefined;
  let odometroFuente: TelemetriaLeida['odometroFuente'];
  if (io87 !== undefined && io87 > 0) {
    odometroKm = io87 / 1000;
    odometroFuente = 'tablero';
  } else if (odometerGps !== undefined && odometerGps > 0) {
    odometroKm = odometerGps / 1000;
    odometroFuente = 'equipo GPS';
  } else if (totalDistance !== undefined && totalDistance > 0) {
    odometroKm = totalDistance / 1000;
    odometroFuente = 'Traccar';
  }
  const odometroGpsKm =
    odometerGps !== undefined && odometerGps > 0
      ? odometerGps / 1000
      : totalDistance !== undefined
        ? totalDistance / 1000
        : undefined;

  // Combustible
  const io83 = num(a, 'io83');
  const io107 = num(a, 'io107');
  const consumidoL =
    io83 !== undefined && io83 > 0 ? io83 / 10 : io107 !== undefined && io107 > 0 ? io107 / 10 : undefined;
  const io84 = num(a, 'io84');
  const io110 = num(a, 'io110');
  const rendimientoKmL =
    consumidoL && odometroFuente === 'tablero' && odometroKm ? odometroKm / consumidoL : undefined;

  const io115 = num(a, 'io115');
  const io90 = num(a, 'io90');

  const voltaje = num(a, 'power');
  const operadorCod = str(a, 'operator');
  const gnss = num(a, 'io69');
  const reposo = num(a, 'io200');
  const prioridad = num(a, 'priority');
  const io105 = num(a, 'io105');

  return {
    contacto,
    movimiento: bool(a, 'motion'),
    estadoMotor,
    rpm,
    acelerador: num(a, 'io82'),
    velocidadCan: num(a, 'io81'),
    horasMotor,
    horasMotorFuente,
    horasIgnicion: hoursMs !== undefined && hoursMs > 0 ? hoursMs / 3_600_000 : undefined,
    tempMotor: io115 !== undefined ? io115 / 10 : undefined,
    puertasAbiertas: io90 !== undefined ? contarBits(io90) : undefined,

    combustiblePct: num(a, 'io89'),
    combustibleL: io84 !== undefined && io84 > 0 ? io84 / 10 : undefined,
    consumidoL,
    consumoLh: io110 !== undefined ? io110 / 10 : undefined,
    rendimientoKmL,

    odometroKm,
    odometroFuente,
    kmContadosCan: io105 !== undefined ? io105 / 1000 : undefined,
    odometroGpsKm: odometroFuente === 'tablero' ? odometroGpsKm : undefined,
    distanciaUltimoM: num(a, 'distance'),
    distanciaTraccarKm: totalDistance !== undefined ? totalDistance / 1000 : undefined,

    voltaje,
    sistemaVolt: voltaje !== undefined ? (voltaje > 18 ? 24 : 12) : undefined,
    bateriaInterna: num(a, 'battery'),
    corrienteBateriaMa: num(a, 'io68'),

    senal: num(a, 'rssi'),
    operador: operadorCod ? (OPERADORAS_PE[operadorCod] ? `${OPERADORAS_PE[operadorCod]} (${operadorCod})` : operadorCod) : undefined,
    satelites: num(a, 'sat'),
    hdop: num(a, 'hdop'),
    pdop: num(a, 'pdop'),
    gnss: gnss !== undefined ? (GNSS[gnss] ?? String(gnss)) : undefined,
    modoReposo: reposo !== undefined ? (MODO_REPOSO[reposo] ?? String(reposo)) : undefined,
    prioridad: prioridad !== undefined ? (['Baja', 'Alta', 'Pánico'][prioridad] ?? String(prioridad)) : undefined,
    eventoIo: num(a, 'event'),
    tipoReporte: textoEvento(num(a, 'event')),

    conductorIbutton: str(a, 'driverUniqueId')?.toUpperCase(),
  };
}

const EVENTOS_IO: Record<number, string> = {
  0: 'Periódico',
  239: 'Cambio de contacto',
  240: 'Inicio/fin de movimiento',
  247: 'Accidente',
  249: 'Interferencia (jamming)',
  250: 'Viaje',
  251: 'Ralentí',
  252: 'Desconexión de batería',
  253: 'Conducción brusca',
  255: 'Exceso de velocidad',
};

function textoEvento(io?: number) {
  if (io === undefined) return undefined;
  return EVENTOS_IO[io] ?? `Evento IO ${io}`;
}

function contarBits(n: number) {
  let c = 0;
  let v = Math.trunc(n);
  while (v > 0) {
    c += v & 1;
    v >>= 1;
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* Textos y niveles para la interfaz                                   */
/* ------------------------------------------------------------------ */

export function nivelCombustible(pct?: number): Nivel {
  if (pct === undefined) return 'neutro';
  if (pct < 15) return 'critico';
  if (pct < 30) return 'alerta';
  return 'ok';
}

/** Voltaje del vehículo. Con motor en marcha el alternador debe cargar (≈ 27-29 V / 13.5-14.5 V). */
export function nivelVoltaje(v?: number, sistema?: 12 | 24, enMarcha?: boolean): { nivel: Nivel; texto: string } {
  if (v === undefined || !sistema) return { nivel: 'neutro', texto: '' };
  const k = sistema === 24 ? 2 : 1;
  if (v < 11.5 * k) return { nivel: 'critico', texto: 'Batería baja' };
  if (enMarcha && v < 13.2 * k) return { nivel: 'alerta', texto: 'No está cargando' };
  if (!enMarcha && v < 12.2 * k) return { nivel: 'alerta', texto: 'Batería débil' };
  if (v > 15 * k) return { nivel: 'alerta', texto: 'Sobrevoltaje' };
  return { nivel: 'ok', texto: enMarcha ? 'Cargando' : 'Normal' };
}

/** °C desde los que la temperatura del motor es crítica */
export const TEMP_CRITICA = 105;

export function nivelTemp(t?: number): Nivel {
  if (t === undefined) return 'neutro';
  if (t >= TEMP_CRITICA) return 'critico';
  if (t >= 98) return 'alerta';
  return 'ok';
}

export function calidadGps(hdop?: number): string {
  if (hdop === undefined) return '';
  if (hdop <= 1) return 'Excelente';
  if (hdop <= 2) return 'Buena';
  if (hdop <= 5) return 'Moderada';
  return 'Baja';
}

export const fmt = (n: number | undefined, dec = 0) =>
  n === undefined ? '—' : n.toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Horas decimales → "91 h 52 min" */
export function fmtHoras(h?: number) {
  if (h === undefined) return '—';
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${hh.toLocaleString('es-PE')} h ${mm} min`;
}

/* ------------------------------------------------------------------ */
/* Datos crudos: TODAS las claves de attributes con su nombre          */
/* ------------------------------------------------------------------ */

const ETIQUETAS: Record<string, { nombre: string; unidad?: string; escala?: number }> = {
  ignition: { nombre: 'Contacto (ignición)' },
  motion: { nombre: 'En movimiento' },
  io81: { nombre: 'Velocidad del vehículo (CAN)', unidad: 'km/h' },
  io82: { nombre: 'Pedal del acelerador', unidad: '%' },
  io83: { nombre: 'Combustible consumido total', unidad: 'L', escala: 0.1 },
  io84: { nombre: 'Combustible en tanque', unidad: 'L', escala: 0.1 },
  io85: { nombre: 'RPM del motor', unidad: 'rpm' },
  io87: { nombre: 'Odómetro del tablero', unidad: 'km', escala: 0.001 },
  io89: { nombre: 'Nivel de combustible', unidad: '%' },
  io90: { nombre: 'Estado de puertas (bits)' },
  io100: { nombre: 'Programa CAN (modelo de vehículo)' },
  io102: { nombre: 'Horas de motor (ECU)', unidad: 'min' },
  io103: { nombre: 'Horas de motor contadas', unidad: 'min' },
  io105: { nombre: 'Kilometraje contado por CAN', unidad: 'km', escala: 0.001 },
  io107: { nombre: 'Combustible consumido contado', unidad: 'L', escala: 0.1 },
  io110: { nombre: 'Consumo instantáneo', unidad: 'L/h', escala: 0.1 },
  io115: { nombre: 'Temperatura del motor', unidad: '°C', escala: 0.1 },
  io68: { nombre: 'Corriente de batería interna', unidad: 'mA' },
  io69: { nombre: 'Estado GNSS (0 apag., 1 señal, 2 sin señal, 3 reposo)' },
  io200: { nombre: 'Modo de reposo (0 = activo)' },
  power: { nombre: 'Voltaje del vehículo', unidad: 'V' },
  battery: { nombre: 'Batería interna del GPS', unidad: 'V' },
  rssi: { nombre: 'Señal celular (0-5)' },
  operator: { nombre: 'Operadora (MCC-MNC)' },
  sat: { nombre: 'Satélites' },
  hdop: { nombre: 'HDOP (precisión horizontal)' },
  pdop: { nombre: 'PDOP (precisión de posición)' },
  odometer: { nombre: 'Odómetro del equipo GPS', unidad: 'km', escala: 0.001 },
  totalDistance: { nombre: 'Distancia total (Traccar)', unidad: 'km', escala: 0.001 },
  distance: { nombre: 'Distancia desde el reporte anterior', unidad: 'm' },
  hours: { nombre: 'Horas de motor (Traccar)', unidad: 'h', escala: 1 / 3_600_000 },
  event: { nombre: 'IO que generó el reporte (0 = periódico)' },
  priority: { nombre: 'Prioridad (0 baja, 1 alta, 2 pánico)' },
  driverUniqueId: { nombre: 'Llave iButton del conductor' },
};

export interface AtributoCrudo {
  clave: string;
  nombre: string;
  valor: string;
  crudo: string;
  conocido: boolean;
}

export function listarAtributos(a: TelAttrs): AtributoCrudo[] {
  return Object.keys(a)
    .sort((x, y) => {
      const kx = ETIQUETAS[x] ? 0 : 1;
      const ky = ETIQUETAS[y] ? 0 : 1;
      return kx - ky || x.localeCompare(y, 'es', { numeric: true });
    })
    .map((clave) => {
      const v = a[clave];
      const crudo = typeof v === 'object' ? JSON.stringify(v) : String(v);
      const et = ETIQUETAS[clave];
      let valor = crudo;
      if (typeof v === 'boolean') valor = v ? 'Sí' : 'No';
      // Códigos y conteos sin unidad (operadora, evento, estados) se muestran tal cual, sin separador de miles
      else if (typeof v === 'number' && et && (et.unidad || et.escala)) {
        const n = et.escala ? v * et.escala : v;
        const dec = et.escala && et.escala < 1 ? 1 : Number.isInteger(n) ? 0 : 2;
        valor = `${fmt(n, dec)}${et.unidad ? ` ${et.unidad}` : ''}`;
      }
      return { clave, nombre: et?.nombre ?? 'Dato sin catalogar', valor, crudo, conocido: !!et };
    });
}

/**
 * Claves que ya tienen su lugar en las tarjetas del panel; el resto va a "Otros datos".
 * odometer, totalDistance, io105 y distance están a propósito: se omiten porque el odómetro
 * que vale es el del tablero (io87).
 */
export const CLAVES_EN_TARJETAS = new Set([
  'ignition', 'motion', 'io81', 'io82', 'io83', 'io84', 'io85', 'io87', 'io89', 'io90',
  'io102', 'io103', 'io105', 'io107', 'io110', 'io115', 'io68', 'io69', 'io200',
  'power', 'battery', 'rssi', 'operator', 'sat', 'hdop', 'pdop',
  'odometer', 'totalDistance', 'distance', 'hours', 'event', 'priority', 'driverUniqueId',
]);
