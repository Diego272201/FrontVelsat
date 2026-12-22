'use client';
/*
 * Componentes del sistema de diseño Trackvel (docs/trackvel-design-system) usados en Unidades en vivo.
 * Los estilos (clases tv-) están en ../estilos.css.
 */
import React, { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Nivel } from '@/app/request/telemetriaTeltonika';
import { nf } from '../ui';

export { EstadoBadge as BadgeEstado } from '../ui';

/* ------------------------------------------------------------------ */
/* Medidor de arco (240°)                                              */
/* ------------------------------------------------------------------ */

const ARCO = 'M14.97 86 A52 52 0 1 1 105.03 86';
export type Tono = '' | 'is-ok' | 'is-warn' | 'is-crit' | 'is-fuel';

export function KpiGauge({
  label,
  hint,
  value,
  unit,
  min = 0,
  max,
  alerta,
  tono = '',
}: {
  label: string;
  hint: string;
  value: number | undefined;
  unit: string;
  min?: number;
  max: number;
  /** Desde qué valor se pinta la zona de alerta */
  alerta?: number;
  tono?: Tono;
}) {
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
  const barra = value === undefined ? 0 : pct(value);
  const zona = alerta === undefined ? null : pct(alerta);
  return (
    <section className="tv-card tv-kpi">
      <div className="tv-kpi__head">
        <div>
          <p className="tv-kpi__label">{label}</p>
          <p className="tv-kpi__hint">{hint}</p>
        </div>
      </div>
      <div className="tv-kpi__gauge">
        <svg viewBox="0 0 120 104" aria-hidden="true">
          <path className="tv-kpi__track" d={ARCO} pathLength={100} />
          {zona !== null && <path className="tv-kpi__zone" d={ARCO} pathLength={100} strokeDasharray={`0 ${zona} ${100 - zona} 0`} />}
          {barra > 0 && <path className={`tv-kpi__bar ${tono}`} d={ARCO} pathLength={100} strokeDasharray={`${barra} 100`} />}
        </svg>
        <div className="tv-kpi__value">
          <span className="tv-kpi__num">{value === undefined ? '—' : nf(value)}</span>
          <span className="tv-kpi__unit">{unit}</span>
        </div>
      </div>
      <div className="tv-kpi__scale">
        <span>{nf(min)}</span>
        <span>{nf(max)}</span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Lista clave–valor                                                   */
/* ------------------------------------------------------------------ */

export interface Dato {
  icon: LucideIcon;
  label: string;
  /** Sin valor = el equipo no lo envía: no se muestra la fila */
  value?: string;
  /** Calificativo en pequeño: "27.3 V · Cargando" */
  nota?: string;
  nivel?: Nivel;
  /** El valor es una palabra, no una cifra */
  texto?: boolean;
  titulo?: string;
}

const NIVEL_CLASE: Record<Nivel, string> = { ok: 'is-ok', alerta: 'is-warn', critico: 'is-crit', neutro: '' };

export function TarjetaDatos({ titulo, datos }: { titulo: string; datos: Dato[] }) {
  return (
    <section className="tv-card">
      <header className="tv-card__head">
        <h3 className="tv-card__title">{titulo}</h3>
      </header>
      <dl className="tv-dl">
        {datos
          .filter((d) => d.value !== undefined)
          .map((d) => (
            <div key={d.label} className="tv-dl__row" title={d.titulo}>
              <dt>
                <d.icon className="tv-icon" />
                {d.label}
              </dt>
              <dd className={`${NIVEL_CLASE[d.nivel ?? 'neutro']} ${d.texto ? 'is-text' : ''}`}>
                {d.value}
                {d.nota && <small>{d.nota}</small>}
              </dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Franja de resumen                                                   */
/* ------------------------------------------------------------------ */

export function Resumen24h({ datos }: { datos: { label: string; value: string | null; unidad: string }[] }) {
  return (
    <div className="tv-stats">
      {datos.map((d) => (
        <div key={d.label} className="tv-stat">
          <div className="tv-stat__label">{d.label}</div>
          <div className="tv-stat__value">
            {d.value ?? '—'}
            {d.value !== null && <small>{d.unidad}</small>}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Colores para ECharts (dibuja en canvas: no entiende var(--...))     */
/* ------------------------------------------------------------------ */

const TOKENS = ['primary', 'primary-subtle', 'accent', 'accent-subtle', 'teal', 'border', 'ink', 'ink-subtle', 'success', 'danger'] as const;
export type Colores = Record<(typeof TOKENS)[number], string>;

const leerColores = (): Colores => {
  const app = document.querySelector('.tv-app');
  const css = app ? getComputedStyle(app) : null;
  return Object.fromEntries(TOKENS.map((t) => [t, css?.getPropertyValue(`--${t}`).trim() || '#64748b'])) as Colores;
};

/** Colores del tema; se vuelven a leer si cambia data-theme en <html> */
export function useColores() {
  const [colores, setColores] = useState(leerColores);
  useEffect(() => {
    setColores(leerColores());
    const obs = new MutationObserver(() => setColores(leerColores()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  return colores;
}
