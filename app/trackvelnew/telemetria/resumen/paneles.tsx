'use client';
/*
 * Paneles del Resumen de Telemetría, con el sistema de diseño Trackvel (clases tv- de ../estilos.css).
 * Reciben los datos ya consultados por sections/Resumen.tsx.
 */
import React, { useMemo, useState } from 'react';
import { ChevronRight, CircleAlert, CircleCheck, Loader2 } from 'lucide-react';
import EChartTel, { FONT, tooltipBase } from '../EChartTel';
import { nf } from '../ui';
import { ConductorEficiencia, MetricasEficiencia, VehiculoEficiencia } from '../eficienciaApi';
import { ConfigUnidades, Consulta, DiaSerie, EventoCombustible, RespuestaCombustible } from '../resumenApi';
import { UnidadEnVivo, estadoDe, haceTexto } from '../unidades/enVivo';
import { BadgeEstado, useColores } from '../unidades/componentes';
import { nivelPuntos } from '../sections/ConduccionEficiente';
import type { Seccion } from '../TelemetriaView';
import { Alerta, horaCorta } from './alertas';
import { fechaDeHora } from '../combustibleLima';

export type GoTo = (s: Seccion, unidad?: string) => void;

const MONO = "'IBM Plex Mono', ui-monospace, monospace";

export const TONO_PUNTOS = { bueno: 'text-[var(--success)]', alerta: 'text-[var(--warning)]', malo: 'text-[var(--danger)]' };

const TH = 'px-2 py-2 text-[12px] font-medium';
const THEAD = 'sticky top-0 z-10 bg-[var(--bg-surface)] text-[var(--ink-muted)] shadow-[inset_0_-1px_0_var(--border)]';

/* ------------------------------------------------------------------ */
/* Piezas comunes                                                      */
/* ------------------------------------------------------------------ */

export function Tarjeta({
  title,
  subtitle,
  right,
  children,
  className = '',
  bodyClassName = 'tv-card__body',
}: {
  title: string;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`tv-card flex min-w-0 flex-col ${className}`}>
      <header className="tv-card__head flex-wrap">
        <div className="min-w-0">
          <h3 className="tv-card__title">{title}</h3>
          {subtitle && <p className="tv-card__sub">{subtitle}</p>}
        </div>
        {right}
      </header>
      <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Mensaje({ cargando, error, children, alto = 180 }: { cargando?: boolean; error?: string | null; children?: React.ReactNode; alto?: number }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-center text-[13px] text-[var(--ink-muted)]" style={{ minHeight: alto }}>
      {cargando ? <Loader2 size={20} className="animate-spin text-[var(--primary)]" /> : error ? <span className="text-[var(--danger)]">{error}</span> : children}
    </div>
  );
}

function VerMas({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="tv-btn tv-btn--ghost tv-btn--sm">
      {children} <ChevronRight size={14} />
    </button>
  );
}

