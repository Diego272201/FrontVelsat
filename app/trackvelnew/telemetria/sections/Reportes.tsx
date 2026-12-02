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
    color: '#FB7B0F',
    columnas: ['Placa', 'Km', 'Litros', 'km/L', 'Nivel final'],
    filas: () => FLOTA_TELEMETRIA.map((u) => [u.placa, nf(u.kmHoy), nf(u.consumoHoyL), u.rendimiento, `${Math.round(u.combustiblePct)}%`]),
  },
  {
    id: 'ralenti',
    titulo: 'Ralentí',
    descripcion: 'Tiempo con motor encendido y vehículo detenido, y litros desperdiciados.',
    icon: Timer,
    color: '#64748b',
    columnas: ['Placa', 'Conductor', 'Ralentí', 'Litros estimados'],
    filas: () => FLOTA_TELEMETRIA.map((u) => [u.placa, u.conductor, `${u.ralentiMin} min`, nf((u.ralentiMin / 60) * 2.6, 1)]),
  },
  {
    id: 'puntaje',
    titulo: 'Puntaje de conductores',
    descripcion: 'Ranking semanal con el desglose de eventos de conducción.',
    icon: Trophy,
    color: '#059669',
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
    color: '#7c3aed',
    columnas: ['Fecha', 'Placa', 'Conductor', 'Evento', 'Valor'],
    filas: () => EVENTOS_CONDUCCION.slice(0, 25).map((e) => [e.fecha, e.placa, e.conductor, e.tipo, e.valor]),
  },
  {
    id: 'fallas',
    titulo: 'Fallas del motor (DTC)',
    descripcion: 'Códigos de diagnóstico reportados por la ECU.',
    icon: TriangleAlert,
    color: '#dc2626',
    columnas: ['Placa', 'Código', 'Descripción', 'Severidad', 'Estado'],
    filas: () => FALLAS_DTC.map((f) => [f.placa, f.codigo, f.descripcion, f.severidad, f.estado]),
  },
  {
    id: 'horas',
    titulo: 'Horas de motor y odómetro',
    descripcion: 'Horas de motor y kilometraje real leídos del tablero.',
    icon: Clock,
    color: '#113EB9',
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
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTES.map((r) => {
          const activo = sel.id === r.id;
          return (
            <button
              key={r.id}
              onClick={() => {
                setSel(r);
                setGenerado(false);
              }}
              className={`flex items-start gap-3 rounded-lg border bg-white p-3.5 text-left shadow-sm transition-all ${
                activo ? 'border-[#113EB9] ring-1 ring-[#113EB9]' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md" style={{ backgroundColor: `${r.color}14`, color: r.color }}>
                <r.icon size={18} />
              </div>
              <div>
                <p className="text-[13px] font-bold text-slate-800">{r.titulo}</p>
                <p className="text-[11.5px] leading-snug text-slate-500">{r.descripcion}</p>
              </div>
            </button>
          );
        })}
      </div>

      <Panel title={`Reporte: ${sel.titulo}`} subtitle="Elige los filtros y genera la vista previa">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Unidad</span>
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value)}
              className="h-8 w-44 rounded-md border border-slate-200 bg-white px-2 text-[12.5px] outline-none focus:border-[#113EB9]"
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
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Desde</span>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="h-8 rounded-md border border-slate-200 px-2 text-[12.5px] outline-none focus:border-[#113EB9]" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Hasta</span>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="h-8 rounded-md border border-slate-200 px-2 text-[12.5px] outline-none focus:border-[#113EB9]" />
          </label>
          <button
            onClick={() => setGenerado(true)}
            className="flex h-8 items-center gap-1.5 rounded-md bg-[#FB7B0F] px-4 text-[12.5px] font-semibold text-white shadow-sm hover:bg-[#e56d09]"
          >
            <FileText size={14} /> Generar
          </button>
          <button
            disabled
            title="Disponible cuando el backend envíe los datos reales de telemetría"
            className="flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-[12.5px] font-semibold text-slate-400"
          >
            <Download size={14} /> Excel
          </button>
          <button
            disabled
            title="Disponible cuando el backend envíe los datos reales de telemetría"
            className="flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-[12.5px] font-semibold text-slate-400"
          >
            <Download size={14} /> PDF
          </button>
        </div>

        <div className="mt-4 overflow-auto rounded-md border border-slate-200">
          {!generado ? (
            <p className="px-4 py-10 text-center text-[12.5px] text-slate-400">Pulsa «Generar» para ver la vista previa del reporte.</p>
          ) : (
            <table className="w-full min-w-[560px] text-left text-[12.5px]">
              <thead className="bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                <tr>
                  {sel.columnas.map((c) => (
                    <th key={c} className="px-4 py-2 font-bold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filas.map((f, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    {f.map((c, j) => (
                      <td key={j} className={`px-4 py-2 tabular-nums ${j === 0 ? 'font-semibold text-slate-800' : 'text-slate-700'}`}>{c}</td>
                    ))}
                  </tr>
                ))}
                {filas.length === 0 && (
                  <tr>
                    <td colSpan={sel.columnas.length} className="px-4 py-8 text-center text-slate-400">Sin datos para los filtros elegidos</td>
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
