'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { AlertCircle, BarChart3, ChevronDown, MapPin, Route } from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import { ChartCard, FilterField, Preset, PRESETS, presetRange, useSlot, useUnidadesTelemetria } from '../graficos/compartido';
import {
  claveDia,
  diaLargo,
  duracion,
  fechaHora,
  hora,
  km,
  MAX_DIAS_VIAJES,
  numero,
  obtenerViajes,
  ReporteViajes,
  sumar,
  TotalesViajes,
  Viaje,
} from '../viajes/viajesApi';

const FONT = "'IBM Plex Sans', 'Segoe UI', sans-serif";
const VACIO: ReporteViajes = { viajes: [], totales: null, mensaje: null };
/** Viajes más cortos que esto suelen ser maniobras dentro de la base */
const KM_CORTO = 1;

/** Para las tarjetas: "34 h 47 min" se lee mejor que "34:47" */
function horasLargas(seg: number) {
  const min = Math.round(seg / 60);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export default function Viajes() {
  const { data: session } = useSession();
  const { baseUrl } = useApi();
  const username = session?.user?.username ?? '';

  const { units, status: unitsStatus } = useUnidadesTelemetria(baseUrl, username);
  const initial = useMemo(() => presetRange('hoy'), []);
  const [unit, setUnit] = useState('');
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [activePreset, setActivePreset] = useState<Preset | null>('hoy');
  const [formError, setFormError] = useState('');
  const [consultada, setConsultada] = useState(false);
  const [reporte, setReporte] = useSlot<ReporteViajes>(VACIO);
  const [ocultarCortos, setOcultarCortos] = useState(false);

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
    if (e - s > MAX_DIAS_VIAJES * 86400000) return setFormError(`El límite de fechas es de ${MAX_DIAS_VIAJES} días`);
    if (!baseUrl || !username) return setFormError('No se encontró la sesión. Vuelve a iniciar sesión.');

    setConsultada(true);
    setReporte({ status: 'loading', data: VACIO });
    obtenerViajes(baseUrl, start, end, matchedUnit, username)
      .then((data) => setReporte({ status: 'ready', data }))
      .catch(() => setReporte({ status: 'error', data: VACIO }));
  }, [matchedUnit, start, end, baseUrl, username, setReporte]);

  const applyPreset = (preset: Preset) => {
    const r = presetRange(preset);
    setStart(r.start);
    setEnd(r.end);
    setActivePreset(preset);
  };

  const { viajes, totales, mensaje } = reporte.data;
  const cortos = useMemo(() => viajes.filter((v) => v.km < KM_CORTO).length, [viajes]);
  const visibles = useMemo(() => (ocultarCortos ? viajes.filter((v) => v.km >= KM_CORTO) : viajes), [viajes, ocultarCortos]);
  // Con viajes ocultos la suma se hace en el front; si no, se usa la del servidor
  const suma: TotalesViajes | null = ocultarCortos ? (visibles.length ? sumar(visibles) : null) : totales;

  const dias = useMemo(() => {
    const grupos = new Map<number, Viaje[]>();
    visibles.forEach((v) => {
      const k = claveDia(v.salidaT);
      grupos.set(k, [...(grupos.get(k) ?? []), v]);
    });
    return [...grupos.entries()].map(([dia, lista]) => ({ dia, lista, suma: sumar(lista) }));
  }, [visibles]);

  const tarjetas = useMemo(() => {
    if (!totales) return null;
    const horas = totales.duracionSeg / 3600;
    return [
      { label: 'Viajes', valor: String(totales.viajes), pie: cortos ? `${cortos} de menos de ${KM_CORTO} km` : 'en el periodo' },
      { label: 'Kilometraje', valor: numero(totales.km), unidad: 'km', pie: totales.kmGps !== null ? `GPS: ${km(totales.kmGps)}` : 'CANbus' },
      { label: 'Tiempo en viaje', valor: horasLargas(totales.duracionSeg), pie: 'en movimiento' },
      { label: 'Tiempo detenido', valor: horasLargas(totales.paradaSeg), pie: 'entre un viaje y el siguiente' },
      { label: 'Velocidad media', valor: horas > 0 ? numero(totales.km / horas) : '—', unidad: horas > 0 ? 'km/h' : '', pie: 'durante los viajes' },
      { label: 'Promedio por viaje', valor: totales.viajes ? numero(totales.km / totales.viajes) : '—', unidad: 'km', pie: totales.viajes ? `${horasLargas(totales.duracionSeg / totales.viajes)} en promedio` : '' },
    ];
  }, [totales, cortos]);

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
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!units.length || reporte.status === 'loading'}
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

      {!consultada ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-16 text-center text-slate-500 shadow-sm">
          <Route size={40} className="text-slate-300" />
          {unitsStatus === 'ready' && !units.length ? (
            <p className="text-[15px] font-semibold text-slate-600">No hay unidades con telemetría en esta cuenta</p>
          ) : (
            <>
              <p className="text-[15px] font-semibold text-slate-600">Elige una unidad con telemetría y un rango de fechas</p>
              <p className="text-[13px]">
                Verás cada viaje: de dónde salió, a dónde llegó, cuánto recorrió, cuánto duró y cuánto estuvo detenida después. Máximo{' '}
                {MAX_DIAS_VIAJES} días.
              </p>
            </>
          )}
        </div>
      ) : reporte.status !== 'ready' || !viajes.length ? (
        <ChartCard
          title="Viajes"
          icon={<Route size={16} />}
          status={reporte.status}
          empty={!viajes.length}
          emptyText={mensaje ?? 'La unidad no hizo viajes en este rango'}
          placeholderHeight={220}
        >
          <span />
        </ChartCard>
      ) : (
        <>
          {tarjetas && (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
              {tarjetas.map((t) => (
                <div key={t.label} className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
                  <span className="truncate text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{t.label}</span>
                  <span className="mt-0.5 flex items-baseline gap-1 text-[22px] font-bold leading-tight tabular-nums text-slate-900">
                    {t.valor}
                    {t.unidad && <span className="text-[12px] font-semibold text-slate-500">{t.unidad}</span>}
                  </span>
                  <span className="truncate text-[11px] text-slate-500">{t.pie}</span>
                </div>
              ))}
            </div>
          )}

          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#113EB9]/10 text-[#113EB9]">
                  <Route size={16} />
                </span>
                <div className="flex flex-col">
                  <h2 className="text-[13.5px] font-bold uppercase tracking-wide text-slate-900">Detalle de viajes</h2>
                  <span className="text-[11px] leading-tight text-slate-500">
                    {visibles.length} de {viajes.length} viajes{dias.length > 1 ? ' · con el subtotal de cada día' : ''}
                  </span>
                </div>
              </div>
              {cortos > 0 && (
                <label className="flex cursor-pointer select-none items-center gap-2 text-[12px] font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={ocultarCortos}
                    onChange={(e) => setOcultarCortos(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#113EB9]"
                  />
                  Ocultar viajes de menos de {KM_CORTO} km
                  <span className="font-normal text-slate-400">({cortos}, maniobras)</span>
                </label>
              )}
            </div>

            <div className="max-h-[620px] overflow-auto">
              <table className="w-full min-w-[1180px] text-left text-[12.5px]">
                <thead className="sticky top-0 z-[2] bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-bold">Hora de salida</th>
                    <th className="px-2 py-2 font-bold">Hora de llegada</th>
                    <th className="px-2 py-2 font-bold">Duración</th>
                    <th className="px-2 py-2 font-bold">Salida</th>
                    <th className="px-2 py-2 font-bold">Llegada</th>
                    <th className="px-2 py-2 font-bold">Conductor</th>
                    <th className="px-2 py-2 text-right font-bold">Kilometraje</th>
                    <th className="px-2 py-2 text-right font-bold" title="Odómetro del tablero al terminar el viaje">
                      Km al llegar
                    </th>
                    <th className="px-2 py-2 text-right font-bold">Km CANbus</th>
                    <th className="px-4 py-2 text-right font-bold">Km GPS</th>
                  </tr>
                </thead>
                {dias.map(({ dia, lista, suma: sd }) => (
                  <tbody key={dia} className="divide-y divide-slate-100 border-b border-slate-200">
                    {lista.map((v) => {
                      const llegadaMismoDia = Number.isFinite(v.llegadaT) && claveDia(v.llegadaT) === claveDia(v.salidaT);
                      return (
                        <tr key={v.item} className="hover:bg-slate-50">
                          <td className="whitespace-nowrap px-4 py-2 tabular-nums text-slate-700">{fechaHora(v.salidaT)}</td>
                          <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-700">
                            {!Number.isFinite(v.llegadaT) ? '—' : llegadaMismoDia ? hora(v.llegadaT) : fechaHora(v.llegadaT)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 font-semibold tabular-nums text-slate-800">{duracion(v.duracionSeg)}</td>
                          <td className="max-w-[230px] px-2 py-2">
                            <Lugar nombre={v.salida} lat={v.salidaLat} lon={v.salidaLon} />
                          </td>
                          <td className="max-w-[230px] px-2 py-2">
                            <Lugar nombre={v.llegada} lat={v.llegadaLat} lon={v.llegadaLon} />
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-slate-700">{v.conductor ?? ''}</td>
                          <td
                            className={`whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums ${v.km < KM_CORTO ? 'text-slate-400' : 'text-slate-900'}`}
                          >
                            {km(v.km)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-500">{km(v.kmAlLlegar, 0)}</td>
                          <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-500">{km(v.kmCanbus)}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-slate-500">{km(v.kmGps)}</td>
                        </tr>
                      );
                    })}
                    {/* Subtotal del día, al final de sus viajes (con un solo día basta la Suma) */}
                    {dias.length > 1 && (
                      <tr className="bg-[#113EB9]/[0.04] text-[12px] font-semibold text-slate-700">
                        <td className="whitespace-nowrap px-4 py-1.5" colSpan={2}>
                          <b className="text-slate-900">{diaLargo(dia)}</b>
                          <span className="font-normal text-slate-500">
                            {' '}
                            · {sd.viajes} {sd.viajes === 1 ? 'viaje' : 'viajes'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{duracion(sd.duracionSeg)}</td>
                        <td colSpan={3} />
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-900">{km(sd.km)}</td>
                        <td />
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{km(sd.kmCanbus)}</td>
                        <td className="whitespace-nowrap px-4 py-1.5 text-right tabular-nums">{km(sd.kmGps)}</td>
                      </tr>
                    )}
                  </tbody>
                ))}
                {suma && (
                  <tfoot className="sticky bottom-0 z-[2] bg-slate-100 text-[12.5px] font-bold text-slate-900 shadow-[0_-1px_0_#e2e8f0]">
                    <tr>
                      <td className="whitespace-nowrap px-4 py-2" colSpan={2}>
                        Suma <span className="font-semibold text-slate-500">· {suma.viajes} viajes</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 tabular-nums">{duracion(suma.duracionSeg)}</td>
                      <td colSpan={3} />
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{km(suma.km)}</td>
                      <td className="px-2 py-2 text-right text-slate-400">—</td>
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{km(suma.kmCanbus)}</td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">{km(suma.kmGps)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** Lugar de salida o llegada: geocerca o dirección; sin nombre, las coordenadas. Enlaza al mapa */
function Lugar({ nombre, lat, lon }: { nombre: string | null; lat: number | null; lon: number | null }) {
  const hayCoords = lat !== null && lon !== null;
  const texto = nombre ?? (hayCoords ? `${lat!.toFixed(5)}, ${lon!.toFixed(5)}` : '—');
  if (!hayCoords) return <span className="text-slate-500">{texto}</span>;
  return (
    <a
      href={`https://www.google.com/maps?q=${lat},${lon}`}
      target="_blank"
      rel="noopener noreferrer"
      title={`${texto} · ver en el mapa`}
      className="flex items-center gap-1 text-slate-700 hover:text-[#113EB9]"
    >
      <MapPin size={12} className="flex-shrink-0 text-slate-400" />
      <span className="truncate">{texto}</span>
    </a>
  );
}
