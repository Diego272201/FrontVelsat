'use client';

import { useMemo } from 'react';
import axios from 'axios';
import { useSession } from 'next-auth/react';
import { useApi } from '@/context/ApiContext';
import { getDeviceListUrlSelect } from '@/app/components/urlsApi/urlApi';
import {
  Paradero,
  PosicionConductor,
  Ruta,
  Servicio,
  EstadoServicio,
  NuevoServicioForm,
  ConfigPlantillas,
  Notificacion,
  NotificacionTipo,
  FiltroNotificaciones,
  EstadoNotificacion,
  Plantilla,
  PlantillaForm,
  SIN_GRUPO,
  Sentido,
  SeguimientoParadero,
} from './types';
import type { ReporteServiciosApi } from './reportes/types';
import { isoToDdMmYyyy } from './utils';

// Capa de acceso a api/servicios-rutas/{accountId}/... (backend). La cuenta va en la URL
// (el usuario de la sesión) y por ahora la API no exige token.

interface RutaApi {
  id: number;
  codigo: string;
  nombre: string;
  grupo?: string | null;
  sentido?: Sentido | null;
  descripcion?: string | null;
  distanciaKm?: number | null;
  activo: boolean;
  cantidadParaderos?: number | null;
  duracionMin?: number | null;
  paraderos?: Paradero[] | null;
  trazado?: [number, number][] | null;
}

interface ServicioApi {
  id: number;
  deviceID: string;
  rutaId: number;
  rutaCodigo?: string | null;
  rutaNombre?: string | null;
  rutaSentido?: Sentido | null;
  fechaSalida?: string | null;
  horaSalida?: string | null;
  conductorNombre: string;
  conductorBrevete: string;
  conductorCelular: string;
  estado: EstadoServicio;
  paraderosCompletados?: number | null;
  totalParaderos?: number | null;
}

interface PlantillaApi {
  id: number;
  rutaId: number;
  rutaCodigo?: string | null;
  rutaNombre?: string | null;
  rutaGrupo?: string | null;
  horaSalida?: string | null;
  deviceID?: string | null;
  conductorNombre?: string | null;
  conductorBrevete?: string | null;
  conductorCelular?: string | null;
  dias?: number[] | null;
  activo: boolean;
  completa?: boolean;
}

export interface ParaderoGuardar {
  id?: number;
  nombre: string;
  latitud: number;
  longitud: number;
  radioMetros: number;
  minutosDesdeAnterior: number;
}

export interface RutaGuardar {
  codigo: string;
  nombre: string;
  grupo: string;
  sentido: Sentido;
  descripcion: string | null;
  distanciaKm: number | null;
  paraderos: ParaderoGuardar[];
  /**
   * Línea del recorrido [lat, lng]. undefined = no se toca (el backend conserva la actual);
   * lista vacía = borrar el trazado.
   */
  trazado?: [number, number][];
}

const aRuta = (r: RutaApi): Ruta => ({
  id: r.id,
  codigo: r.codigo,
  nombre: r.nombre,
  grupo: r.grupo?.trim() ? r.grupo : SIN_GRUPO,
  sentido: r.sentido === 'REGRESO' ? 'REGRESO' : 'IDA',
  descripcion: r.descripcion ?? null,
  distanciaKm: r.distanciaKm ?? null,
  activo: r.activo,
  paraderos: r.paraderos ?? [],
  trazado: r.trazado ?? null,
  cantidadParaderos: r.cantidadParaderos ?? r.paraderos?.length ?? 0,
  duracionMin:
    r.duracionMin ?? r.paraderos?.[r.paraderos.length - 1]?.minutosAcumulados ?? 0,
});

const aServicio = (s: ServicioApi): Servicio => ({
  id: s.id,
  deviceID: s.deviceID,
  rutaId: s.rutaId,
  rutaCodigo: s.rutaCodigo ?? '',
  rutaNombre: s.rutaNombre ?? '',
  rutaSentido: s.rutaSentido === 'REGRESO' ? 'REGRESO' : 'IDA',
  fechaSalida: s.fechaSalida ?? '',
  horaSalida: s.horaSalida ?? '',
  conductorNombre: s.conductorNombre,
  conductorBrevete: s.conductorBrevete,
  conductorCelular: s.conductorCelular,
  estado: s.estado,
  paraderosCompletados: s.paraderosCompletados ?? 0,
  totalParaderos: s.totalParaderos ?? 0,
});

