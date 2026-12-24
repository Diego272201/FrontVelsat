/**
 * API Conductor Telemetría (guía "API Conductor Telemetría: guía de consumo").
 * CRUD de conductores con llave iButton. El backend guarda en BD y sincroniza con Traccar:
 * el front NO llama a Traccar. No requiere token.
 */

export const CONDUCTOR_TEL_URL = 'https://do.velsat.pe:2083/api/ConductorTelemetria';

/** Estado "A": conductor activo */
export const ESTADO_ACTIVO = 'A';

export interface ConductorTelemetria {
  id: number;
  nombres: string;
  apellidos: string;
  dni: string | null;
  telefono: string | null;
  estado: string | null;
  codusuario: string;
  codigoIbutton: string | null;
  traccarDriverId: number | null;
  traccarSync: boolean;
}

/** Cuerpo de POST y PUT. El PUT reemplaza TODOS los campos: siempre enviar el registro completo. */
export interface ConductorTelemetriaInput {
  nombres: string;
  apellidos: string;
  dni: string;
  telefono: string;
  /** Se conserva el del registro: el PUT reemplaza todos los campos */
  estado: string;
  codusuario: string;
  codigoIbutton: string;
}

export interface RespuestaGuardado {
  mensaje?: string;
  id?: number;
  traccarDriverId?: number | null;
  traccarSync?: boolean;
  /** Presente si la BD se guardó pero Traccar falló (no hay reintento automático) */
  errorTraccar?: string;
}

export class ConductorApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const MENSAJE_POR_STATUS: Record<number, string> = {
  400: 'Datos inválidos: revisa los campos obligatorios y el código iButton.',
  404: 'El conductor no existe o no es de telemetría.',
  409: 'El código iButton ya está asignado a otro conductor.',
  500: 'Error interno del servidor (base de datos).',
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    });
  } catch {
    throw new ConductorApiError(0, 'No se pudo conectar con el servidor.');
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    // El backend puede responder { mensaje }, { error } o un ValidationProblem de ASP.NET { title, errors }
    const validation =
      data?.errors && typeof data.errors === 'object'
        ? Object.values(data.errors as Record<string, string[]>).flat().join(' ')
        : '';
    const msg =
      data?.mensaje ||
      (res.status === 500 && data?.error ? `${MENSAJE_POR_STATUS[500]} ${data.error}` : '') ||
      data?.error ||
      validation ||
      MENSAJE_POR_STATUS[res.status] ||
      `Error ${res.status}`;
    throw new ConductorApiError(res.status, String(msg));
  }
  return data as T;
}

export const listarConductores = (codusuario: string) =>
  request<ConductorTelemetria[]>(`${CONDUCTOR_TEL_URL}?codusuario=${encodeURIComponent(codusuario)}`).then(
    (d) => (Array.isArray(d) ? d : []),
  );

export const obtenerConductor = (id: number) =>
  request<ConductorTelemetria>(`${CONDUCTOR_TEL_URL}/${id}`);

/**
 * Cuerpo que se envía: textos recortados, iButton normalizado y opcionales vacíos como null
 * (equivale a omitirlos; en el PUT un null en codigoIbutton quita la llave).
 */
function cuerpo(body: ConductorTelemetriaInput) {
  const opt = (v: string) => (v.trim() === '' ? null : v.trim());
  return JSON.stringify({
    nombres: body.nombres.trim(),
    apellidos: body.apellidos.trim(),
    dni: opt(body.dni),
    telefono: opt(body.telefono),
    estado: body.estado || ESTADO_ACTIVO,
    codusuario: body.codusuario,
    codigoIbutton: opt(normalizarIbutton(body.codigoIbutton)),
  });
}

export const crearConductor = (body: ConductorTelemetriaInput) =>
  request<RespuestaGuardado>(CONDUCTOR_TEL_URL, { method: 'POST', body: cuerpo(body) });

export const editarConductor = (id: number, body: ConductorTelemetriaInput) =>
  request<RespuestaGuardado>(`${CONDUCTOR_TEL_URL}/${id}`, { method: 'PUT', body: cuerpo(body) });

export const eliminarConductor = (id: number) =>
  request<RespuestaGuardado>(`${CONDUCTOR_TEL_URL}/${id}`, { method: 'DELETE' });

/* ---------------- iButton ---------------- */

/** Igual que el backend: quita espacios y pasa a mayúsculas */
export const normalizarIbutton = (v: string) => v.replace(/\s+/g, '').toUpperCase();

/** '' es válido (la llave es opcional); si viene, 16 caracteres hexadecimales */
export const ibuttonValido = (v: string) => v === '' || /^[0-9A-F]{16}$/.test(v);

/** "012BC5FB00000089" → "012B C5FB 0000 0089" (solo para mostrar) */
export const formatearIbutton = (v?: string | null) => (v ? v.replace(/(.{4})(?=.)/g, '$1 ') : '');

/** Registro completo para el PUT a partir de un conductor existente */
export const aInput = (c: ConductorTelemetria): ConductorTelemetriaInput => ({
  nombres: c.nombres ?? '',
  apellidos: c.apellidos ?? '',
  dni: c.dni ?? '',
  telefono: c.telefono ?? '',
  estado: c.estado ?? ESTADO_ACTIVO,
  codusuario: c.codusuario,
  codigoIbutton: c.codigoIbutton ?? '',
});
