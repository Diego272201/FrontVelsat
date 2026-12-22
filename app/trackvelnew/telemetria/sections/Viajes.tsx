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
    <div className="flex flex-col gap-4" style={{ fontFamily: FONT }}>
      {/* Filtros */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
          <FilterField label="Unidad">
            <div className="relative flex items-center">
              <select
                value={matchedUnit}
                onChange={(e) => setUnit(e.target.value)}
                disabled={!units.length}
                className="h-full min-w-[140px] cursor-pointer appearance-none bg-transparent pl-2.5 pr-7 text-[13px] font-semibold uppercase text-[var(--ink)] outline-none disabled:cursor-default disabled:text-[var(--ink-subtle)]"
              >
                {!units.length && <option value="">{unitsStatus === 'loading' ? 'Cargando…' : 'Sin unidades'}</option>}
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u.toUpperCase()}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-1.5 text-[var(--ink-muted)]" />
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
              className="h-full bg-transparent px-2 text-[13px] text-[var(--ink)] outline-none"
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
              className="h-full bg-transparent px-2 text-[13px] text-[var(--ink)] outline-none"
            />
          </FilterField>
          <div className="tv-seg">
            {PRESETS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                aria-pressed={activePreset === key}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!units.length || reporte.status === 'loading'}
            className="tv-btn tv-btn--primary ml-auto disabled:pointer-events-none disabled:opacity-50"
          >
            <BarChart3 size={15} />
            Generar
          </button>
        </div>
        {formError && (
          <div className="flex items-center gap-1.5 border-t border-[var(--danger-subtle)] bg-[var(--danger-subtle)] px-4 py-1.5 text-[13px] font-medium text-[var(--danger)]">
            <AlertCircle size={14} />
            {formError}
          </div>
        )}
      </section>

      {!consultada ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-16 text-center text-[var(--ink-muted)] shadow-[var(--shadow-card)]">
          <Route size={40} className="text-[var(--ink-subtle)]" />
          {unitsStatus === 'ready' && !units.length ? (
            <p className="text-[15px] font-semibold text-[var(--ink-muted)]">No hay unidades con telemetría en esta cuenta</p>
          ) : (
            <>
              <p className="text-[15px] font-semibold text-[var(--ink-muted)]">Elige una unidad con telemetría y un rango de fechas</p>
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
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
              {tarjetas.map((t) => (
                <div key={t.label} className="flex min-w-0 flex-col rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 shadow-[var(--shadow-card)]">
                  <span className="truncate text-[12px] font-medium text-[var(--ink-muted)]">{t.label}</span>
                  <span className="mt-0.5 flex items-baseline gap-1 text-[22px] font-semibold leading-tight tv-num text-[var(--ink)]">
                    {t.valor}
                    {t.unidad && <span className="text-[12px] font-semibold text-[var(--ink-muted)]">{t.unidad}</span>}
                  </span>
                  <span className="truncate text-[12px] text-[var(--ink-muted)]">{t.pie}</span>
                </div>
              ))}
            </div>
          )}

          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
              <div>
                <h3 className="tv-card__title">Detalle de viajes</h3>
                <p className="tv-card__sub">
                    {visibles.length} de {viajes.length} viajes{dias.length > 1 ? ' · con el subtotal de cada día' : ''}
                </p>
              </div>
              {cortos > 0 && (
                <label className="flex cursor-pointer select-none items-center gap-2 text-[12px] font-semibold text-[var(--ink-muted)]">
                  <input
                    type="checkbox"
                    checked={ocultarCortos}
                    onChange={(e) => setOcultarCortos(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--primary)]"
                  />
                  Ocultar viajes de menos de {KM_CORTO} km
                  <span className="font-normal text-[var(--ink-subtle)]">({cortos}, maniobras)</span>
                </label>
              )}
            </div>

            <div className="max-h-[620px] overflow-auto">
              <table className="w-full min-w-[1180px] text-left text-[13px]">
                <thead className="sticky top-0 z-[2] bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-2 font-medium">Hora de salida</th>
                    <th className="px-2 py-2 font-medium">Hora de llegada</th>
                    <th className="px-2 py-2 font-medium">Duración</th>
                    <th className="px-2 py-2 font-medium">Salida</th>
                    <th className="px-2 py-2 font-medium">Llegada</th>
                    <th className="px-2 py-2 font-medium">Conductor</th>
                    <th className="px-2 py-2 text-right font-medium">Kilometraje</th>
                    <th className="px-2 py-2 text-right font-medium" title="Odómetro del tablero al terminar el viaje">
                      Km al llegar
                    </th>
                    <th className="px-2 py-2 text-right font-medium">Km CANbus</th>
                    <th className="px-4 py-2 text-right font-medium">Km GPS</th>
                  </tr>
                </thead>
                {dias.map(({ dia, lista, suma: sd }) => (
                  <tbody key={dia} className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
                    {lista.map((v) => {
                      const llegadaMismoDia = Number.isFinite(v.llegadaT) && claveDia(v.llegadaT) === claveDia(v.salidaT);
                      return (
                        <tr key={v.item} className="hover:bg-[var(--bg-subtle)]">
                          <td className="whitespace-nowrap px-4 py-2 tv-num text-[var(--ink)]">{fechaHora(v.salidaT)}</td>
                          <td className="whitespace-nowrap px-2 py-2 tv-num text-[var(--ink)]">
                            {!Number.isFinite(v.llegadaT) ? '—' : llegadaMismoDia ? hora(v.llegadaT) : fechaHora(v.llegadaT)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 font-semibold tv-num text-[var(--ink)]">{duracion(v.duracionSeg)}</td>
                          <td className="max-w-[230px] px-2 py-2">
                            <Lugar nombre={v.salida} lat={v.salidaLat} lon={v.salidaLon} />
                          </td>
                          <td className="max-w-[230px] px-2 py-2">
                            <Lugar nombre={v.llegada} lat={v.llegadaLat} lon={v.llegadaLon} />
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-[var(--ink)]">{v.conductor ?? ''}</td>
                          <td
                            className={`whitespace-nowrap px-2 py-2 text-right font-semibold tv-num ${v.km < KM_CORTO ? 'text-[var(--ink-subtle)]' : 'text-[var(--ink)]'}`}
                          >
                            {km(v.km)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right tv-num text-[var(--ink-muted)]">{km(v.kmAlLlegar, 0)}</td>
                          <td className="whitespace-nowrap px-2 py-2 text-right tv-num text-[var(--ink-muted)]">{km(v.kmCanbus)}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right tv-num text-[var(--ink-muted)]">{km(v.kmGps)}</td>
                        </tr>
                      );
                    })}
                    {/* Subtotal del día, al final de sus viajes (con un solo día basta la Suma) */}
                    {dias.length > 1 && (
                      <tr className="bg-[var(--bg-subtle)] text-[12px] font-semibold text-[var(--ink)]">
                        <td className="whitespace-nowrap px-4 py-1.5" colSpan={2}>
                          <b className="text-[var(--ink)]">{diaLargo(dia)}</b>
                          <span className="font-normal text-[var(--ink-muted)]">
                            {' '}
                            · {sd.viajes} {sd.viajes === 1 ? 'viaje' : 'viajes'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 tv-num">{duracion(sd.duracionSeg)}</td>
                        <td colSpan={3} />
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tv-num text-[var(--ink)]">{km(sd.km)}</td>
                        <td />
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tv-num">{km(sd.kmCanbus)}</td>
                        <td className="whitespace-nowrap px-4 py-1.5 text-right tv-num">{km(sd.kmGps)}</td>
                      </tr>
                    )}
                  </tbody>
                ))}
                {suma && (
                  <tfoot className="sticky bottom-0 z-[2] bg-[var(--bg-subtle)] text-[13px] font-semibold text-[var(--ink)] shadow-[0_-1px_0_var(--border)]">
                    <tr>
                      <td className="whitespace-nowrap px-4 py-2" colSpan={2}>
                        Suma <span className="font-semibold text-[var(--ink-muted)]">· {suma.viajes} viajes</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 tv-num">{duracion(suma.duracionSeg)}</td>
                      <td colSpan={3} />
                      <td className="whitespace-nowrap px-2 py-2 text-right tv-num">{km(suma.km)}</td>
                      <td className="px-2 py-2 text-right text-[var(--ink-subtle)]">—</td>
                      <td className="whitespace-nowrap px-2 py-2 text-right tv-num">{km(suma.kmCanbus)}</td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tv-num">{km(suma.kmGps)}</td>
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
  if (!hayCoords) return <span className="text-[var(--ink-muted)]">{texto}</span>;
  return (
    <a
      href={`https://www.google.com/maps?q=${lat},${lon}`}
      target="_blank"
      rel="noopener noreferrer"
      title={`${texto} · ver en el mapa`}
      className="flex items-center gap-1 text-[var(--ink)] hover:text-[var(--primary)]"
    >
      <MapPin size={12} className="flex-shrink-0 text-[var(--ink-subtle)]" />
      <span className="truncate">{texto}</span>
    </a>
  );
}