const aPlantilla = (p: PlantillaApi): Plantilla => ({
  id: p.id,
  rutaId: p.rutaId,
  rutaCodigo: p.rutaCodigo ?? '',
  rutaNombre: p.rutaNombre ?? '',
  rutaGrupo: p.rutaGrupo?.trim() ? p.rutaGrupo : SIN_GRUPO,
  hora: p.horaSalida ?? '',
  deviceID: p.deviceID ?? '',
  conductorNombre: p.conductorNombre ?? '',
  conductorBrevete: p.conductorBrevete ?? '',
  conductorCelular: p.conductorCelular ?? '',
  dias: p.dias ?? [],
  activo: p.activo,
  completa: p.completa ?? false,
});

const cuerpoPlantilla = (form: PlantillaForm) => ({
  rutaId: form.rutaId,
  horaSalida: form.hora || null,
  deviceID: form.deviceID || null,
  // El conductor se identifica solo por el brevete; nombre y celular los resuelve el backend.
  conductorBrevete: form.conductorBrevete.trim() || null,
  dias: form.dias,
  activo: form.activo,
});

/** Saca el mensaje de error que devuelve el backend ({ message }) o uno genérico. */
export function mensajeError(error: unknown, porDefecto = 'Ocurrió un error'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; title?: string } | undefined;
    return data?.message || data?.title || error.message || porDefecto;
  }
  return error instanceof Error ? error.message : porDefecto;
}

// Usuarios que visualizan la cuenta de otro (p. ej. 'rep' ve todo lo de movilbus).
const CUENTA_VISUALIZADA: Record<string, string> = {
  rep: 'movilbus',
};

export function resolverCuenta(username: string): string {
  return CUENTA_VISUALIZADA[username.trim().toLowerCase()] ?? username;
}

