'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { AlertCircle, BarChart3, ChevronDown, Clock, ExternalLink, Gauge, ListChecks, MapPin } from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import { getTraccarServerForUrl } from '@/app/trackvelnew/geocercas/traccarApi';
import { ChartCard, FilterField, Preset, PRESETS, presetRange, useSlot, useUnidadesTelemetria } from '../graficos/compartido';
import { fetchKilometers } from '../graficos/data';
import { formatDateTime, TimeRange } from '../graficos/options';
import {
  Categoria,
  CATEGORIAS,
  COLOR_CATEGORIA,
  detalleEvento,
  DIAS_CON_POSICION,
  EventoUnidad,
  etiquetaDe,
  obtenerEventos,
  obtenerNombresGeocercas,
  obtenerPosiciones,
  opcionDe,
  OPCIONES_TIPO,
  PosicionEvento,
  TIPOS_CONDUCCION,
  TraccarSinCredenciales,
  tramos,
  tramosSinConexion,
  UnidadNoEnTraccar,
} from '../eventos/eventosApi';
import TipoEventoSelect from '../eventos/TipoEventoSelect';

const MAX_DIAS = 31;
const FONT = "'IBM Plex Sans', 'Segoe UI', sans-serif";

interface Resultado {
  eventos: EventoUnidad[];
  /** km recorridos en el rango (para eventos cada 100 km); null si no se pudo saber */
  km: number | null;
}
const VACIO: Resultado = { eventos: [], km: null };

type CategoriaTabla = Categoria | 'todas';

// Lo que agrupa cada tarjeta: al hacer clic se filtra por esos tipos
const TARJETA_ENCENDIDOS = ['ignitionOn', 'ignitionOff'];
const TARJETA_PARADAS = ['deviceMoving', 'deviceStopped'];
const TARJETA_CONEXION = ['deviceOnline', 'deviceOffline', 'deviceUnknown', 'deviceInactive'];