export function Opciones<T extends string>({
  valor,
  opciones,
  onChange,
  etiqueta,
}: {
  valor: T;
  opciones: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  etiqueta: string;
}) {
  return (
    <div className="tv-seg flex-wrap" role="group" aria-label={etiqueta}>
      {opciones.map(([id, label]) => (
        <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={valor === id}>
          {label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tendencia diaria                                                    */
/* ------------------------------------------------------------------ */

type Medida = 'galones' | 'rendimiento' | 'km' | 'ralenti' | 'puntos';
const MEDIDAS: Record<Medida, { label: string; unidad: string; dec: number; valor: (d: DiaSerie) => number | null }> = {
  galones: { label: 'Combustible', unidad: 'gal', dec: 1, valor: (d) => d.consumoTotalGal },
  rendimiento: { label: 'Rendimiento', unidad: 'km/gal', dec: 2, valor: (d) => d.consumoMedioKmGal },
  km: { label: 'Recorrido', unidad: 'km', dec: 0, valor: (d) => d.km },
  ralenti: { label: 'Ralentí', unidad: 'h', dec: 1, valor: (d) => d.ralentiSeg / 3600 },
  puntos: { label: 'Puntaje', unidad: '/10', dec: 1, valor: (d) => d.puntos },
};
const ORDEN_MEDIDAS = (Object.keys(MEDIDAS) as Medida[]).map((m) => [m, MEDIDAS[m].label] as const);
const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** "2026-12-19" → "Sáb 19" (la fecha ya es de Perú: no se convierte) */
function etiquetaDia(fecha: string, larga = false) {
  const [a, m, d] = fecha.split('-').map(Number);
  const dia = DIAS_SEMANA[new Date(a, m - 1, d).getDay()];
  return larga ? `${dia} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}` : `${dia} ${d}`;
}

export const Tendencia = React.memo(function Tendencia({
  serie,
  config,
  className,
}: {
  serie: Consulta<DiaSerie[]>;
  config: ConfigUnidades | null;
  className?: string;
}) {
  const [medida, setMedida] = useState<Medida>('galones');
  const dias = serie.data;
  const c = useColores();

  // La meta solo se dibuja si es la misma para todas las unidades
  const meta = useMemo(() => {
    const metas = new Set((config?.unidades ?? []).map((u) => u.metaKmGal));
    return metas.size === 1 ? [...metas][0] : null;
  }, [config]);

  const option = useMemo(() => {
    if (!dias?.length) return null;
    const m = MEDIDAS[medida];
    const pocos = dias.length <= 10;
    // Combustible siempre en naranja, como en Unidades en vivo
    const color = medida === 'galones' ? c.accent : c.primary;
    const eje = { color: c['ink-subtle'], fontSize: 11, fontFamily: MONO };
    return {
      textStyle: { fontFamily: FONT },
      tooltip: {
        ...tooltipBase,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: c.border, opacity: 0.35 } },
        formatter: (ps: { dataIndex: number }[]) => {
          const d = dias[ps[0].dataIndex];
          const esHoy = ps[0].dataIndex === dias.length - 1;
          const filas = ORDEN_MEDIDAS.map(([id, label]) => {
            const x = MEDIDAS[id].valor(d);
            const texto = x === null ? '—' : `${nf(x, MEDIDAS[id].dec)} ${MEDIDAS[id].unidad}`;
            return `<div style="display:flex;justify-content:space-between;gap:18px;${id === medida ? 'font-weight:700' : 'opacity:.85'}"><span>${label}</span><span>${texto}</span></div>`;
          });
          return `<div style="margin-bottom:4px;font-weight:700">${etiquetaDia(d.fecha, true)}${esHoy ? ' (hoy, hasta ahora)' : ''}</div>${filas.join('')}`;
        },
      },
      grid: { left: 36, right: 4, top: 24, bottom: 20 },
      xAxis: {
        type: 'category',
        // En rangos largos el día de la semana estorba y el número solo es ambiguo entre meses
        data: dias.map((d) => (pocos ? etiquetaDia(d.fecha) : d.fecha.slice(5).split('-').reverse().join('/'))),
        axisLine: { lineStyle: { color: c.border } },
        axisTick: { show: false },
        axisLabel: { ...eje, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        name: m.unidad,
        nameTextStyle: { ...eje, align: 'right' },
        max: medida === 'puntos' ? 10 : undefined,
        axisLabel: eje,
        splitLine: { lineStyle: { color: c.border } },
      },
      series: [
        {
          name: m.label,
          type: 'bar',
          barMaxWidth: 36,
          barCategoryGap: pocos ? '45%' : '25%',
          // El último día es hoy y aún no termina: más claro, para no leerlo como una caída
          data: dias.map((d, i) => ({
            value: m.valor(d),
            itemStyle: { color, opacity: i === dias.length - 1 ? 0.45 : 1, borderRadius: [4, 4, 0, 0] },
          })),
          label: {
            show: pocos,
            opacity: 1, // la barra de hoy va más clara, su cifra no
            position: 'top',
            color: c.ink,
            fontSize: 11,
            fontFamily: MONO,
            formatter: (p: { value: number | null }) => (p.value ? nf(p.value, m.dec) : ''),
          },
          ...(medida === 'rendimiento' && meta
            ? {
                markLine: {
                  symbol: 'none',
                  silent: true,
                  lineStyle: { color: c['ink-subtle'], type: 'dashed' },
                  label: { formatter: `Meta ${meta}`, position: 'insideEndTop', ...eje },
                  data: [{ yAxis: meta }],
                },
              }
            : {}),
        },
      ],
    };
  }, [dias, medida, meta, c]);

  return (
    <Tarjeta
      title="Tendencia diaria"
      subtitle={`Últimos ${dias && dias.length > 10 ? 30 : 7} días`}
      className={className}
      right={<Opciones etiqueta="Medida" valor={medida} opciones={ORDEN_MEDIDAS} onChange={setMedida} />}
    >
      {option ? (
        <EChartTel option={option} height={204} />
      ) : (
        <Mensaje cargando={serie.cargando} error={serie.error} alto={204}>
          Sin datos en estos días
        </Mensaje>
      )}
    </Tarjeta>
  );
});

/* ------------------------------------------------------------------ */
/* Requiere atención                                                   */
/* ------------------------------------------------------------------ */

export function Atencion({
  alertas,
  cargando,
  sinRevisar,
  goTo,
  className,
}: {
  alertas: Alerta[];
  cargando: boolean;
  /** Fuentes que fallaron: sin ellas no se puede decir "todo en orden" */
  sinRevisar: string[];
  goTo: GoTo;
  className?: string;
}) {
  const criticas = alertas.filter((a) => a.critica).length;
  const resumen = `${alertas.length} ${alertas.length === 1 ? 'aviso' : 'avisos'}${criticas ? ` · ${criticas} ${criticas === 1 ? 'urgente' : 'urgentes'}` : ''}`;
  return (
    <Tarjeta
      title="Requiere atención"
      subtitle={alertas.length ? resumen : undefined}
      className={className}
      bodyClassName=""
    >
      {sinRevisar.length > 0 && (
        <p className="flex items-center gap-1.5 border-b border-[var(--border)] bg-[var(--warning-subtle)] px-3 py-1 text-[12px] text-[var(--warning)]">
          <CircleAlert size={13} className="flex-shrink-0" /> No se pudo revisar: {sinRevisar.join(', ')}
        </p>
      )}
      {alertas.length > 0 ? (
        <ul className="max-h-[220px] divide-y divide-[var(--border)] overflow-y-auto">
          {alertas.map((a) => (
            <li key={a.id}>
              <button onClick={() => goTo(a.ir, a.placa)} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-[var(--bg-subtle)]">
                <a.icono className={`tv-icon ${a.critica ? 'text-[var(--danger)]' : 'text-[var(--warning)]'}`} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink)]">
                    <span className="truncate">{a.titulo}</span>
                    {a.critica && <span className="tv-badge tv-badge--offline flex-shrink-0">Urgente</span>}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--ink-muted)]" title={a.detalle}>
                    <span className="tv-num font-medium text-[var(--ink)]">{a.placa}</span> · {a.detalle}
                  </span>
                </span>
                <ChevronRight size={15} className="flex-shrink-0 text-[var(--ink-subtle)]" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Mensaje cargando={cargando} alto={204}>
          {sinRevisar.length ? (
            'Sin avisos en lo que sí se pudo revisar'
          ) : (
            <>
              <CircleCheck size={28} strokeWidth={1.5} className="text-[var(--success)]" />
              <b className="text-[var(--ink-muted)]">Todo en orden</b>
              Ninguna unidad necesita atención
            </>
          )}
        </Mensaje>
      )}
    </Tarjeta>
  );
}

/* ------------------------------------------------------------------ */
/* Estado en vivo                                                      */
/* ------------------------------------------------------------------ */

export function EnVivo({
  unidades,
  cargado,
  error,
  ahora,
  conductorDe,
  goTo,
  className,
}: {
  unidades: UnidadEnVivo[];
  cargado: boolean;
  error: boolean;
  ahora: number;
  conductorDe: (u: UnidadEnVivo) => string;
  goTo: GoTo;
  className?: string;
}) {
  return (
    <Tarjeta
      title="Estado en vivo"
      subtitle={error && cargado ? 'Sin conexión: se muestra lo último recibido' : 'Cada 8 segundos'}
      className={className}
      bodyClassName=""
      right={<VerMas onClick={() => goTo('unidades')}>Ver unidades</VerMas>}
    >
      {unidades.length === 0 ? (
        <Mensaje alto={90} cargando={!cargado && !error} error={error ? 'No se pudo conectar con el servidor. Reintentando…' : null}>
          No hay unidades con telemetría en esta cuenta
        </Mensaje>
      ) : (
        <div className="max-h-[260px] overflow-auto">
          <table className="w-full min-w-[660px] text-left text-[13px]">
            <thead className={THEAD}>
              <tr>
                <th className={`${TH} !px-4`}>Unidad</th>
                <th className={TH}>Estado</th>
                <th className={`${TH} text-right`}>Velocidad</th>
                <th className={`${TH} text-right`}>RPM</th>
                <th className={TH}>Combustible</th>
                <th className={`${TH} text-right`}>Batería</th>
                <th className={`${TH} text-right`}>Odómetro</th>
                <th className={`${TH} !px-4 text-right`}>Reporte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {unidades.map((u) => {
                const estado = estadoDe(u, ahora);
                // Sin señal, velocidad y RPM son de hace rato: mostrarlas confundiría
                const viejo = estado === 'Sin señal';
                const { rpm, combustiblePct, voltaje, odometroKm } = u.tel;
                return (
                  <tr key={u.id} onClick={() => goTo('unidades', u.placa)} className="cursor-pointer hover:bg-[var(--bg-subtle)]">
                    <td className="px-4 py-2">
                      <p className="flex items-baseline gap-2 whitespace-nowrap">
                        <span className="tv-num font-semibold text-[var(--ink)]">{u.placa}</span>
                        <span className="max-w-[85px] truncate 2xl:max-w-[220px] text-[12px] text-[var(--ink-muted)]" title={conductorDe(u)}>
                          {conductorDe(u)}
                        </span>
                      </p>
                    </td>
                    <td className="px-2 py-2">
                      <BadgeEstado estado={estado} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tv-num">
                      {viejo ? '—' : <>{u.velocidad} <span className="text-[var(--ink-subtle)]">km/h</span></>}
                    </td>
                    <td className="px-2 py-2 text-right tv-num">{viejo || rpm === undefined ? '—' : nf(rpm)}</td>
                    <td className="px-2 py-2">{combustiblePct === undefined ? (
                        '—'
                      ) : (
                        <span className="tv-unit__fuel !justify-self-start">
                          <span className="tv-unit__fuelbar">
                            <span style={{ width: `${Math.min(100, combustiblePct)}%` }} />
                          </span>
                          {Math.round(combustiblePct)}%
                        </span>
                      )}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tv-num">{voltaje === undefined ? '—' : `${nf(voltaje, 1)} V`}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tv-num">{odometroKm === undefined ? '—' : `${nf(odometroKm)} km`}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right text-[12px] tv-num text-[var(--ink-muted)]">{haceTexto(u.t, ahora)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

/* ------------------------------------------------------------------ */
/* Puntaje por vehículo o conductor                                    */
/* ------------------------------------------------------------------ */

interface Puesto {
  clave: string;
  nombre: string;
  detalle: string;
  puntos: number;
}

/** Con más filas que esto se muestran solo los extremos */
const MAX_RANKING = 10;

function aPuesto(clave: string, nombre: string, m: MetricasEficiencia, extra?: string): Puesto | null {
  return m.puntos === null ? null : { clave, nombre, puntos: m.puntos, detalle: [`${nf(m.km)} km`, extra].filter(Boolean).join(' · ') };
}

export function Ranking({
  vehiculos,
  conductores,
  kmMinimo,
  goTo,
  className,
}: {
  vehiculos: Consulta<VehiculoEficiencia[]>;
  conductores: Consulta<ConductorEficiencia[]>;
  kmMinimo: number;
  goTo: GoTo;
  className?: string;
}) {
  const [por, setPor] = useState<'vehiculos' | 'conductores'>('vehiculos');
  const consulta = por === 'vehiculos' ? vehiculos : conductores;

  const puestos = useMemo(() => {
    const lista =
      por === 'vehiculos'
        ? (vehiculos.data ?? []).map((v) => aPuesto(v.placa, v.placa.toUpperCase(), v))
        : (conductores.data ?? [])
            .filter((c) => !c.sinConductor)
            .map((c) =>
              aPuesto(c.codigoIbutton || String(c.id), c.nombre || `Llave ${c.codigoIbutton} sin registrar`, c, c.placas.map((p) => p.toUpperCase()).join(', ')),
            );
    return lista.filter((p): p is Puesto => p !== null).sort((a, b) => b.puntos - a.puntos);
  }, [por, vehiculos.data, conductores.data]);

  // Parte del recorrido hecho sin llave iButton
  const sinLlavePct = useMemo(() => {
    const l = conductores.data ?? [];
    const km = l.reduce((s, c) => s + c.km, 0);
    return km > 0 ? Math.round((l.filter((c) => c.sinConductor).reduce((s, c) => s + c.km, 0) / km) * 100) : 0;
  }, [conductores.data]);

  const largo = puestos.length > MAX_RANKING;
  const mejores = largo ? puestos.slice(0, 5) : puestos;
  const peores = largo ? puestos.slice(-5) : [];
  const rotulo = 'mb-1 text-[12px] font-medium text-[var(--ink-muted)]';

  return (
    <Tarjeta
      title="Puntaje"
      className={className}
      bodyClassName="tv-card__body max-h-[222px] overflow-y-auto"
      right={<Opciones etiqueta="Clasificar por" valor={por} opciones={[['vehiculos', 'Unidades'], ['conductores', 'Conductores']]} onChange={setPor} />}
    >
      {puestos.length === 0 ? (
        <Mensaje alto={90} cargando={consulta.cargando && !consulta.data} error={consulta.error}>
          {por === 'conductores' && sinLlavePct > 0
            ? `Ningún conductor con puntaje: el ${sinLlavePct} % de los km se recorrió sin llave iButton`
            : `Nadie llegó a los ${nf(kmMinimo)} km mínimos para tener puntaje`}
        </Mensaje>
      ) : (
        <>
          {largo && <p className={rotulo}>Mejores</p>}
          <ol className="flex flex-col gap-1">
            {mejores.map((p, i) => (
              <FilaPuesto key={p.clave} pos={i + 1} p={p} />
            ))}
          </ol>
          {largo && (
            <>
              <p className={`${rotulo} mt-3`}>Más bajos</p>
              <ol className="flex flex-col gap-1">
                {peores.map((p, i) => (
                  <FilaPuesto key={p.clave} pos={puestos.length - peores.length + i + 1} p={p} />
                ))}
              </ol>
            </>
          )}
          {por === 'conductores' && sinLlavePct > 0 && <p className="mt-2.5 text-[12px] text-[var(--ink-muted)]">El {sinLlavePct} % de los km se recorrió sin llave iButton.</p>}
          <div className="mt-1 flex justify-end">
            <VerMas onClick={() => goTo('eficiencia')}>Ver conducción eficiente</VerMas>
          </div>
        </>
      )}
    </Tarjeta>
  );
}

function FilaPuesto({ pos, p }: { pos: number; p: Puesto }) {
  return (
    <li className="flex items-center gap-2.5 rounded-md px-1.5 py-1 hover:bg-[var(--bg-subtle)]">
      <span className="w-5 text-right text-[12px] font-semibold text-[var(--ink-subtle)]">{pos}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-[var(--ink)]">{p.nombre}</p>
        <p className="truncate text-[12px] text-[var(--ink-muted)]">{p.detalle}</p>
      </div>
      <span className={`text-[14px] font-semibold tv-num ${TONO_PUNTOS[nivelPuntos(p.puntos)]}`}>{nf(p.puntos, 1)}</span>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Eventos de conducción por tipo                                      */
/* ------------------------------------------------------------------ */

export function Conduccion({ total, cargando, goTo, className }: { total: MetricasEficiencia | null; cargando: boolean; goTo: GoTo; className?: string }) {
  const filas = total
    ? [
        { nombre: 'Frenadas bruscas', n: total.frenadas, alta: total.frenadasAlta },
        { nombre: 'Aceleraciones bruscas', n: total.aceleraciones, alta: total.aceleracionesAlta },
        { nombre: 'Giros bruscos', n: total.giros, alta: 0 },
        { nombre: 'Excesos de velocidad', n: total.excesos, alta: 0 },
        // "alarmas" ya incluye los excesos: se restan para no contarlos dos veces
        { nombre: 'Alarmas del equipo', n: Math.max(0, total.alarmas - total.excesos), alta: 0 },
      ]
    : [];
  const suma = filas.reduce((s, x) => s + x.n, 0);
  const max = Math.max(1, ...filas.map((x) => x.n));
  return (
    <Tarjeta title="Eventos de conducción" className={className} right={<VerMas onClick={() => goTo('eficiencia')}>Ver</VerMas>}>
      {!total ? (
        <Mensaje cargando={cargando}>Sin datos</Mensaje>
      ) : (
        <>
          <p className="mb-1.5 text-[12px] text-[var(--ink-muted)]">
            <b className="text-[18px] font-semibold tv-num text-[var(--ink)]">{nf(suma)}</b> {suma === 1 ? 'evento' : 'eventos'}
            {total.km >= 1 && ` · ${nf((suma * 100) / total.km, 1)} por cada 100 km`}
          </p>
          <ul className="flex flex-col gap-1.5">
            {filas.map((x) => (
              <li key={x.nombre}>
                <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[12px] leading-4">
                  <span className="text-[var(--ink-muted)]">
                    {x.nombre}
                    {x.alta > 0 && <span className="text-[12px] text-[var(--ink-muted)]"> · {nf(x.alta)} a alta vel.</span>}
                  </span>
                  <span className="font-semibold tv-num text-[var(--ink)]">{nf(x.n)}</span>
                </div>
                <div className="h-1 rounded-full bg-[var(--bg-subtle)]">
                  <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${(x.n / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}

/* ------------------------------------------------------------------ */
/* Recargas y caídas de combustible                                    */
/* ------------------------------------------------------------------ */

export function Combustible({
  consulta,
  precioDe,
  goTo,
  className,
}: {
  consulta: Consulta<RespuestaCombustible>;
  /** Precio por galón de un día (manual o el de Lima); null = sin precio */
  precioDe: ((fecha: string) => number | null) | null;
  goTo: GoTo;
  className?: string;
}) {
  const eventos = consulta.data?.eventos ?? [];
  const t = consulta.data?.totales;
  const parte = (n: number, uno: string, varios: string, gal: number | null) => `${n} ${n === 1 ? uno : varios}${gal === null || n === 0 ? '' : ` (${nf(gal, 1)} gal)`}`;
  return (
    <Tarjeta
      title="Recargas y caídas"
      subtitle={t ? `${parte(t.recargas, 'recarga', 'recargas', t.galonesRecargados)} · ${parte(t.caidas, 'caída', 'caídas', t.galonesCaida)}` : undefined}
      className={className}
      bodyClassName=""
      right={<VerMas onClick={() => goTo('graficos')}>Ver gráficos</VerMas>}
    >
      {eventos.length === 0 ? (
        <Mensaje alto={90} cargando={consulta.cargando && !consulta.data} error={consulta.error}>
          Sin recargas ni caídas en este periodo
        </Mensaje>
      ) : (
        <>
          <div className="max-h-[260px] overflow-auto">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className={THEAD}>
                <tr>
                  <th className={`${TH} !px-4`}>Hora</th>
                  <th className={TH}>Unidad</th>
                  <th className={TH}>Tipo</th>
                  <th className={`${TH} text-right`}>Nivel</th>
                  <th className={`${TH} text-right`}>Galones</th>
                  {precioDe && (
                    <th className={`${TH} text-right`} title="Galones × precio del día. Es un costo estimado, no el pagado">
                      Costo
                    </th>
                  )}
                  <th className={`${TH} !px-4`}>Lugar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {eventos.map((e) => (
                  <FilaCombustible key={`${e.placa}|${e.horaUnix}|${e.tipo}`} e={e} precioDe={precioDe} />
                ))}
              </tbody>
            </table>
          </div>
          {eventos.some((e) => e.galones === null) && (
            <p className="border-t border-[var(--border)] px-3 py-1.5 text-[12px] text-[var(--ink-muted)]">
              Para ver los galones,{' '}
              <button onClick={() => goTo('configuracion')} className="font-semibold text-[var(--primary)] hover:underline">
                indica la capacidad del tanque en Configuración
              </button>
              .
            </p>
          )}
        </>
      )}
    </Tarjeta>
  );
}

function FilaCombustible({ e, precioDe }: { e: EventoCombustible; precioDe: ((fecha: string) => number | null) | null }) {
  const precio = precioDe && e.galones !== null ? precioDe(fechaDeHora(e.hora)) : null;
  const caida = e.tipo === 'caida';
  const conMapa = e.latitud !== null && e.longitud !== null;
  const lugar = e.direccion || (conMapa ? 'Ver en el mapa' : '—');
  return (
    <tr className="hover:bg-[var(--bg-subtle)]">
      <td className="whitespace-nowrap px-4 py-2 tv-num text-[var(--ink-muted)]">{horaCorta(e.hora)}</td>
      <td className="whitespace-nowrap px-2 py-2">
        <p className="tv-num font-semibold text-[var(--ink)]">{e.placa.toUpperCase()}</p>
        {(e.conductor || e.codigoIbutton) && <p className="text-[12px] text-[var(--ink-muted)]">{e.conductor || `Llave ${e.codigoIbutton}`}</p>}
      </td>
      <td className="px-2 py-2">
        <span className={`tv-badge ${caida ? 'tv-badge--offline' : 'tv-badge--stopped'}`}>{caida ? 'Caída' : 'Recarga'}</span>
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tv-num">
        {e.nivelAntesPct} % → {e.nivelDespuesPct} %
      </td>
      <td className="px-2 py-2 text-right tv-num">{e.galones === null ? '—' : nf(e.galones, 1)}</td>
      {precioDe && (
        <td className="whitespace-nowrap px-2 py-2 text-right tv-num" title={precio === null ? undefined : `${nf(e.galones!, 1)} gal × S/ ${nf(precio, 2)}`}>
          {precio === null ? '—' : `S/ ${nf(e.galones! * precio)}`}
        </td>
      )}
      <td className="w-full min-w-[110px] max-w-0 px-4 py-2 text-[12px]">
        {conMapa ? (
          <a href={`https://www.google.com/maps?q=${e.latitud},${e.longitud}`} target="_blank" rel="noopener noreferrer" title={lugar} className="block truncate text-[var(--primary)] hover:underline">
            {lugar}
          </a>
        ) : (
          <span className="block truncate text-[var(--ink-muted)]">{lugar}</span>
        )}
      </td>
    </tr>
  );
}