export function useServiciosRutasApi() {
  const { baseUrl } = useApi();
  const { data: session } = useSession();
  const username = (session?.user?.username as string | undefined) ?? '';
  const cuentaId = resolverCuenta(username);

  // Solo se puede llamar cuando ya hay URL de servidor y usuario (la cuenta de la URL).
  const listo = Boolean(baseUrl && username);

  return useMemo(() => {
    const raiz = `${baseUrl}/api/servicios-rutas/${encodeURIComponent(cuentaId)}`;

    return {
      listo,
      cuenta: cuentaId,

      // ---- Rutas ----
      async getRutas(incluirInactivas = false): Promise<Ruta[]> {
        const { data } = await axios.get<RutaApi[]>(`${raiz}/rutas`, {
          params: { incluirInactivas },
        });
        return data.map(aRuta);
      },

      async getRuta(id: number): Promise<Ruta> {
        const { data } = await axios.get<RutaApi>(`${raiz}/rutas/${id}`);
        return aRuta(data);
      },

      async crearRuta(ruta: RutaGuardar): Promise<void> {
        await axios.post(`${raiz}/rutas`, cuerpoRuta(ruta));
      },

      async actualizarRuta(id: number, ruta: RutaGuardar): Promise<void> {
        await axios.put(`${raiz}/rutas/${id}`, cuerpoRuta(ruta));
      },

      async setRutaActiva(id: number, activo: boolean): Promise<void> {
        await axios.patch(`${raiz}/rutas/${id}/activo`, { activo });
      },

      // ---- Servicios ----
      async getServicios(fechaIso: string): Promise<Servicio[]> {
        const fecha = isoToDdMmYyyy(fechaIso);
        const { data } = await axios.get<ServicioApi[]>(`${raiz}/servicios`, {
          params: { desde: fecha, hasta: fecha },
        });
        return data.map(aServicio);
      },

      // Detalle de un servicio: llegada / salida / estado real de cada paradero.
      async getSeguimiento(id: number): Promise<SeguimientoParadero[]> {
        const { data } = await axios.get<{ paraderos?: SeguimientoParadero[] | null }>(`${raiz}/servicios/${id}`);
        return data?.paraderos ?? [];
      },

      // Reporte por servicio: servicios del rango con sus paraderos y los totales, en una sola llamada.
      async getReporteServicios(desdeIso: string, hastaIso: string): Promise<ReporteServiciosApi> {
        const { data } = await axios.get<ReporteServiciosApi>(`${raiz}/reportes/servicios`, {
          params: { desde: isoToDdMmYyyy(desdeIso), hasta: isoToDdMmYyyy(hastaIso) },
        });
        return data;
      },

      // Tolerancia (± minutos) para considerar un paradero "a tiempo".
      async getTolerancia(): Promise<number> {
        const { data } = await axios.get<{ toleranciaMin?: number }>(`${raiz}/configuracion`);
        return data?.toleranciaMin ?? 5;
      },

      async setTolerancia(toleranciaMin: number): Promise<number> {
        const { data } = await axios.put<{ toleranciaMin?: number }>(`${raiz}/configuracion`, { toleranciaMin });
        return data?.toleranciaMin ?? toleranciaMin;
      },

      async crearServicio(form: NuevoServicioForm): Promise<void> {
        await axios.post(`${raiz}/servicios`, cuerpoServicio(form));
      },

      // Solo servicios PROGRAMADO; el backend regenera las horas esperadas por paradero.
      async actualizarServicio(id: number, form: NuevoServicioForm): Promise<void> {
        await axios.put(`${raiz}/servicios/${id}`, cuerpoServicio(form));
      },

      // PROGRAMADO o EN_CURSO: nueva fecha/hora de salida (las llegadas ya marcadas se conservan).
      async reprogramarServicio(
        id: number,
        datos: { fechaIso: string; hora: string; motivo: string },
      ): Promise<void> {
        await axios.patch(
          `${raiz}/servicios/${id}/reprogramar`,
          {
            fechaSalida: isoToDdMmYyyy(datos.fechaIso),
            horaSalida: datos.hora,
            motivo: datos.motivo.trim() || null,
          },
        );
      },

      // PROGRAMADO o EN_CURSO -> CANCELADO. Iniciar y finalizar los hace la app móvil.
      async cancelarServicio(id: number): Promise<void> {
        await axios.patch(`${raiz}/servicios/${id}/estado`, { estado: 'CANCELADO' });
      },

      // ---- Plantillas (servicios programados) ----
      async getPlantillas(): Promise<Plantilla[]> {
        const { data } = await axios.get<PlantillaApi[]>(`${raiz}/plantillas`);
        return data.map(aPlantilla);
      },

      async crearPlantilla(form: PlantillaForm): Promise<void> {
        await axios.post(`${raiz}/plantillas`, cuerpoPlantilla(form));
      },

      async actualizarPlantilla(id: number, form: PlantillaForm): Promise<void> {
        await axios.put(`${raiz}/plantillas/${id}`, cuerpoPlantilla(form));
      },

      // Cada cuántos minutos el backend revisa y crea los servicios programadas.
      async getConfigPlantillas(): Promise<ConfigPlantillas> {
        const { data } = await axios.get<{ horaGeneracion?: string }>(`${raiz}/plantillas/configuracion`);
        return { horaGeneracion: data?.horaGeneracion ?? '18:00' };
      },

      async setConfigPlantillas(config: ConfigPlantillas): Promise<ConfigPlantillas> {
        const { data } = await axios.put<{ horaGeneracion?: string }>(`${raiz}/plantillas/configuracion`, config);
        return { horaGeneracion: data?.horaGeneracion ?? config.horaGeneracion };
      },

      // ---- Notificaciones del conductor ----
      async getNotificacionTipos(soloActivos = false): Promise<NotificacionTipo[]> {
        const { data } = await axios.get<NotificacionTipo[]>(`${raiz}/notificaciones/tipos`, { params: { soloActivos } });
        return data;
      },

      async guardarNotificacionTipo(tipo: Omit<NotificacionTipo, 'id'>, id?: number): Promise<void> {
        if (id) await axios.put(`${raiz}/notificaciones/tipos/${id}`, tipo);
        else await axios.post(`${raiz}/notificaciones/tipos`, tipo);
      },

      async eliminarNotificacionTipo(id: number): Promise<void> {
        await axios.delete(`${raiz}/notificaciones/tipos/${id}`);
      },

      async getNotificaciones(filtro: FiltroNotificaciones = {}, limite = 200): Promise<Notificacion[]> {
        const { data } = await axios.get<Notificacion[]>(`${raiz}/notificaciones`, {
          params: {
            desde: filtro.desde || undefined,
            hasta: filtro.hasta || undefined,
            estado: filtro.estado || undefined,
            tipo: filtro.tipo || undefined,
            soloNoLeidas: filtro.soloNoLeidas || undefined,
            limite,
          },
        });
        return data;
      },

      async getCantidadNoLeidas(): Promise<number> {
        const { data } = await axios.get<{ cantidad: number }>(`${raiz}/notificaciones/no-leidas/cantidad`);
        return data?.cantidad ?? 0;
      },

      async marcarNotificacionLeida(id: number): Promise<void> {
        await axios.patch(`${raiz}/notificaciones/${id}/leida`);
      },

      async marcarTodasNotificacionesLeidas(): Promise<void> {
        await axios.patch(`${raiz}/notificaciones/leidas`);
      },

      async gestionarNotificacion(id: number, estado: EstadoNotificacion, respuesta: string): Promise<void> {
        await axios.patch(`${raiz}/notificaciones/${id}/gestion`, { estado, respuesta, usuario: username });
      },

      async eliminarPlantilla(id: number): Promise<void> {
        await axios.delete(`${raiz}/plantillas/${id}`);
      },

      // ---- Posiciones en vivo de los conductores ----
      async getPosiciones(): Promise<PosicionConductor[]> {
        const { data } = await axios.get<unknown>(`${raiz}/posiciones`);
        const lista = Array.isArray(data)
          ? data
          : Array.isArray((data as { data?: unknown })?.data)
            ? (data as { data: unknown[] }).data
            : [];
        return lista.map(aPosicion).filter((p): p is PosicionConductor => p !== null);
      },

      // ---- Unidades (placas de la cuenta) ----
      async getUnidades(): Promise<string[]> {
        const { data } = await axios.get<{ deviceId?: string }[]>(
          getDeviceListUrlSelect(baseUrl, cuentaId),
        );
        return (Array.isArray(data) ? data : [])
          .map((d) => d.deviceId ?? '')
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      },
    };
  }, [baseUrl, username, cuentaId, listo]);
}

