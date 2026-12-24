'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryMedium,
  Clock,
  Cpu,
  DoorClosed,
  Fuel,
  Gauge,
  KeyRound,
  Loader2,
  Map as MapIcon,
  MapPin,
  Milestone,
  Power,
  RadioTower,
  Satellite,
  Search,
  Signal,
  Thermometer,
  Timer,
  User,
  WifiOff,
} from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import { useUsername } from '@/hooks/useUsername';
import { calidadGps, fmt, fmtHoras, nivelCombustible, nivelTemp, nivelVoltaje } from '@/app/request/telemetriaTeltonika';
import EChartTel, { FONT, MONO, tooltipBase } from '../EChartTel';
import { ConductorTelemetria, listarConductores } from '../conductoresApi';
import { CONFIG_POR_DEFECTO, obtenerConfiguracion } from '../eficienciaApi';
import { EMPTY_FUEL, fetchFuel, FuelReport } from '../graficos/data';
import { toInputValue, useSlot } from '../graficos/compartido';
import { estadoDe, haceTexto, puntoEnVivo, resumenDesde, UnidadEnVivo, useAhora, useUnidadesEnVivo } from '../unidades/enVivo';
import { BadgeEstado, Dato, KpiGauge, Resumen24h, TarjetaDatos, Tono, useColores } from '../unidades/componentes';

const DIA_MS = 86400000;
/** Si la pestaña estuvo oculta más de esto, se vuelve a pedir el historial para no dejar huecos */
const RECARGAR_TRAS_MS = 2 * 60000;

/** Los tres gráficos de 24 h comparten eje X y ancho de eje Y (px) */
const GRAFICOS = {
  alto: 392,
  izquierda: 48,
  combustible: { titulo: 0, top: 22, alto: 82 },
  velocidad: { titulo: 118, top: 140, alto: 98 },
  rpm: { titulo: 252, top: 274, alto: 94 },
};

type Filtro = 'todas' | 'ruta' | 'alertas';

/** Sin señal, combustible crítico, motor caliente, RPM sobre el máximo o problema de batería */
function enAlerta(u: UnidadEnVivo, ahora: number, rpmMax: number) {
  const t = u.tel;
  const mal = (n: string) => n === 'alerta' || n === 'critico';
  return (
    estadoDe(u, ahora) === 'Sin señal' ||
    nivelCombustible(t.combustiblePct) === 'critico' ||
    mal(nivelTemp(t.tempMotor)) ||
    (t.rpm ?? 0) > rpmMax ||
    mal(nivelVoltaje(t.voltaje, t.sistemaVolt, t.estadoMotor === 'marcha').nivel)
  );
}

