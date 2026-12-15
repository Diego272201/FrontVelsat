'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  ChevronDown,
  FileText,
  Fuel,
  Gauge,
  MapPin,
  OctagonPause,
  Power,
  RotateCcw,
} from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import EChart, { TIME_GROUP } from './EChart';
import { ChartCard, FilterField, Preset, PRESETS, presetRange, Slot, useSlot, useUnidadesTelemetria } from './compartido';
import {
  EMPTY_FUEL,
  EMPTY_IGNITION,
  fetchFuel,
  fetchIgnition,
  fetchGeneral,
  fetchKilometers,
  FuelReport,
  IgnitionReport,
  ReportNotAvailableError,
  fetchRoute,
  fetchSpeed,
  fetchStops,
  GeneralPoint,
  KmItem,
  RoutePoint,
  SpeedPoint,
  StopItem,
} from './data';
import {
  formatMinutes,
  FUEL_CONSUMED_COLOR,
  FUEL_DROP_COLOR,
  FUEL_LEVEL_COLOR,
  FUEL_REFILL_COLOR,
  FUEL_RESERVE_PCT,
  fuelOption,
  formatSeconds,
  generalOption,
  IGNITION_COLORS,
  IGNITION_LABELS,
  ignitionOption,
  kilometersOption,
  navigatorOption,
  routeOption,
  SPEED_BANDS,
  speedOption,
  stopsOption,
  TimeRange,
  toGallons,
  Vista,
} from './options';

const MAX_DAYS = 11;
const FONT = "'IBM Plex Sans', 'Segoe UI', sans-serif";

// Tramo visible: al generar se ve todo el rango; los tramos cortos sirven para ver la velocidad minuto a minuto
type Ventana = '30m' | '1h' | '3h' | 'todo';
const VENTANAS: [Ventana, string, number][] = [
  ['30m', '30 min', 30],
  ['1h', '1 h', 60],
  ['3h', '3 h', 180],
  ['todo', 'Todo', 0],
];

const formatKm = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 1 });

