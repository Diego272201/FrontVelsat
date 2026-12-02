'use client';
import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { EstadoUnidad } from './telemetriaData';

export function Panel({
  title,
  subtitle,
  right,
  children,
  className = '',
  bodyClassName = 'p-4',
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
          <div className="min-w-0">
            {title && <h3 className="truncate text-[13px] font-bold text-slate-800">{title}</h3>}
            {subtitle && <p className="truncate text-[11.5px] text-slate-500">{subtitle}</p>}
          </div>
          {right && <div className="flex flex-shrink-0 items-center gap-2">{right}</div>}
        </header>
      )}
      <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function KpiCard({
  icon: Icon,
  label,
  value,
  unit,
  hint,
  trend,
  trendGoodWhenUp = true,
  accent = '#113EB9',
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
  trend?: number;
  trendGoodWhenUp?: boolean;
  accent?: string;
}) {
  const good = trend === undefined ? null : trendGoodWhenUp ? trend >= 0 : trend <= 0;
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm">
      <div
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md"
        style={{ backgroundColor: `${accent}14`, color: accent }}
      >
        <Icon size={18} strokeWidth={2} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-0.5 flex items-baseline gap-1 text-[21px] font-bold leading-tight text-slate-900 tabular-nums">
          {value}
          {unit && <span className="text-[12px] font-semibold text-slate-500">{unit}</span>}
        </p>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-slate-500">
          {trend !== undefined && (
            <span className={`flex items-center gap-0.5 font-semibold ${good ? 'text-emerald-600' : 'text-red-600'}`}>
              {trend >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
              {trend > 0 ? '+' : ''}
              {trend}%
            </span>
          )}
          {hint && <span className="truncate">{hint}</span>}
        </div>
      </div>
    </div>
  );
}

const ESTADO_STYLE: Record<EstadoUnidad, string> = {
  'En marcha': 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Ralentí: 'bg-amber-50 text-amber-700 ring-amber-200',
  Apagado: 'bg-slate-100 text-slate-600 ring-slate-200',
  'Sin señal': 'bg-red-50 text-red-700 ring-red-200',
};

const ESTADO_DOT: Record<EstadoUnidad, string> = {
  'En marcha': 'bg-emerald-500',
  Ralentí: 'bg-amber-500',
  Apagado: 'bg-slate-400',
  'Sin señal': 'bg-red-500',
};

export function EstadoBadge({ estado }: { estado: EstadoUnidad }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${ESTADO_STYLE[estado]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${ESTADO_DOT[estado]}`} />
      {estado}
    </span>
  );
}

export function fuelColor(pct: number) {
  if (pct < 20) return '#dc2626';
  if (pct < 35) return '#f59e0b';
  return '#10b981';
}

export function FuelBar({ pct, width = 70 }: { pct: number; width?: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" style={{ width }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: fuelColor(pct) }} />
      </div>
      <span className="text-[12px] font-semibold tabular-nums text-slate-700">{Math.round(pct)}%</span>
    </div>
  );
}

export function tempClass(t: number) {
  if (t >= 100) return 'text-red-600';
  if (t >= 95) return 'text-amber-600';
  return 'text-slate-700';
}

export const nf = (n: number, dec = 0) =>
  n.toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
