'use client';
import React, { useState } from 'react';
import { Clock, Download, FileText, Fuel, Gauge, Timer, TriangleAlert, Trophy } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Panel, nf } from '../ui';
import {
  EVENTOS_CONDUCCION,
  FALLAS_DTC,
  FLOTA_TELEMETRIA,
  PUNTAJE_CONDUCTORES,
} from '../telemetriaData';

interface ReporteDef {
  id: string;
  titulo: string;
  descripcion: string;
  icon: LucideIcon;
  color: string;
  columnas: string[];
  filas: () => (string | number)[][];
}

const REPORTES: ReporteDef[] = [
  {
    id: 'consumo',
    titulo: 'Consumo de combustible',
    descripcion: 'Litros, km recorridos y rendimiento por unidad y día.',
    icon: Fuel,
    color: '#F26B1D',
    columnas: ['Placa', 'Km', 'Litros', 'km/L', 'Nivel final'],
    filas: () => FLOTA_TELEMETRIA.map((u) => [u.placa, nf(u.kmHoy), nf(u.consumoHoyL), u.rendimiento, `${Math.round(u.combustiblePct)}%`]),
  },
  {
    id: 'ralenti',
    titulo: 'Ralentí',
    descripcion: 'Tiempo con motor encendido y vehículo detenido, y litros desperdiciados.',
    icon: Timer,
    color: '#5F6E84',
    columnas: ['Placa', 'Conductor', 'Ralentí', 'Litros estimados'],
    filas: () => FLOTA_TELEMETRIA.map((u) => [u.placa, u.conductor, `${u.ralentiMin} min`, nf((u.ralentiMin / 60) * 2.6, 1)]),
  },
  {
    id: 'puntaje',
    titulo: 'Puntaje de conductores',
    descripcion: 'Ranking semanal con el desglose de eventos de conducción.',
    icon: Trophy,
    color: '#0E7A54',
    columnas: ['Conductor', 'Placa', 'Puntaje', 'Km', 'Eventos'],
    filas: () =>
      PUNTAJE_CONDUCTORES.map((c) => [
        c.conductor,
        c.placa,
        c.puntaje,
        nf(c.km),
        c.frenadas + c.aceleraciones + c.giros + c.excesoVelocidad + c.excesoRpm,
      ]),
  },
  {
    id: 'eventos',
    titulo: 'Eventos de conducción',
    descripcion: 'Frenadas, aceleraciones y giros bruscos, excesos de velocidad y RPM.',
    icon: Gauge,
    color: '#4A5A70',
    columnas: ['Fecha', 'Placa', 'Conductor', 'Evento', 'Valor'],
    filas: () => EVENTOS_CONDUCCION.slice(0, 25).map((e) => [e.fecha, e.placa, e.conductor, e.tipo, e.valor]),
  },
  {
    id: 'fallas',
    titulo: 'Fallas del motor (DTC)',
    descripcion: 'Códigos de diagnóstico reportados por la ECU.',
    icon: TriangleAlert,
    color: '#C2312F',
    columnas: ['Placa', 'Código', 'Descripción', 'Severidad', 'Estado'],
    filas: () => FALLAS_DTC.map((f) => [f.placa, f.codigo, f.descripcion, f.severidad, f.estado]),
  },
  {
    id: 'horas',
    titulo: 'Horas de motor y odómetro',
    descripcion: 'Horas de motor y kilometraje real leídos del tablero.',
    icon: Clock,
    color: '#1F4FD1',
    columnas: ['Placa', 'Modelo', 'Horas motor', 'Odómetro'],
    filas: () => FLOTA_TELEMETRIA.map((u) => [u.placa, u.modelo, `${nf(u.horasMotor)} h`, `${nf(u.odometro)} km`]),
  },
];

const hoy = '2026-11-24';
const haceSiete = '2026-11-18';

export default function Reportes() {
  const [sel, setSel] = useState<ReporteDef>(REPORTES[0]);
  const [unidad, setUnidad] = useState('todas');
  const [desde, setDesde] = useState(haceSiete);
  const [hasta, setHasta] = useState(hoy);
  const [generado, setGenerado] = useState(false);

  const filas = generado
    ? sel
        .filas()
        .filter((f) => unidad === 'todas' || f.some((c) => String(c) === unidad))
    : [];

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {REPORTES.map((r) => {
          const activo = sel.id === r.id;
          return (
            <button
              key={r.id}
              onClick={() => {
                setSel(r);
                setGenerado(false);
              }}
              className={`flex items-start gap-2 rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-left shadow-[var(--shadow-card)] transition-all ${
                activo ? 'border-[var(--primary)] !bg-[var(--primary-subtle)]' : 'border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <r.icon className={`tv-icon mt-0.5 ${activo ? 'text-[var(--primary)]' : 'text-[var(--ink-subtle)]'}`} />
              <div>
                <p className="text-[13px] font-semibold text-[var(--ink)]">{r.titulo}</p>
                <p className="text-[12px] leading-snug text-[var(--ink-muted)]">{r.descripcion}</p>
              </div>
            </button>
          );
        })}
      </div>

      <Panel title={`Reporte: ${sel.titulo}`} subtitle="Elige los filtros y genera la vista previa">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--ink-muted)]">Unidad</span>
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value)}
              className="h-7 w-44 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[13px] outline-none focus:border-[var(--primary)]"
            >
              <option value="todas">Todas las unidades</option>
              {FLOTA_TELEMETRIA.map((u) => (
                <option key={u.placa} value={u.placa}>
                  {u.placa}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--ink-muted)]">Desde</span>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="h-7 rounded-md border border-[var(--border)] px-2 text-[13px] outline-none focus:border-[var(--primary)]" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--ink-muted)]">Hasta</span>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="h-7 rounded-md border border-[var(--border)] px-2 text-[13px] outline-none focus:border-[var(--primary)]" />
          </label>
          <button
            onClick={() => setGenerado(true)}
            className="tv-btn tv-btn--primary"
          >
            <FileText size={14} /> Generar
          </button>
          <button
            disabled
            title="Disponible cuando el backend envíe los datos reales de telemetría"
            className="flex h-7 cursor-not-allowed items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[13px] font-semibold text-[var(--ink-subtle)]"
          >
            <Download size={14} /> Excel
          </button>
          <button
            disabled
            title="Disponible cuando el backend envíe los datos reales de telemetría"
            className="flex h-7 cursor-not-allowed items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[13px] font-semibold text-[var(--ink-subtle)]"
          >
            <Download size={14} /> PDF
          </button>
        </div>

        <div className="mt-2.5 max-h-[calc(100vh-290px)] min-h-[90px] overflow-auto rounded-md border border-[var(--border)]">
          {!generado ? (
            <p className="px-4 py-8 text-center text-[13px] text-[var(--ink-subtle)]">Pulsa «Generar» para ver la vista previa del reporte.</p>
          ) : (
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-muted)]">
                <tr>
                  {sel.columnas.map((c) => (
                    <th key={c} className="px-4 py-2 font-medium">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filas.map((f, i) => (
                  <tr key={i} className="hover:bg-[var(--bg-subtle)]">
                    {f.map((c, j) => (
                      <td key={j} className={`px-4 py-2 tv-num ${j === 0 ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink)]'}`}>{c}</td>
                    ))}
                  </tr>
                ))}
                {filas.length === 0 && (
                  <tr>
                    <td colSpan={sel.columnas.length} className="px-4 py-8 text-center text-[var(--ink-subtle)]">Sin datos para los filtros elegidos</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </div>
  );
}
