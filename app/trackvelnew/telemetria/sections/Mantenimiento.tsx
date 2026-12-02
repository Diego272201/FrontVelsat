'use client';
import React from 'react';
import { Clock, TriangleAlert, Wrench } from 'lucide-react';
import { KpiCard, Panel, nf } from '../ui';
import { FALLAS_DTC, FLOTA_TELEMETRIA, MANTENIMIENTOS, Severidad } from '../telemetriaData';

const SEV: Record<Severidad, string> = {
  Alta: 'bg-red-50 text-red-700 ring-red-200',
  Media: 'bg-amber-50 text-amber-700 ring-amber-200',
  Baja: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const ESTADO_FALLA: Record<string, string> = {
  Activa: 'text-red-700',
  Intermitente: 'text-amber-700',
  Resuelta: 'text-emerald-700',
};

export default function Mantenimiento() {
  const activas = FALLAS_DTC.filter((f) => f.estado !== 'Resuelta');
  const vencidos = MANTENIMIENTOS.filter((m) => m.recorridoKm >= m.cadaKm).length;
  const proximos = MANTENIMIENTOS.filter((m) => m.recorridoKm / m.cadaKm >= 0.85 && m.recorridoKm < m.cadaKm).length;
  const bateriaBaja = FLOTA_TELEMETRIA.filter((u) => !u.ignicion && u.bateriaV < 12.3);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={TriangleAlert} label="Fallas activas (DTC)" value={activas.length} hint={`${activas.filter((f) => f.severidad === 'Alta').length} de severidad alta`} accent="#dc2626" />
        <KpiCard icon={Wrench} label="Mantenimientos vencidos" value={vencidos} hint="por kilometraje" accent="#dc2626" />
        <KpiCard icon={Clock} label="Próximos (≥ 85 %)" value={proximos} hint="programar esta semana" accent="#d97706" />
        <KpiCard icon={Wrench} label="Batería baja (apagado)" value={bateriaBaja.length} hint="< 12.3 V con motor apagado" accent="#64748b" />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-5">
        <Panel title="Códigos de falla (DTC)" subtitle="Leídos de la ECU por CAN / OBD" className="xl:col-span-3" bodyClassName="p-0">
          <div className="overflow-auto">
            <table className="w-full min-w-[640px] text-left text-[12.5px]">
              <thead className="bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-bold">Placa</th>
                  <th className="px-2 py-2 font-bold">Código</th>
                  <th className="px-2 py-2 font-bold">Descripción</th>
                  <th className="px-2 py-2 font-bold">Severidad</th>
                  <th className="px-2 py-2 font-bold">Estado</th>
                  <th className="px-4 py-2 font-bold">Detectado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {FALLAS_DTC.map((f) => (
                  <tr key={f.placa + f.codigo} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-bold text-slate-800">{f.placa}</td>
                    <td className="px-2 py-2 font-mono text-[12px] font-semibold text-slate-700">{f.codigo}</td>
                    <td className="px-2 py-2 text-slate-700">{f.descripcion}</td>
                    <td className="px-2 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${SEV[f.severidad]}`}>{f.severidad}</span>
                    </td>
                    <td className={`px-2 py-2 text-[12px] font-semibold ${ESTADO_FALLA[f.estado]}`}>{f.estado}</td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-slate-500">{f.detectado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Plan de mantenimiento" subtitle="Según odómetro CAN" className="xl:col-span-2" bodyClassName="p-0">
          <ul className="divide-y divide-slate-100">
            {MANTENIMIENTOS.map((m) => {
              const pct = Math.min(100, (m.recorridoKm / m.cadaKm) * 100);
              const color = pct >= 100 ? '#dc2626' : pct >= 85 ? '#f59e0b' : '#10b981';
              const restante = m.cadaKm - m.recorridoKm;
              return (
                <li key={m.placa} className="px-4 py-2.5">
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <p className="text-[12.5px] font-bold text-slate-800">
                      {m.placa} <span className="font-normal text-slate-500">· {m.servicio}</span>
                    </p>
                    <span className="whitespace-nowrap text-[11.5px] font-semibold tabular-nums" style={{ color }}>
                      {restante > 0 ? `faltan ${nf(restante)} km` : `vencido ${nf(-restante)} km`}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                    {nf(m.recorridoKm)} / {nf(m.cadaKm)} km
                  </p>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