export default function GraficosContent() {
  const { data: session } = useSession();
  const { baseUrl } = useApi();
  const username = session?.user?.username ?? '';

  const initial = useMemo(() => presetRange('hoy'), []);
  const [unit, setUnit] = useState('');
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [activePreset, setActivePreset] = useState<Preset | null>('hoy');
  const [limit, setLimit] = useState(100);
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState<{ unit: string; range: TimeRange } | null>(null);
  const [ventanaSel, setVentanaSel] = useState<Ventana>('todo');

  const [speed, setSpeed] = useSlot<SpeedPoint[]>([]);
  const [general, setGeneral] = useSlot<GeneralPoint[]>([]);
  const [route, setRoute] = useSlot<RoutePoint[]>([]);
  const [stops, setStops] = useSlot<StopItem[]>([]);
  const [kms, setKms] = useSlot<KmItem[]>([]);
  const [fuel, setFuel] = useSlot<FuelReport>(EMPTY_FUEL);
  const [ignition, setIgnition] = useSlot<IgnitionReport>(EMPTY_IGNITION);
  const [ignitionError, setIgnitionError] = useState('');

  const { units, status: unitsStatus } = useUnidadesTelemetria(baseUrl, username);
  // Al llegar la lista, se elige la primera unidad
  useEffect(() => {
    setUnit((u) => u || units[0] || '');
  }, [units]);

  const matchedUnit = useMemo(
    () => units.find((u) => u.toLowerCase() === unit.trim().toLowerCase()) ?? '',
    [units, unit],
  );

  const handleGenerate = useCallback(() => {
    setFormError('');
    if (!matchedUnit) {
      setFormError('Selecciona una unidad de la lista');
      return;
    }
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) {
      setFormError('La fecha "Hasta" debe ser posterior a "Desde"');
      return;
    }
    if (e - s > MAX_DAYS * 86400000) {
      setFormError(`El límite de fechas es de ${MAX_DAYS} días`);
      return;
    }
    if (!baseUrl || !username) {
      setFormError('No se encontró la sesión. Vuelve a iniciar sesión.');
      return;
    }

    setQuery({ unit: matchedUnit, range: { min: s, max: e } });
    setVentanaSel('todo');

    const run = <T,>(
      setter: React.Dispatch<React.SetStateAction<Slot<T>>>,
      empty: T,
      loader: () => Promise<T>,
    ) => {
      setter({ status: 'loading', data: empty });
      loader()
        .then((data) => setter({ status: 'ready', data }))
        .catch(() => setter({ status: 'error', data: empty }));
    };

    run(setSpeed, [], () => fetchSpeed(baseUrl, start, end, matchedUnit, username));
    run(setGeneral, [], () => fetchGeneral(baseUrl, start, end, matchedUnit, username));
    run(setRoute, [], () => fetchRoute(baseUrl, start, end, matchedUnit, username));
    run(setStops, [], () => fetchStops(baseUrl, start, end, matchedUnit, username));
    run(setFuel, EMPTY_FUEL, () => fetchFuel(baseUrl, start, end, matchedUnit, username));
    setIgnitionError('');
    run(setIgnition, EMPTY_IGNITION, () =>
      fetchIgnition(baseUrl, start, end, matchedUnit, username).catch((err) => {
        if (err instanceof ReportNotAvailableError) setIgnitionError('El reporte de ignición aún no está disponible en el servidor');
        throw err;
      }),
    );
    // El ranking de kilometraje compara solo entre unidades con telemetría
    const conTelemetria = new Set(units.map((u) => u.toLowerCase()));
    run(setKms, [], () =>
      fetchKilometers(baseUrl, start, end, username).then((l) => l.filter((k) => conTelemetria.has(k.deviceId.toLowerCase()))),
    );
  }, [matchedUnit, start, end, baseUrl, username, units, setSpeed, setGeneral, setRoute, setStops, setFuel, setIgnition, setKms]);

  const applyPreset = (preset: Preset) => {
    const r = presetRange(preset);
    setStart(r.start);
    setEnd(r.end);
    setActivePreset(preset);
  };

  const range = query?.range;

  const navigatorPoints = useMemo<SpeedPoint[]>(() => {
    if (speed.data.length) return speed.data;
    if (general.data.length) return general.data;
    return route.data;
  }, [speed.data, general.data, route.data]);

  const vista = useMemo<Vista | undefined>(() => {
    const minutos = VENTANAS.find(([v]) => v === ventanaSel)?.[2] ?? 0;
    if (!range || !minutos || range.max - range.min <= minutos * 60000) return undefined;
    // Empieza un poco antes del primer movimiento, para no abrir en horas con el bus detenido
    const primerMovimiento = navigatorPoints.find((p) => p.speed > 0)?.t ?? range.min;
    const start = Math.max(range.min, Math.min(primerMovimiento - 5 * 60000, range.max - minutos * 60000));
    return { start, end: start + minutos * 60000 };
  }, [range, ventanaSel, navigatorPoints]);

  const navigatorChart = useMemo(
    () => (range ? navigatorOption(navigatorPoints, range, vista) : null),
    [navigatorPoints, range, vista],
  );
  const speedChart = useMemo(
    () => (range ? speedOption(speed.data, range, limit, vista) : null),
    [speed.data, range, limit, vista],
  );
  const generalChart = useMemo(
    () => (range ? generalOption(general.data, range, vista) : null),
    [general.data, range, vista],
  );
  const routeChart = useMemo(
    () => (range ? routeOption(route.data, range, vista) : null),
    [route.data, range, vista],
  );
  const stopsChart = useMemo(
    () => (range ? stopsOption(stops.data, range, vista) : null),
    [stops.data, range, vista],
  );
  const fuelChart = useMemo(
    () => (range ? fuelOption(fuel.data.points, fuel.data.events, range, vista) : null),
    [fuel.data, range, vista],
  );
  const ignitionChart = useMemo(
    () => (range ? ignitionOption(ignition.data.periods, ignition.data.idle, range, vista) : null),
    [ignition.data, range, vista],
  );
  const kmChart = useMemo(
    () => (query ? kilometersOption(kms.data, query.unit) : null),
    [kms.data, query],
  );

  const speedStats = useMemo(() => {
    const d = speed.data;
    if (!d.length) return null;
    let max = 0;
    let sum = 0;
    let moving = 0;
    let over = 0;
    d.forEach((p) => {
      max = Math.max(max, p.speed);
      if (p.speed > 0) {
        sum += p.speed;
        moving++;
      }
      if (p.speed > limit) over++;
    });
    return { max, avg: moving ? sum / moving : 0, total: d.length, over };
  }, [speed.data, limit]);

  const generalStats = useMemo(() => {
    const d = general.data;
    if (!d.length) return null;
    const odo = d.filter((p) => p.odometer > 0).map((p) => p.odometer);
    const moving = d.filter((p) => p.speed > 0).length;
    return {
      total: d.length,
      moving,
      stopped: d.length - moving,
      km: odo.length ? Math.max(...odo) - Math.min(...odo) : 0,
    };
  }, [general.data]);

  const routeStats = useMemo(() => {
    const d = route.data;
    if (!d.length) return null;
    return {
      total: d.length,
      distance: d[d.length - 1].distanceKm,
      max: Math.max(...d.map((p) => p.speed)),
    };
  }, [route.data]);

  const stopsStats = useMemo(() => {
    const d = stops.data;
    if (!d.length) return null;
    const totalMin = d.reduce((acc, s) => acc + s.minutes, 0);
    const longest = d.reduce((a, b) => (b.minutes > a.minutes ? b : a), d[0]);
    return { total: d.length, totalMin, longest };
  }, [stops.data]);

  const fuelStats = useMemo(() => {
    const { points, summary, events } = fuel.data;
    if (!points.length) return null;
    const niveles = points.filter((p) => p.level !== null).map((p) => p.level as number);
    const litros = summary?.liters ?? points[points.length - 1].consumedL;
    return {
      litros,
      kmPerGal: summary?.kmPerGal ?? null,
      inicio: summary?.startPct ?? niveles[0] ?? null,
      fin: summary?.endPct ?? niveles[niveles.length - 1] ?? null,
      recargas: events.filter((e) => e.type === 'recarga').length,
      caidas: events.filter((e) => e.type === 'caida').length,
    };
  }, [fuel.data]);

  const ignitionStats = useMemo(() => {
    const { summary, periods } = ignition.data;
    if (summary) return summary;
    if (!periods.length) return null;
    // Sin resumen del servidor: se suma de los periodos
    const sum = (st: string) => periods.filter((p) => p.state === st).reduce((a, p) => a + p.seconds, 0);
    const timesOn = periods.filter((p, i) => p.state === 'encendido' && periods[i - 1]?.state === 'apagado').length;
    return { onSec: sum('encendido'), offSec: sum('apagado'), noDataSec: sum('sin_dato'), idleSec: 0, timesOn };
  }, [ignition.data]);

  const kmStats = useMemo(() => {
    const d = kms.data;
    if (!d.length || !query) return null;
    const total = d.reduce((acc, i) => acc + i.km, 0);
    const idx = d.findIndex((i) => i.deviceId.toLowerCase() === query.unit.toLowerCase());
    return {
      units: d.length,
      total,
      own: idx >= 0 ? d[idx].km : null,
      rank: idx >= 0 ? idx + 1 : null,
    };
  }, [kms.data, query]);

  return (
    <div className="flex flex-col gap-3" style={{ fontFamily: FONT }}>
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
                {!units.length && (
                  <option value="">
                    {unitsStatus === 'loading' ? 'Cargando…' : 'Sin unidades'}
                  </option>
                )}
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
                  activePreset === key
                    ? 'bg-white text-[#113EB9] shadow-sm'
                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <FilterField label="Límite">
            <div className="flex h-full items-center">
              <input
                type="number"
                min={1}
                max={300}
                value={limit}
                onChange={(e) => setLimit(Math.max(1, Number(e.target.value) || 1))}
                className="h-full w-12 bg-transparent pl-2 text-[12.5px] text-slate-900 outline-none"
              />
              <span className="pr-2 text-[11px] text-slate-500">km/h</span>
            </div>
          </FilterField>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={!units.length}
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

      <div>
        {!range ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-16 text-center text-slate-500 shadow-sm">
            <BarChart3 size={40} className="text-slate-300" />
            {unitsStatus === 'ready' && !units.length ? (
              <p className="text-[15px] font-semibold text-slate-600">No hay unidades con telemetría en esta cuenta</p>
            ) : unitsStatus === 'error' ? (
              <p className="text-[15px] font-semibold text-slate-600">No se pudo cargar la lista de unidades</p>
            ) : (
              <>
                <p className="text-[15px] font-semibold text-slate-600">Elige una unidad con telemetría y un rango de fechas</p>
                <p className="text-[13px]">
                  Se cargarán los gráficos de velocidad, reporte general, detalle de recorrido, combustible, ignición, paradas y kilometraje.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border border-slate-200 bg-white px-2 pb-1 pt-2 shadow-sm">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Rango visible · mueve o ajusta la ventana para recorrer todos los gráficos
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">Ver de a</span>
                  <div className="flex h-7 items-center gap-0.5 rounded-md bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200">
                    {VENTANAS.map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVentanaSel(v)}
                        className={`h-full whitespace-nowrap rounded-[4px] px-2.5 text-[11.5px] font-semibold transition-colors ${
                          ventanaSel === v ? 'bg-white text-[#113EB9] shadow-sm' : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {navigatorPoints.length ? (
                <EChart option={navigatorChart!} height={58} group={TIME_GROUP} />
              ) : (
                <div className="flex h-[58px] items-center justify-center text-[12px] text-slate-400">
                  {[speed, general, route].some((s) => s.status === 'loading') ? 'Cargando…' : 'Sin datos de velocidad'}
                </div>
              )}
            </div>

            <ChartCard
              title="Velocidad"
              icon={<Gauge size={16} />}
              status={speed.status}
              empty={!speed.data.length}
              stats={
                speedStats && [
                  ['Máxima', `${Math.round(speedStats.max)} km/h`, speedStats.max > limit ? 'text-red-600' : ''],
                  ['Promedio en marcha', `${speedStats.avg.toFixed(1)} km/h`],
                  [`Sobre ${limit} km/h`, `${speedStats.over} registros`, speedStats.over ? 'text-red-600' : ''],
                  ['Registros', speedStats.total.toLocaleString('en-US')],
                ]
              }
            >
              <EChart option={speedChart!} height={300} group={TIME_GROUP} brushZoom />
            </ChartCard>

            <ChartCard
              title="Reporte general"
              subtitle="Velocidad y odómetro"
              icon={<FileText size={16} />}
              status={general.status}
              empty={!general.data.length}
              stats={
                generalStats && [
                  ['Km en el periodo', `${formatKm(generalStats.km)} km`],
                  ['En movimiento', generalStats.moving.toLocaleString('en-US')],
                  ['Detenido', generalStats.stopped.toLocaleString('en-US')],
                  ['Registros', generalStats.total.toLocaleString('en-US')],
                ]
              }
            >
              <EChart option={generalChart!} height={300} group={TIME_GROUP} brushZoom />
            </ChartCard>

            <ChartCard
              title="Detalle de recorrido"
              subtitle="Velocidad por tramo y distancia acumulada"
              icon={<MapPin size={16} />}
              status={route.status}
              empty={!route.data.length}
              stats={
                routeStats && [
                  ['Distancia recorrida', `${formatKm(routeStats.distance)} km`],
                  ['Velocidad máxima', `${Math.round(routeStats.max)} km/h`],
                  ['Puntos GPS', routeStats.total.toLocaleString('en-US')],
                ]
              }
              legend={
                <div className="flex flex-wrap items-center gap-3">
                  {SPEED_BANDS.map((b) => (
                    <span key={b.label} className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                      {b.label}
                    </span>
                  ))}
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="w-3 border-t-2 border-dashed border-slate-700" />
                    Distancia (km, eje derecho)
                  </span>
                </div>
              }
            >
              <EChart option={routeChart!} height={300} group={TIME_GROUP} brushZoom />
            </ChartCard>

            <ChartCard
              title="Combustible"
              subtitle="Nivel del tanque y litros consumidos (CAN)"
              icon={<Fuel size={16} />}
              status={fuel.status}
              empty={!fuel.data.points.length}
              emptyText="Esta unidad no reporta datos de combustible en este rango"
              stats={
                fuelStats && [
                  ['Consumido', `${formatKm(fuelStats.litros)} L · ${toGallons(fuelStats.litros).toFixed(1)} gal`, 'text-[#FB7B0F]'],
                  ['Rendimiento', fuelStats.kmPerGal !== null ? `${fuelStats.kmPerGal.toFixed(2)} km/gal` : '—'],
                  [
                    'Nivel inicio → fin',
                    fuelStats.inicio !== null && fuelStats.fin !== null ? `${Math.round(fuelStats.inicio)}% → ${Math.round(fuelStats.fin)}%` : '—',
                    fuelStats.fin !== null && fuelStats.fin < FUEL_RESERVE_PCT ? 'text-red-600' : '',
                  ],
                  ['Recargas', String(fuelStats.recargas), fuelStats.recargas ? 'text-green-700' : ''],
                  ...(fuelStats.caidas
                    ? [['Caídas bruscas', String(fuelStats.caidas), 'text-red-600'] as const]
                    : []),
                ]
              }
              legend={
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="h-2 w-3 rounded-sm" style={{ backgroundColor: FUEL_LEVEL_COLOR, opacity: 0.7 }} />
                    Nivel del tanque (%)
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="w-3 border-t-2" style={{ borderColor: FUEL_CONSUMED_COLOR }} />
                    Litros consumidos (eje derecho)
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: FUEL_REFILL_COLOR }} />
                    Recarga
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: FUEL_DROP_COLOR }} />
                    Caída brusca detenido
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="h-2 w-3 rounded-sm bg-red-100" />
                    Reserva (&lt; {FUEL_RESERVE_PCT}%)
                  </span>
                </div>
              }
            >
              <EChart option={fuelChart!} height={300} group={TIME_GROUP} brushZoom />
            </ChartCard>

            <ChartCard
              title="Ignición"
              subtitle="Cuándo estuvo el motor encendido o apagado"
              icon={<Power size={16} />}
              status={ignition.status}
              empty={!ignition.data.periods.length}
              emptyText={ignition.data.message ?? 'Sin registros de ignición en este rango'}
              errorText={ignitionError || undefined}
              placeholderHeight={170}
              stats={
                ignitionStats && [
                  ['Encendido', formatSeconds(ignitionStats.onSec), 'text-green-700'],
                  ['En ralentí', formatSeconds(ignitionStats.idleSec), ignitionStats.idleSec ? 'text-amber-600' : ''],
                  ['Apagado', formatSeconds(ignitionStats.offSec)],
                  ...(ignitionStats.noDataSec ? [['Sin dato', formatSeconds(ignitionStats.noDataSec), 'text-slate-500'] as const] : []),
                  ['Veces encendido', String(ignitionStats.timesOn)],
                ]
              }
              legend={
                <div className="flex flex-wrap items-center gap-3">
                  {(
                    [
                      ['encendido', 'Encendido en marcha'],
                      ['ralenti', 'Encendido y detenido (ralentí)'],
                      ['apagado', 'Apagado'],
                      ['sin_dato', 'Sin dato (el equipo no reportó)'],
                    ] as const
                  ).map(([key, label]) => (
                    <span key={key} className="flex items-center gap-1.5 text-[11px] text-slate-500" title={IGNITION_LABELS[key]}>
                      <span
                        className={`h-2.5 w-4 rounded-sm ${key === 'sin_dato' ? 'border border-dashed border-slate-400' : ''}`}
                        style={{ backgroundColor: IGNITION_COLORS[key] }}
                      />
                      {label}
                    </span>
                  ))}
                </div>
              }
            >
              <EChart option={ignitionChart!} height={150} group={TIME_GROUP} brushZoom />
            </ChartCard>

            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              <ChartCard
                title="Paradas"
                subtitle="Cada barra es una parada: su ancho es lo que duró"
                icon={<OctagonPause size={16} />}
                status={stops.status}
                empty={!stops.data.length}
                stats={
                  stopsStats && [
                    ['Paradas', String(stopsStats.total)],
                    ['Tiempo detenido', formatMinutes(stopsStats.totalMin)],
                    ['Más larga', formatMinutes(stopsStats.longest.minutes)],
                  ]
                }
                legend={
                  <div className="flex items-center gap-3">
                    {(
                      [
                        ['#f59e0b', '< 15 min'],
                        ['#FB7B0F', '15 – 60 min'],
                        ['#dc2626', '> 1 h'],
                      ] as const
                    ).map(([color, label]) => (
                      <span key={label} className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
                        {label}
                      </span>
                    ))}
                  </div>
                }
              >
                <EChart option={stopsChart!} height={300} group={TIME_GROUP} brushZoom />
              </ChartCard>

              <ChartCard
                title="Kilometraje"
                subtitle="Km recorridos en el periodo por las unidades con telemetría"
                icon={<Activity size={16} />}
                status={kms.status}
                empty={!kms.data.length}
                stats={
                  kmStats && [
                    [
                      query.unit.toUpperCase(),
                      kmStats.own !== null ? `${formatKm(kmStats.own)} km` : 'Sin datos',
                      'text-[#FB7B0F]',
                    ],
                    ['Posición', kmStats.rank ? `${kmStats.rank} de ${kmStats.units}` : '—'],
                    ['Total flota', `${formatKm(kmStats.total)} km`],
                  ]
                }
              >
                <EChart option={kmChart!} height={300} />
              </ChartCard>
            </div>

            <p className="flex items-center justify-center gap-1.5 pb-2 text-[11.5px] text-slate-400">
              <RotateCcw size={12} />
              Usa el ícono de deshacer de cada gráfico o la ventana de arriba para volver a ver todo el rango.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
