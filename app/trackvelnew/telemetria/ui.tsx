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
  bodyClassName = 'tv-card__body',
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`tv-card flex min-w-0 flex-col ${className}`}>
      {(title || right) && (
        <header className="tv-card__head flex-wrap !items-center">
          <div className="min-w-0">
            {title && <h3 className="tv-card__title">{title}</h3>}
            {subtitle && <p className="tv-card__sub">{subtitle}</p>}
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
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
  trend?: number;
  trendGoodWhenUp?: boolean;
  /** Ya no se usa: el color se reserva para estados y series */
  accent?: string;
}) {
  const good = trend === undefined ? null : trendGoodWhenUp ? trend >= 0 : trend <= 0;
  return (
    <div className="tv-card flex min-w-0 flex-col px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-[12px] leading-4 text-[var(--ink-muted)]">
        <span className="truncate">{label}</span>
        <Icon className="tv-icon text-[var(--ink-subtle)]" />
      </div>
      <p className="tv-num text-[20px] font-semibold leading-7 text-[var(--ink)]">
        {value}
        {unit && <small className="ml-1 text-[12px] font-normal text-[var(--ink-subtle)]">{unit}</small>}
      </p>
      <div className="flex items-center gap-1.5 text-[12px] leading-4 text-[var(--ink-subtle)]">
        {trend !== undefined && (
          <span className={`tv-num flex items-center gap-1 font-medium ${good ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>
            {trend >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            {trend > 0 ? '+' : ''}
            {trend}%
          </span>
        )}
        {hint && <span className="truncate">{hint}</span>}
      </div>
    </div>
  );
}

/** Badge neutro y de contorno: el color va solo en el punto */
const ESTADO: Record<EstadoUnidad, { clase: string; texto: string }> = {
  'En marcha': { clase: 'tv-badge--moving', texto: 'En marcha' },
  Ralentí: { clase: 'tv-badge--idle', texto: 'Ralentí' },
  Apagado: { clase: 'tv-badge--stopped', texto: 'Detenida' },
  'Sin señal': { clase: 'tv-badge--offline', texto: 'Sin señal' },
};

export function EstadoBadge({ estado }: { estado: EstadoUnidad }) {
  return <span className={`tv-badge ${ESTADO[estado].clase}`}>{ESTADO[estado].texto}</span>;
}

export function fuelColor(pct: number) {
  if (pct < 20) return '#C2312F';
  if (pct < 35) return '#A14A07';
  return '#0E7A54';
}

export function FuelBar({ pct, width = 70 }: { pct: number; width?: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]" style={{ width }}>
        <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[12px] font-semibold tv-num text-[var(--ink)]">{Math.round(pct)}%</span>
    </div>
  );
}

export function tempClass(t: number) {
  if (t >= 100) return 'text-[var(--danger)]';
  if (t >= 95) return 'text-[var(--warning)]';
  return 'text-[var(--ink)]';
}

export const nf = (n: number, dec = 0) =>
  n.toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
