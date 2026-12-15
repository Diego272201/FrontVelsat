'use client';
/*
 * Piezas compartidas por las secciones de telemetría que consultan una unidad en un rango de fechas
 * (Gráficos y Eventos): lista de unidades con telemetría, rangos rápidos, filtros y tarjeta de gráfico.
 */
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { AlertCircle, Loader2 } from 'lucide-react';

export type Status = 'idle' | 'loading' | 'ready' | 'error';
export interface Slot<T> {
  status: Status;
  data: T;
}

export function useSlot<T>(initial: T) {
  return useState<Slot<T>>({ status: 'idle', data: initial });
}

const pad = (n: number) => String(n).padStart(2, '0');
export const toInputValue = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export type Preset = 'hoy' | 'ayer' | '3d' | '7d';
export const PRESETS: readonly (readonly [Preset, string])[] = [
  ['hoy', 'Hoy'],
  ['ayer', 'Ayer'],
  ['3d', '3 días'],
  ['7d', '7 días'],
];

export function presetRange(preset: Preset) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === 'ayer') {
    const start = new Date(startOfToday.getTime() - 86400000);
    return { start: toInputValue(start), end: toInputValue(new Date(startOfToday.getTime() - 60000)) };
  }
  const days = preset === '3d' ? 2 : preset === '7d' ? 6 : 0;
  return {
    start: toInputValue(new Date(startOfToday.getTime() - days * 86400000)),
    end: toInputValue(now),
  };
}

/** Solo las unidades con telemetría (campo `telemetria` = 1 en DeviceList) */
export function useUnidadesTelemetria(baseUrl: string, username: string) {
  const [units, setUnits] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    if (!baseUrl || !username) return;
    setStatus('loading');
    axios
      .get(`${baseUrl}/api/DeviceList/${username}`)
      .then(({ data }) => {
        const lista: { deviceId?: string; telemetria?: unknown }[] = Array.isArray(data?.datosDevice) ? data.datosDevice : [];
        const ids = lista
          .filter((d) => d.telemetria === true || d.telemetria === 1 || d.telemetria === '1')
          .map((d) => d.deviceId ?? '')
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        setUnits(ids);
        setStatus('ready');
      })
      .catch(() => {
        setUnits([]);
        setStatus('error');
      });
  }, [baseUrl, username]);

  return { units, status };
}

export interface ChartCardProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  status: Status;
  empty: boolean;
  emptyText?: string;
  errorText?: string;
  /** Alto de los mensajes de carga, error y vacío */
  placeholderHeight?: number;
  stats?: (readonly [string, string, string?] | [string, string, string?])[] | null;
  legend?: React.ReactNode;
  children: React.ReactNode;
}

export function ChartCard({
  title,
  subtitle,
  icon,
  status,
  empty,
  emptyText,
  errorText,
  placeholderHeight = 300,
  stats,
  legend,
  children,
}: ChartCardProps) {
  const alto = { height: placeholderHeight };
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-slate-100 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#113EB9]/10 text-[#113EB9]">
            {icon}
          </span>
          <div className="flex flex-col">
            <h2 className="text-[13.5px] font-bold uppercase tracking-wide text-slate-900">{title}</h2>
            {subtitle && <span className="text-[11px] leading-tight text-slate-500">{subtitle}</span>}
          </div>
        </div>

        {status === 'ready' && stats && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {stats.map(([label, value, tone]) => (
              <div key={label} className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
                <span className={`text-[13px] font-semibold tabular-nums text-slate-800 ${tone ?? ''}`}>{value}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {legend && status === 'ready' && !empty && <div className="px-4 pt-2">{legend}</div>}

      <div className="relative px-2 pb-2 pt-1">
        {status === 'loading' && (
          <div className="flex items-center justify-center gap-2 text-[13px] text-slate-500" style={alto}>
            <Loader2 size={18} className="animate-spin text-[#113EB9]" />
            Cargando…
          </div>
        )}
        {status === 'error' && (
          <div className="flex flex-col items-center justify-center gap-1 text-center text-[13px] text-red-600" style={alto}>
            <AlertCircle size={22} />
            {errorText ?? 'No se pudo cargar este reporte'}
          </div>
        )}
        {status === 'ready' && empty && (
          <div className="flex items-center justify-center text-[13px] text-slate-400" style={alto}>
            {emptyText ?? 'Sin registros en este rango'}
          </div>
        )}
        {status === 'ready' && !empty && children}
      </div>
    </section>
  );
}

export function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex h-8 items-stretch overflow-hidden rounded-md border border-slate-200 bg-white">
      <span className="flex items-center border-r border-slate-200 bg-slate-100 px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        {label}
      </span>
      {children}
    </div>
  );
}