const formatHoras = (ms: number) => {
  const min = Math.round(ms / 60000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
};

export default function Eventos() {
  const { data: session } = useSession();
  const { baseUrl } = useApi();
  const username = session?.user?.username ?? '';
  const traccarUrl = useMemo(() => getTraccarServerForUrl(baseUrl), [baseUrl]);

  const { units, status: unitsStatus } = useUnidadesTelemetria(baseUrl, username);
  const initial = useMemo(() => presetRange('hoy'), []);
  const [unit, setUnit] = useState('');
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [activePreset, setActivePreset] = useState<Preset | null>('hoy');
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState<{ unit: string; range: TimeRange } | null>(null);

  const [resultado, setResultado] = useSlot<Resultado>(VACIO);
  const [errorMsg, setErrorMsg] = useState('');
  const [posiciones, setPosiciones] = useState<Map<number, PosicionEvento>>(new Map());
  const [cargandoPos, setCargandoPos] = useState(false);
  const [geocercas, setGeocercas] = useState<Map<number, string>>(new Map());
  const [categoriaTabla, setCategoriaTabla] = useState<CategoriaTabla>('todas');
  /** Tipos de evento elegidos; vacío = todos. Se aplica al instante, sin volver a consultar */
  const [tipos, setTipos] = useState<Set<string>>(new Set());

  useEffect(() => {
    setUnit((u) => u || units[0] || '');
  }, [units]);

  const matchedUnit = useMemo(() => units.find((u) => u.toLowerCase() === unit.trim().toLowerCase()) ?? '', [units, unit]);

  const handleGenerate = useCallback(() => {
    setFormError('');
    if (!matchedUnit) return setFormError('Selecciona una unidad de la lista');
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return setFormError('La fecha "Hasta" debe ser posterior a "Desde"');
    if (e - s > MAX_DIAS * 86400000) return setFormError(`El límite de fechas es de ${MAX_DIAS} días`);

    setQuery({ unit: matchedUnit, range: { min: s, max: e } });
    setResultado({ status: 'loading', data: VACIO });
    setErrorMsg('');
    setPosiciones(new Map());
    setGeocercas(new Map());

    const kmPromise =
      baseUrl && username
        ? fetchKilometers(baseUrl, start, end, username)
            .then((l) => l.find((k) => k.deviceId.toLowerCase() === matchedUnit.toLowerCase())?.km ?? null)
            .catch(() => null)
        : Promise.resolve(null);

    Promise.all([obtenerEventos(traccarUrl, matchedUnit, start, end), kmPromise])
      .then(([eventos, km]) => {
        setResultado({ status: 'ready', data: { eventos, km } });
        // La tabla abre en conducción si hubo eventos de conducción (los de movimiento son muchos y tapan lo importante)
        setCategoriaTabla(!tipos.size && eventos.some((x) => x.categoria === 'conduccion') ? 'conduccion' : 'todas');

        setCargandoPos(true);
        obtenerPosiciones(traccarUrl, eventos)
          .then(setPosiciones)
          .finally(() => setCargandoPos(false));
        if (eventos.some((x) => x.geofenceId)) obtenerNombresGeocercas(traccarUrl).then(setGeocercas);
      })
      .catch((err) => {
        setErrorMsg(
          err instanceof UnidadNoEnTraccar || err instanceof TraccarSinCredenciales
            ? err.message
            : err?.response?.status === 401
              ? 'Credenciales de Traccar inválidas'
              : '',
        );
        setResultado({ status: 'error', data: VACIO });
      });
  }, [matchedUnit, start, end, baseUrl, username, traccarUrl, tipos, setResultado]);

  const applyPreset = (preset: Preset) => {
    const r = presetRange(preset);
    setStart(r.start);
    setEnd(r.end);
    setActivePreset(preset);
  };

  /* ---------------- Derivados ---------------- */

  const { eventos, km } = resultado.data;
  const range = query?.range;

  const eventosFiltrados = useMemo(() => (tipos.size ? eventos.filter((e) => tipos.has(opcionDe(e))) : eventos), [eventos, tipos]);

  const opciones = OPCIONES_TIPO;
  const conteoOpciones = useMemo(() => {
    const c = new Map<string, number>();
    eventos.forEach((e) => c.set(opcionDe(e), (c.get(opcionDe(e)) ?? 0) + 1));
    return c;
  }, [eventos]);

  const cambiarTipos = (s: Set<string>) => {
    setTipos(s);
    setCategoriaTabla('todas');
  };
  /** Tarjeta: filtra por sus tipos; otro clic vuelve a todos */
  const elegirTarjeta = (claves: string[]) =>
    cambiarTipos(tipos.size === claves.length && claves.every((c) => tipos.has(c)) ? new Set() : new Set(claves));
  const tarjetaActiva = (claves: string[]) => tipos.size === claves.length && claves.every((c) => tipos.has(c));
  const tarjetaFuera = (claves: string[]) => tipos.size > 0 && !claves.some((c) => tipos.has(c));

  const contexto = useMemo(() => {
    if (!range) return null;
    const r = { start: range.min, end: range.max };
    return {
      movimiento: tramos(eventos, 'deviceMoving', 'deviceStopped', r),
      sinConexion: tramosSinConexion(eventos, r),
    };
  }, [eventos, range]);

  const conteo = useMemo(() => {
    const c = new Map<string, number>();
    eventos.forEach((e) => c.set(e.clave, (c.get(e.clave) ?? 0) + 1));
    return c;
  }, [eventos]);

  const resumen = useMemo(() => {
    if (!contexto) return null;
    const conduccion = eventos.filter((e) => e.categoria === 'conduccion').length;
    const msMov = contexto.movimiento.reduce((a, t) => a + (t.end - t.start), 0);
    const msSinConexion = contexto.sinConexion.reduce((a, t) => a + (t.end - t.start), 0);
    const horas = Array(24).fill(0) as number[];
    eventos.filter((e) => e.categoria === 'conduccion').forEach((e) => horas[new Date(e.t).getHours()]++);
    const max = Math.max(...horas);
    const horaPico = max > 0 ? horas.indexOf(max) : null;
    return {
      conduccion,
      cada100: km && km >= 1 ? (conduccion * 100) / km : null,
      msMov,
      msSinConexion,
      horaPico,
      maxHora: max,
    };
  }, [eventos, contexto, km]);

  const visibles = useMemo(
    () =>
      eventosFiltrados
        .filter((e) => categoriaTabla === 'todas' || e.categoria === categoriaTabla)
        .slice()
        .reverse(),
    [eventosFiltrados, categoriaTabla],
  );

  const porCategoria = useMemo(() => {
    const c: Record<Categoria, number> = { conduccion: 0, operacion: 0, equipo: 0 };
    eventosFiltrados.forEach((e) => c[e.categoria]++);
    return c;
  }, [eventosFiltrados]);

  const limitePosiciones = Date.now() - DIAS_CON_POSICION * 86400000;

  return (
    <div className="flex flex-col gap-3" style={{ fontFamily: FONT }}>
      {/* Filtros */}
      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
          <FilterField label="Unidad">
            <div className="relative flex items-center">
              <select
                value={matchedUnit}
                onChange={(e) => setUnit(e.target.value)}
                disabled={!units.length}
                className="h-full min-w-[140px] cursor-pointer appearance-none bg-transparent pl-2.5 pr-7 text-[12.5px] font-semibold uppercase text-slate-900 outline-none disabled:cursor-default disabled:text-slate-400"
              >
                {!units.length && <option value="">{unitsStatus === 'loading' ? 'Cargando…' : 'Sin unidades'}</option>}
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u.toUpperCase()}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-1.5 text-slate-500" />
            </div>
          </FilterField>

          <FilterField label="Desde">
            <input
              type="datetime-local"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setActivePreset(null);
              }}
              className="h-full bg-transparent px-2 text-[12.5px] text-slate-900 outline-none"
            />
          </FilterField>
          <FilterField label="Hasta">
            <input
              type="datetime-local"
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setActivePreset(null);
              }}
              className="h-full bg-transparent px-2 text-[12.5px] text-slate-900 outline-none"
            />
          </FilterField>

          <div className="flex h-8 items-center gap-0.5 rounded-md bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200">
            {PRESETS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`h-full whitespace-nowrap rounded-[4px] px-2.5 text-[12px] font-semibold transition-colors ${
                  activePreset === key ? 'bg-white text-[#113EB9] shadow-sm' : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <TipoEventoSelect
            opciones={opciones}
            seleccion={tipos}
            onChange={cambiarTipos}
            conteo={resultado.status === 'ready' ? conteoOpciones : undefined}
          />

          <button
            type="button"
            onClick={handleGenerate}
            disabled={!units.length || resultado.status === 'loading'}
            className="ml-auto flex h-8 items-center gap-1.5 rounded-md bg-[#FB7B0F] px-3.5 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#e56d09] disabled:opacity-50"
          >
            <BarChart3 size={15} />
            Generar
          </button>
        </div>
        {formError && (
          <div className="flex items-center gap-1.5 border-t border-red-200 bg-red-50 px-4 py-1.5 text-[12.5px] font-medium text-red-700">
            <AlertCircle size={14} />
            {formError}
          </div>
        )}
      </section>

      {!range ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-16 text-center text-slate-500 shadow-sm">
          <Gauge size={40} className="text-slate-300" />
          {unitsStatus === 'ready' && !units.length ? (
            <p className="text-[15px] font-semibold text-slate-600">No hay unidades con telemetría en esta cuenta</p>
          ) : (
            <>
              <p className="text-[15px] font-semibold text-slate-600">Elige una unidad con telemetría y un rango de fechas</p>
              <p className="text-[13px]">
                Verás las frenadas, aceleraciones, giros y excesos de velocidad, junto con los encendidos, paradas y alarmas del equipo.
              </p>
            </>
          )}
        </div>
      ) : resultado.status !== 'ready' ? (
        <ChartCard
          title="Eventos"
          icon={<ListChecks size={16} />}
          status={resultado.status}
          empty={false}
          errorText={errorMsg || undefined}
          placeholderHeight={220}
        >
          <span />
        </ChartCard>
      ) : (
        <>
          {/* Tarjetas: conducción (naranja) y operación / equipo (azul / gris). Clic = filtra por ese tipo */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
            {TIPOS_CONDUCCION.map((clave) => {
              const n = conteo.get(clave) ?? 0;
              return (
                <TarjetaEvento
                  key={clave}
                  label={etiquetaDe(clave)}
                  valor={String(n)}
                  pie={km && km >= 1 ? `${((n * 100) / km).toFixed(1)} cada 100 km` : n ? 'eventos' : 'sin eventos'}
                  color={COLOR_CATEGORIA.conduccion}
                  activo={tarjetaActiva([clave])}
                  fuera={tarjetaFuera([clave])}
                  apagado={!n}
                  onClick={() => elegirTarjeta([clave])}
                />
              );
            })}
            <TarjetaEvento
              label="Encendidos"
              valor={String(conteo.get('ignitionOn') ?? 0)}
              pie={`${conteo.get('ignitionOff') ?? 0} apagados`}
              color={COLOR_CATEGORIA.operacion}
              activo={tarjetaActiva(TARJETA_ENCENDIDOS)}
              fuera={tarjetaFuera(TARJETA_ENCENDIDOS)}
              apagado={!conteo.get('ignitionOn') && !conteo.get('ignitionOff')}
              onClick={() => elegirTarjeta(TARJETA_ENCENDIDOS)}
            />
            <TarjetaEvento
              label="Paradas"
              valor={String(conteo.get('deviceStopped') ?? 0)}
              pie={resumen ? `${formatHoras(resumen.msMov)} en movimiento` : ''}
              color={COLOR_CATEGORIA.operacion}
              activo={tarjetaActiva(TARJETA_PARADAS)}
              fuera={tarjetaFuera(TARJETA_PARADAS)}
              apagado={!conteo.get('deviceStopped')}
              onClick={() => elegirTarjeta(TARJETA_PARADAS)}
            />
            <TarjetaEvento
              label="Kilómetros"
              valor={km !== null ? km.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—'}
              pie="en el periodo"
              color={COLOR_CATEGORIA.equipo}
              activo={false}
              fuera={false}
              apagado={false}
            />
            <TarjetaEvento
              label="Sin conexión"
              valor={String((conteo.get('deviceOffline') ?? 0) + (conteo.get('deviceUnknown') ?? 0))}
              pie={resumen && resumen.msSinConexion ? `${formatHoras(resumen.msSinConexion)} sin reportar` : 'veces'}
              color={COLOR_CATEGORIA.equipo}
              activo={tarjetaActiva(TARJETA_CONEXION)}
              fuera={tarjetaFuera(TARJETA_CONEXION)}
              apagado={!TARJETA_CONEXION.some((c) => conteo.get(c))}
              onClick={() => elegirTarjeta(TARJETA_CONEXION)}
            />
          </div>

          {resumen && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-[12.5px] text-slate-600 shadow-sm">
              <span>
                <b className="text-slate-900">{resumen.conduccion}</b> eventos de conducción
                {resumen.cada100 !== null && (
                  <>
                    {' '}
                    · <b className="text-[#c2410c]">{resumen.cada100.toFixed(1)} cada 100 km</b>
                  </>
                )}
              </span>
              {resumen.horaPico !== null && (
                <span className="flex items-center gap-1">
                  <Clock size={13} className="text-slate-400" />
                  Hora con más eventos:{' '}
                  <b className="text-slate-900">
                    {String(resumen.horaPico).padStart(2, '0')}:00 – {String((resumen.horaPico + 1) % 24).padStart(2, '0')}:00
                  </b>{' '}
                  ({resumen.maxHora})
                </span>
              )}
            </p>
          )}

          {/* Detalle */}
          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#113EB9]/10 text-[#113EB9]">
                  <ListChecks size={16} />
                </span>
                <div className="flex flex-col">
                  <h2 className="text-[13.5px] font-bold uppercase tracking-wide text-slate-900">Detalle de eventos</h2>
                  <span className="text-[11px] leading-tight text-slate-500">
                    {visibles.length} de {eventos.length} eventos{tipos.size ? ' (con el filtro de tipos)' : ''} · del más reciente al más antiguo
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex h-7 items-center gap-0.5 rounded-md bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200">
                  {([['todas', 'Todos', eventosFiltrados.length], ...CATEGORIAS.map((c) => [c.id, c.label, porCategoria[c.id]])] as [CategoriaTabla, string, number][]).map(
                    ([id, label, n]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCategoriaTabla(id)}
                        className={`h-full whitespace-nowrap rounded-[4px] px-2.5 text-[11.5px] font-semibold transition-colors ${
                          categoriaTabla === id
                            ? 'bg-white text-[#113EB9] shadow-sm'
                            : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                        }`}
                      >
                        {label} <span className="font-normal text-slate-400">{n}</span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full min-w-[820px] text-left text-[12.5px]">
                <thead className="sticky top-0 z-[1] bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-bold">Fecha y hora</th>
                    <th className="px-2 py-2 font-bold">Evento</th>
                    <th className="px-2 py-2 font-bold">Detalle</th>
                    <th className="px-4 py-2 font-bold" title={`Traccar solo guarda la ubicación de los últimos ${DIAS_CON_POSICION} días`}>
                      Ubicación
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibles.map((e) => {
                    const pos = posiciones.get(e.positionId);
                    const detalle = detalleEvento(e, pos, geocercas);
                    return (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-4 py-2 tabular-nums text-slate-600">{formatDateTime(e.t)}</td>
                        <td className="px-2 py-2">
                          <span className="flex items-center gap-1.5 whitespace-nowrap font-semibold text-slate-800">
                            <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: COLOR_CATEGORIA[e.categoria] }} />
                            {e.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-700">{detalle.length ? detalle.join(' · ') : '—'}</td>
                        <td className="px-4 py-2 text-slate-500">
                          {pos && Number.isFinite(pos.lat) ? (
                            <a
                              href={`https://www.google.com/maps?q=${pos.lat},${pos.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group flex items-center gap-1 hover:text-[#113EB9]"
                              title="Ver en el mapa"
                            >
                              <MapPin size={12} className="flex-shrink-0" />
                              <span className="line-clamp-1">{pos.direccion ?? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`}</span>
                              <ExternalLink size={11} className="flex-shrink-0 opacity-0 group-hover:opacity-100" />
                            </a>
                          ) : !e.positionId ? (
                            <span className="text-slate-300">—</span>
                          ) : e.t < limitePosiciones ? (
                            <span className="text-slate-400" title={`Traccar solo guarda la ubicación de los últimos ${DIAS_CON_POSICION} días`}>
                              No disponible
                            </span>
                          ) : cargandoPos ? (
                            <span className="text-slate-400">Cargando…</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                        Sin eventos
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function TarjetaEvento({
  label,
  valor,
  pie,
  color,
  activo,
  fuera,
  apagado,
  onClick,
}: {
  label: string;
  valor: string;
  pie: string;
  color: string;
  activo: boolean;
  /** Fuera del filtro de tipos: se atenúa */
  fuera: boolean;
  apagado: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick || apagado}
      title={onClick && !apagado ? (activo ? 'Ver todos los eventos' : 'Filtrar por este evento') : undefined}
      className={`flex min-w-0 flex-col rounded-lg border bg-white px-3 py-2.5 text-left shadow-sm transition-all disabled:cursor-default ${
        activo ? 'border-transparent ring-2' : 'border-slate-200 enabled:hover:border-slate-300'
      } ${fuera ? 'opacity-45' : ''}`}
      style={activo ? ({ '--tw-ring-color': color } as React.CSSProperties) : undefined}
    >
      <span className="flex items-center gap-1.5 truncate text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
        <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </span>
      <span className={`mt-0.5 text-[22px] font-bold leading-tight tabular-nums ${apagado ? 'text-slate-300' : 'text-slate-900'}`}>{valor}</span>
      <span className="truncate text-[11px] text-slate-500">{pie}</span>
    </button>
  );
}