/** Máximo de RPM de la cuenta (Conducción eficiente → Configurar puntaje) */
function useRpmMax(username: string | null) {
  const [rpmMax, setRpmMax] = useState(CONFIG_POR_DEFECTO.rpmMax);
  useEffect(() => {
    if (!username) return;
    let vivo = true;
    obtenerConfiguracion(username)
      .then((c) => {
        if (vivo && c?.rpmMax) setRpmMax(c.rpmMax);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [username]);
  return rpmMax;
}

/** Nombre de cada conductor por su llave iButton */
export function useConductores(username: string | null) {
  const [lista, setLista] = useState<ConductorTelemetria[]>([]);
  useEffect(() => {
    if (!username) return;
    let vivo = true;
    listarConductores(username)
      .then((l) => vivo && setLista(l))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [username]);
  return useMemo(() => {
    const porLlave = new Map(
      lista.filter((c) => c.codigoIbutton).map((c) => [c.codigoIbutton!.toUpperCase(), `${c.nombres} ${c.apellidos}`.trim()]),
    );
    return (u: UnidadEnVivo) => {
      const llave = u.tel.conductorIbutton;
      return llave ? porLlave.get(llave) ?? `Llave ${llave} sin registrar` : 'Sin llave iButton';
    };
  }, [lista]);
}

export default function Unidades({ unidadInicial }: { unidadInicial?: string }) {
  const { baseUrl } = useApi();
  const { username } = useUsername();
  const { unidades, cargado, error, desfase } = useUnidadesEnVivo(baseUrl, username);
  const ahora = useAhora(desfase);
  const conductorDe = useConductores(username);
  const rpmMax = useRpmMax(username);
  const [query, setQuery] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [sel, setSel] = useState(unidadInicial?.toUpperCase() ?? '');

  const q = query.trim().toLowerCase();
  const porFiltro: Record<Filtro, UnidadEnVivo[]> = {
    todas: unidades,
    ruta: unidades.filter((u) => estadoDe(u, ahora) === 'En marcha'),
    alertas: unidades.filter((u) => enAlerta(u, ahora, rpmMax)),
  };
  const lista = porFiltro[filtro].filter((u) => u.placa.toLowerCase().includes(q) || conductorDe(u).toLowerCase().includes(q));
  const unidad = unidades.find((u) => u.placa === sel) ?? unidades[0];

  return (
    <div className="tv flex flex-col gap-2.5">
      <div className="-mb-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="tv-page-title">Unidades en vivo</h2>
          <p className="tv-card__sub">Datos CAN en tiempo real por unidad</p>
        </div>
        {unidad && (
          <a
            href={`https://www.google.com/maps?q=${unidad.lat},${unidad.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            title={`Ver ${unidad.placa} en Google Maps`}
            className="tv-btn tv-btn--primary"
          >
            <MapIcon className="tv-icon" /> Ver en mapa
          </a>
        )}
      </div>

      {!unidad ? (
        <section className="tv-card flex flex-col items-center gap-2 px-4 py-8 text-center text-[13px] text-[var(--ink-muted)]">
          {error ? (
            <>
              <WifiOff size={28} strokeWidth={1.5} /> No se pudo conectar con el servidor. Reintentando…
            </>
          ) : cargado ? (
            <>
              <Gauge size={28} strokeWidth={1.5} /> No hay unidades con telemetría en esta cuenta
            </>
          ) : (
            <>
              <Loader2 size={24} strokeWidth={1.75} className="animate-spin text-[var(--primary)]" /> Cargando unidades…
            </>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-2.5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <section className="tv-card flex min-w-0 flex-col">
            <div className="flex flex-col gap-2.5 border-b border-[var(--border)] p-2">
              <label className="tv-input">
                <Search className="tv-icon" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar placa o conductor" />
              </label>
              <div className="tv-seg self-start" role="group" aria-label="Filtrar unidades">
                {(
                  [
                    ['todas', 'Todas'],
                    ['ruta', 'En ruta'],
                    ['alertas', 'Alertas'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={filtro === id}
                    onClick={() => setFiltro(id)}
                    title={id === 'alertas' ? 'Sin señal, combustible bajo, motor caliente, RPM sobre el máximo o problema de batería' : undefined}
                  >
                    {label} <span className="tv-num">{porFiltro[id].length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div role="listbox" aria-label="Unidades" className="flex max-h-[320px] flex-col gap-0.5 overflow-y-auto p-1.5 lg:max-h-[calc(100vh-190px)]">
              {lista.map((u) => (
                <button key={u.id} role="option" aria-selected={unidad.id === u.id} onClick={() => setSel(u.placa)} className="tv-unit flex-shrink-0">
                  <span className="tv-unit__plate">{u.placa}</span>
                  <BadgeEstado estado={estadoDe(u, ahora)} />
                  <span className="tv-unit__meta">
                    <span>{conductorDe(u)}</span>
                  </span>
                  {u.tel.combustiblePct !== undefined && (
                    <span className="tv-unit__fuel" title="Nivel de combustible">
                      <span className="tv-unit__fuelbar">
                        <span style={{ width: `${Math.min(100, u.tel.combustiblePct)}%` }} />
                      </span>
                      {Math.round(u.tel.combustiblePct)}%
                    </span>
                  )}
                </button>
              ))}
              {lista.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-[var(--ink-subtle)]">Sin resultados</p>}
            </div>
          </section>

          <DetalleUnidad
            key={unidad.id}
            unidad={unidad}
            conductor={conductorDe(unidad)}
            rpmMax={rpmMax}
            ahora={ahora}
            sinConexion={error}
            baseUrl={baseUrl}
            username={username ?? ''}
          />
        </div>
      )}
    </div>
  );
}

/** Historial de 24 h (una sola vez, pesa varios MB) + cada reporte en vivo que va llegando */
function useUltimas24h(u: UnidadEnVivo, baseUrl: string, username: string) {
  const [hist, setHist] = useSlot<FuelReport>(EMPTY_FUEL);
  const [vivos, setVivos] = useState(() => [puntoEnVivo(u)]);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vigente = true;
    // Al recargar se conserva lo que ya se ve
    setHist((h) => (h.data.points.length ? h : { status: 'loading', data: EMPTY_FUEL }));
    const fin = new Date();
    fetchFuel(baseUrl, toInputValue(new Date(fin.getTime() - DIA_MS)), toInputValue(fin), u.id, username)
      .then((data) => vigente && setHist({ status: 'ready', data }))
      .catch(() => vigente && setHist((h) => (h.data.points.length ? h : { status: 'error', data: EMPTY_FUEL })));
    return () => {
      vigente = false;
    };
  }, [baseUrl, username, u.id, recarga, setHist]);

  useEffect(() => {
    setVivos((v) => (v.length && v[v.length - 1].t >= u.t ? v : [...v, puntoEnVivo(u)]));
  }, [u]);

  const ocultaDesde = useRef(0);
  useEffect(() => {
    const cambio = () => {
      if (document.visibilityState === 'hidden') ocultaDesde.current = Date.now();
      else if (ocultaDesde.current && Date.now() - ocultaDesde.current > RECARGAR_TRAS_MS) setRecarga((n) => n + 1);
    };
    document.addEventListener('visibilitychange', cambio);
    return () => document.removeEventListener('visibilitychange', cambio);
  }, []);

  const puntos = useMemo(() => {
    const h = hist.data.points;
    const ultimo = h.length ? h[h.length - 1].t : 0;
    const desde = u.t - DIA_MS;
    return [...h, ...vivos.filter((p) => p.t > ultimo)].filter((p) => p.t >= desde);
  }, [hist.data.points, vivos, u.t]);

  return { status: hist.status, puntos, eventos: hist.data.events, resumen: hist.data.summary };
}

function DetalleUnidad({
  unidad: u,
  conductor,
  rpmMax,
  ahora,
  sinConexion,
  baseUrl,
  username,
}: {
  unidad: UnidadEnVivo;
  conductor: string;
  rpmMax: number;
  ahora: number;
  sinConexion: boolean;
  baseUrl: string;
  username: string;
}) {
  const t = u.tel;
  const { status, puntos, eventos, resumen } = useUltimas24h(u, baseUrl, username);

  const medianoche = new Date(u.t).setHours(0, 0, 0, 0);
  const hoy = useMemo(() => resumenDesde(puntos, medianoche), [puntos, medianoche]);

  const ultimas24h = useMemo(() => resumenDesde(puntos, 0), [puntos]);
  const c = useColores();

  const lineas = useMemo(() => {
    const ejeX = {
      type: 'time',
      min: u.t - DIA_MS,
      max: u.t,
      axisTick: { show: false },
      axisLine: { show: false },
      splitLine: { show: false },
    };
    const etiqueta = { color: c['ink-subtle'], fontSize: 11, fontFamily: MONO };
    const ejeY = {
      type: 'value',
      min: 0,
      splitNumber: 4,
      axisLabel: { ...etiqueta, margin: 8 },
      splitLine: { lineStyle: { color: c.border } },
    };
    const caja = (g: { top: number; alto: number }) => ({ left: GRAFICOS.izquierda, right: 4, top: g.top, height: g.alto });
    const linea = { type: 'line', showSymbol: false, connectNulls: false };
    const UNIDAD: Record<string, string> = { Combustible: '%', Velocidad: 'km/h', RPM: 'rpm' };
    return {
      animation: false,
      textStyle: { fontFamily: FONT },
      // Al pasar el mouse se ven los tres valores de ese momento
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      tooltip: {
        ...tooltipBase,
        trigger: 'axis',
        formatter: (ps: { marker: string; seriesName: string; value: [number, number | null] }[]) => {
          const f = new Date(ps[0].value[0]);
          const fecha = f.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' });
          const hora = f.toLocaleTimeString('es-PE', { hour12: false });
          return [`${fecha} ${hora}`, ...ps.map((p) => `${p.marker}${p.seriesName}: <b>${p.value[1] ?? '—'}</b> ${UNIDAD[p.seriesName]}`)].join('<br/>');
        },
      },
      grid: [caja(GRAFICOS.combustible), caja(GRAFICOS.velocidad), caja(GRAFICOS.rpm)],
      xAxis: [
        { ...ejeX, gridIndex: 0, axisLabel: { show: false } },
        { ...ejeX, gridIndex: 1, axisLabel: { show: false } },
        {
          ...ejeX,
          gridIndex: 2,
          axisLabel: {
            ...etiqueta,
            hideOverlap: true,
            formatter: { day: '{b|{dd}/{MM}}', hour: '{HH}:{mm}', minute: '{HH}:{mm}' },
            rich: { b: { fontWeight: 600, color: c.ink, fontSize: 11, fontFamily: MONO } },
          },
        },
      ],
      yAxis: [
        { ...ejeY, gridIndex: 0, max: 100, interval: 25 },
        { ...ejeY, gridIndex: 1 },
        { ...ejeY, gridIndex: 2 },
      ],
      series: [
        {
          ...linea,
          name: 'Combustible',
          xAxisIndex: 0,
          yAxisIndex: 0,
          lineStyle: { width: 2, color: c.accent },
          itemStyle: { color: c.accent },
          areaStyle: { color: c['accent-subtle'], opacity: 1 },
          data: puntos.map((p) => [p.t, p.level]),
          markPoint: {
            symbol: 'pin',
            symbolSize: 38,
            label: { fontSize: 9, color: '#fff' },
            data: eventos
              .filter((e) => e.t >= u.t - DIA_MS)
              .map((e) => ({
                coord: [e.t, e.to],
                value: e.type === 'recarga' ? 'Recarga' : 'Caída',
                itemStyle: { color: e.type === 'recarga' ? c.success : c.danger },
              })),
          },
        },
        {
          ...linea,
          name: 'Velocidad',
          xAxisIndex: 1,
          yAxisIndex: 1,
          lineStyle: { width: 1.5, color: c.primary },
          itemStyle: { color: c.primary },
          areaStyle: { color: c['primary-subtle'], opacity: 1 },
          data: puntos.map((p) => [p.t, p.speed]),
        },
        {
          ...linea,
          name: 'RPM',
          xAxisIndex: 2,
          yAxisIndex: 2,
          lineStyle: { width: 1.5, color: c.teal },
          itemStyle: { color: c.teal },
          areaStyle: { color: c.teal, opacity: 0.14 },
          data: puntos.map((p) => [p.t, p.rpm]),
        },
      ],
    };
  }, [puntos, eventos, u.t, c]);

  const enMarcha = t.estadoMotor === 'marcha';
  const volt = nivelVoltaje(t.voltaje, t.sistemaVolt, enMarcha);
  const listo = status === 'ready';

  const nTemp = nivelTemp(t.tempMotor);
  const TONO_TEMP: Record<string, Tono> = { ok: 'is-ok', alerta: 'is-warn', critico: 'is-crit' };
  const conLlave = !!t.conductorIbutton;

  const vehiculo: Dato[] = [
    { icon: Cpu, label: 'Motor', texto: true, value: t.estadoMotor === 'desconocido' ? undefined : enMarcha ? 'En marcha' : 'Detenido', nivel: enMarcha ? 'ok' : 'neutro' },
    { icon: Power, label: 'Ignición', texto: true, value: t.contacto === undefined ? undefined : t.contacto ? 'Encendida' : 'Apagada', nivel: t.contacto ? 'ok' : 'neutro' },
    { icon: Gauge, label: 'Acelerador', value: t.acelerador === undefined ? undefined : `${fmt(t.acelerador)} %` },
    { icon: Thermometer, label: 'Temp. del motor', value: t.tempMotor === undefined ? undefined : `${fmt(t.tempMotor, 1)} °C`, nivel: nTemp === 'ok' ? 'neutro' : nTemp },
    { icon: BatteryCharging, label: 'Batería', value: t.voltaje === undefined ? undefined : `${fmt(t.voltaje, 1)} V`, nota: volt.texto, nivel: volt.nivel === 'ok' ? 'neutro' : volt.nivel },
    { icon: Milestone, label: 'Odómetro', value: t.odometroKm === undefined ? undefined : `${fmt(t.odometroKm)} km`, titulo: `Según ${t.odometroFuente}` },
    { icon: Clock, label: 'Horas de motor', value: t.horasMotor === undefined ? undefined : fmtHoras(t.horasMotor), titulo: t.horasMotorFuente },
    { icon: DoorClosed, label: 'Puertas', texto: true, value: t.puertasAbiertas === undefined ? undefined : t.puertasAbiertas ? `${t.puertasAbiertas} abierta(s)` : 'Cerradas', nivel: t.puertasAbiertas ? 'alerta' : 'neutro' },
    { icon: Fuel, label: 'Consumo hoy', value: !listo || hoy.litros === null ? undefined : `${fmt(hoy.litros, 1)} L`, titulo: 'Desde las 00:00, según el contador del motor' },
    { icon: Timer, label: 'Ralentí hoy', value: !listo || hoy.ralentiMs === null ? undefined : fmtHoras(hoy.ralentiMs / 3600000), titulo: 'Desde las 00:00: detenido con el motor girando' },
  ];
  const equipo: Dato[] = [
    { icon: Satellite, label: 'Satélites', value: t.satelites === undefined ? undefined : String(t.satelites), nota: calidadGps(t.hdop) || undefined, titulo: 'Satélites y precisión del GPS' },
    { icon: Signal, label: 'Señal celular', value: t.senal === undefined ? undefined : `${t.senal} / 5` },
    { icon: RadioTower, label: 'Operadora', value: t.operador?.replace(/ \((\d+)\)$/, ' · $1') },
    { icon: BatteryMedium, label: 'Batería del GPS', value: t.bateriaInterna === undefined ? undefined : `${fmt(t.bateriaInterna, 2)} V` },
    { icon: Activity, label: 'Modo', texto: true, value: t.modoReposo },
  ];

  const minRalenti = ultimas24h.ralentiMs === null ? null : Math.round(ultimas24h.ralentiMs / 60000);
  const dato24h = (v: number | null | undefined, dec: number) => (!listo || v === null || v === undefined ? null : fmt(v, dec));

  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <section className="tv-card flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="tv-plate">{u.placa}</span>
            <BadgeEstado estado={estadoDe(u, ahora)} />
            {!conLlave && <span className="tv-badge tv-badge--info tv-badge--plain">{conductor}</span>}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-[var(--ink-muted)]">
            {conLlave && (
              <span className="flex items-center gap-1.5">
                {conductor.startsWith('Llave ') ? <KeyRound className="tv-icon" /> : <User className="tv-icon" />} {conductor}
              </span>
            )}
            <span className="flex min-w-0 items-center gap-1.5">
              <MapPin className="tv-icon" /> {u.direccion || `${u.lat.toFixed(5)}, ${u.lng.toFixed(5)}`}
            </span>
          </div>
        </div>
        <div className="flex items-baseline gap-2 text-[12px] leading-4 text-[var(--ink-subtle)]">
          {sinConexion ? (
            <span className="flex items-center gap-1 text-[var(--warning)]">
              <WifiOff className="tv-icon" /> Sin conexión, reintentando
            </span>
          ) : (
            'Último dato'
          )}
          <div className="tv-num text-[13px] leading-5 text-[var(--ink)]">{haceTexto(u.t, ahora)}</div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-2.5 min-[1400px]:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${t.tempMotor !== undefined ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}>
            <KpiGauge
              label="Combustible"
              hint={t.combustibleL !== undefined ? `${fmt(t.combustibleL)} L en el tanque` : 'Nivel del tanque'}
              value={t.combustiblePct}
              max={100}
              unit="%"
              tono="is-fuel"
            />
            <KpiGauge
              label="RPM del motor"
              hint={`Máx. ${fmt(rpmMax)}`}
              value={t.rpm}
              max={Math.max(3000, Math.ceil((rpmMax * 1.2) / 500) * 500)}
              alerta={rpmMax}
              unit="rpm"
              tono={(t.rpm ?? 0) > rpmMax ? 'is-crit' : ''}
            />
            <KpiGauge label="Velocidad" hint={t.velocidadCan !== undefined ? 'Del vehículo (CAN)' : 'Del GPS'} value={u.velocidad} max={120} unit="km/h" />
            {/* Solo si el equipo la envía (io115) */}
            {t.tempMotor !== undefined && (
              <KpiGauge label="Temp. del motor" hint="Alerta desde 98 °C" value={t.tempMotor} min={40} max={120} alerta={98} unit="°C" tono={TONO_TEMP[nTemp] ?? ''} />
            )}
          </div>
        <section className="tv-card min-w-0">
          <header className="tv-card__head">
            <div>
              <h3 className="tv-card__title">Últimas 24 horas</h3>
              <p className="tv-card__sub">Combustible, velocidad y RPM del motor</p>
            </div>
          </header>
          <Resumen24h
            datos={[
              { label: 'Distancia', value: dato24h(resumen?.km, 1), unidad: 'km' },
              { label: 'Consumo', value: dato24h(resumen?.liters, 1), unidad: 'L' },
              { label: 'Rendimiento', value: dato24h(resumen?.kmPerGal, 2), unidad: 'km/gal' },
              { label: 'Ralentí', value: !listo || minRalenti === null ? null : `${Math.floor(minRalenti / 60)}:${String(minRalenti % 60).padStart(2, '0')}`, unidad: 'h' },
            ]}
          />
          <div className="tv-card__body">
            <div className="relative">
              <EChartTel enVivo option={lineas} height={GRAFICOS.alto} />
              <div className="tv-chart__title" style={{ top: GRAFICOS.combustible.titulo }}>
                Combustible (%) <span>{t.combustiblePct === undefined ? '—' : `${fmt(t.combustiblePct)} %`}</span>
              </div>
              <div className="tv-chart__title" style={{ top: GRAFICOS.velocidad.titulo }}>
                Velocidad (km/h) <span>{u.velocidad} km/h</span>
              </div>
              <div className="tv-chart__title" style={{ top: GRAFICOS.rpm.titulo }}>
                RPM del motor <span>{t.rpm === undefined ? '—' : `${fmt(t.rpm)} rpm`}</span>
              </div>
              {!listo && (
                <div className="absolute inset-0 flex items-center justify-center gap-2 bg-[var(--bg-surface)] text-[13px] text-[var(--ink-muted)] opacity-90">
                  {status === 'error' ? (
                    'No se pudo cargar el historial'
                  ) : (
                    <>
                      <Loader2 className="tv-icon animate-spin text-[var(--primary)]" /> Cargando las últimas 24 horas…
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
        </div>
        <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2 min-[1400px]:grid-cols-1">
          <TarjetaDatos titulo="Datos del vehículo" datos={vehiculo} />
          <TarjetaDatos titulo="Equipo GPS" datos={equipo} />
        </div>
      </div>
    </div>
  );
}