function cuerpoServicio(form: NuevoServicioForm) {
  return {
    deviceID: form.deviceID,
    rutaId: form.rutaId,
    fechaSalida: isoToDdMmYyyy(form.fechaIso),
    horaSalida: form.hora,
    conductorNombre: form.conductorNombre.trim(),
    conductorBrevete: form.conductorBrevete.trim(),
    conductorCelular: form.conductorCelular.trim(),
  };
}

function cuerpoRuta(ruta: RutaGuardar) {
  return {
    codigo: ruta.codigo,
    nombre: ruta.nombre,
    // "Sin grupo" es solo una etiqueta del front: en la base va NULL.
    grupo: ruta.grupo === SIN_GRUPO ? null : ruta.grupo,
    sentido: ruta.sentido,
    descripcion: ruta.descripcion,
    distanciaKm: ruta.distanciaKm,
    paraderos: ruta.paraderos,
    // Sin la propiedad el backend conserva el trazado que ya tiene la ruta.
    ...(ruta.trazado !== undefined ? { trazado: ruta.trazado } : {}),
  };
}

// El formato de /posiciones todavía no está publicado: se aceptan los nombres de campo más comunes.
const primero = (o: Record<string, unknown>, claves: string[]): unknown =>
  claves.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== '');

const numero = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

export function aPosicion(item: unknown): PosicionConductor | null {
  if (!item || typeof item !== 'object') return null;
  const o = item as Record<string, unknown>;
  const lat = numero(primero(o, ['latitud', 'lat', 'latitude']));
  const lng = numero(primero(o, ['longitud', 'lng', 'lon', 'longitude']));
  if (lat === null || lng === null || (lat === 0 && lng === 0)) return null;
  const deviceID = (primero(o, ['deviceID', 'deviceId', 'placa', 'unidad']) as string | undefined) ?? null;
  const conductor =
    (primero(o, ['conductorNombre', 'conductor', 'nombreConductor', 'nombre']) as string | undefined) ?? null;
  const clave = String(primero(o, ['deviceID', 'deviceId', 'placa', 'conductorId', 'idConductor', 'id', 'conductorNombre', 'conductor']) ?? `${lat},${lng}`);
  const fecha = primero(o, ['fecha', 'fechaHora', 'timestamp', 'fechaGps', 'ultimaActualizacion']);
  return {
    clave,
    lat,
    lng,
    rumbo: numero(primero(o, ['rumbo', 'heading', 'course', 'direccion'])) ?? 0,
    deviceID: deviceID ? String(deviceID) : null,
    conductor: conductor ? String(conductor) : null,
    rutaId: numero(primero(o, ['rutaId', 'idRuta'])),
    velocidad: numero(primero(o, ['velocidad', 'speed'])),
    fecha: fecha ? String(fecha) : null,
  };
}
