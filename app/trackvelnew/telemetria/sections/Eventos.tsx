'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { AlertCircle, BarChart3, ChevronDown, ExternalLink, Gauge, ListChecks, MapPin } from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import { getTraccarServerForUrl } from '@/app/trackvelnew/geocercas/traccarApi';
import { ChartCard, FilterField, Preset, PRESETS, presetRange, useSlot, useUnidadesTelemetria } from '../graficos/compartido';
import { formatDateTime, TimeRange } from '../graficos/options';
import {
  Categoria,
  CATEGORIAS,
  detalleEvento,
  EventoUnidad,
  obtenerEventos,
  obtenerNombresGeocercas,
  obtenerPosiciones,
  opcionDe,
  OPCIONES_TIPO,
  PosicionEvento,
  TraccarSinCredenciales,
  UnidadNoEnTraccar,
} from '../eventos/eventosApi';
import TipoEventoSelect from '../eventos/TipoEventoSelect';
import IconoEvento from '../eventos/IconoEvento';

const MAX_DIAS = 31;
const FONT = "'IBM Plex Sans', 'Segoe UI', sans-serif";

interface Resultado {
  eventos: EventoUnidad[];
}
const VACIO: Resultado = { eventos: [] };

type CategoriaTabla = Categoria | 'todas';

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
  const [errorPos, setErrorPos] = useState('');
  /** Número de la última consulta: una respuesta de ubicaciones de una consulta anterior se descarta */
  const consultaRef = useRef(0);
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
    setErrorPos('');
    setCargandoPos(false);
    setGeocercas(new Map());
    const consulta = ++consultaRef.current;
    const vigente = () => consulta === consultaRef.current;

    obtenerEventos(traccarUrl, matchedUnit, start, end)
      .then((eventos) => {
        setResultado({ status: 'ready', data: { eventos } });
        // La tabla abre en conducción si hubo eventos de conducción (los de movimiento son muchos y tapan lo importante)
        setCategoriaTabla(!tipos.size && eventos.some((x) => x.categoria === 'conduccion') ? 'conduccion' : 'todas');

        if (vigente() && eventos.length) {
          setCargandoPos(true);
          obtenerPosiciones(baseUrl, username, matchedUnit, eventos)
            .then((p) => vigente() && setPosiciones(p))
            .catch((err) => vigente() && setErrorPos(err?.response?.data?.mensaje || 'No se pudieron cargar la velocidad y la ubicación de los eventos.'))
            .finally(() => vigente() && setCargandoPos(false));
        }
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

  const { eventos } = resultado.data;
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

      {!range ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-16 text-center text-[var(--ink-muted)] shadow-[var(--shadow-card)]">
          <Gauge size={40} className="text-[var(--ink-subtle)]" />
          {unitsStatus === 'ready' && !units.length ? (
            <p className="text-[15px] font-semibold text-[var(--ink-muted)]">No hay unidades con telemetría en esta cuenta</p>
          ) : (
            <>
              <p className="text-[15px] font-semibold text-[var(--ink-muted)]">Elige una unidad con telemetría y un rango de fechas</p>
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
          {/* Detalle */}
          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
              <div>
                <h3 className="tv-card__title">Detalle de eventos</h3>
                <p className="tv-card__sub">
                    {visibles.length} de {eventos.length} eventos{tipos.size ? ' (con el filtro de tipos)' : ''} · del más reciente al más antiguo
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="tv-seg">
                  {([['todas', 'Todos', eventosFiltrados.length], ...CATEGORIAS.map((c) => [c.id, c.label, porCategoria[c.id]])] as [CategoriaTabla, string, number][]).map(
                    ([id, label, n]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCategoriaTabla(id)}
                        aria-pressed={categoriaTabla === id}
                      >
                        {label} <span className="font-normal text-[var(--ink-subtle)]">{n}</span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
            {errorPos && (
              <div className="flex items-center gap-1.5 border-b border-[var(--warning-subtle)] bg-[var(--warning-subtle)] px-4 py-1.5 text-[12px] text-[var(--warning)]">
                <AlertCircle size={14} /> {errorPos}
              </div>
            )}
            <div className="max-h-[calc(100vh-312px)] min-h-[240px] overflow-auto">
              <table className="w-full min-w-[980px] text-left text-[13px]">
                <thead className="sticky top-0 z-[1] bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-2 font-medium">Fecha y hora</th>
                    <th className="px-2 py-2 font-medium">Evento</th>
                    <th className="px-2 py-2 font-medium">Detalle</th>
                    <th className="px-2 py-2 font-medium">Ubicación</th>
                    <th className="px-4 py-2 font-medium" title="Latitud y longitud donde ocurrió el evento">
                      Coordenadas
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {visibles.map((e) => {
                    const pos = posiciones.get(e.id);
                    const detalle = detalleEvento(e, pos, geocercas);
                    return (
                      <tr key={e.id} className="hover:bg-[var(--bg-subtle)]">
                        <td className="whitespace-nowrap px-4 py-2 tv-num text-[var(--ink-muted)]">{formatDateTime(e.t)}</td>
                        <td className="px-2 py-2">
                          <span className="flex items-center gap-2 whitespace-nowrap font-semibold text-[var(--ink)]">
                            <IconoEvento clave={e.clave} />
                            {e.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 tv-num text-[var(--ink)]">{detalle.length ? detalle.join(' · ') : '—'}</td>
                        <td className="px-2 py-2 text-[var(--ink-muted)]">
                          {pos && Number.isFinite(pos.lat) ? (
                            pos.direccion ? (
                              <a
                                href={`https://www.google.com/maps?q=${pos.lat},${pos.lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group flex items-center gap-1 hover:text-[var(--primary)]"
                                title="Ver en el mapa"
                              >
                                <MapPin size={12} className="flex-shrink-0" />
                                <span className="line-clamp-1">{pos.direccion}</span>
                                <ExternalLink size={11} className="flex-shrink-0 opacity-0 group-hover:opacity-100" />
                              </a>
                            ) : (
                              <span className="text-[var(--ink-subtle)]">Sin dirección</span>
                            )
                          ) : (
                            <SinPosicion cargando={cargandoPos} />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2">
                          {pos && Number.isFinite(pos.lat) && Number.isFinite(pos.lng) ? (
                            <a
                              href={`https://www.google.com/maps?q=${pos.lat},${pos.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group flex items-center gap-1 tv-num text-[12px] text-[var(--ink-muted)] hover:text-[var(--primary)]"
                              title="Ver en Google Maps"
                            >
                              {pos.lat.toFixed(6)}, {pos.lng.toFixed(6)}
                              <ExternalLink size={11} className="flex-shrink-0 opacity-0 group-hover:opacity-100" />
                            </a>
                          ) : (
                            <SinPosicion cargando={cargandoPos} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[var(--ink-subtle)]">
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

/** Celda de un evento sin posición: todavía se está cargando o no hay un registro del GPS cercano */
function SinPosicion({ cargando }: { cargando: boolean }) {
  if (cargando) return <span className="text-[var(--ink-subtle)]">Cargando…</span>;
  return (
    <span className="text-[var(--ink-subtle)]" title="No hay un registro del GPS a menos de 60 segundos del evento">
      No disponible
    </span>
  );
}
