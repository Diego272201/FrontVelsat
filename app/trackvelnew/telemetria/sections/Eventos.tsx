'use client';
import React, { useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import EChartTel, { AXIS_TEXT, FONT, GRID_LINE, tooltipBase } from '../EChartTel';
import { Panel } from '../ui';
import { COLOR_EVENTO, EVENTOS_CONDUCCION, TIPOS_EVENTO, TipoEvento } from '../telemetriaData';

export default function Eventos() {
  const [tipo, setTipo] = useState<TipoEvento | 'Todos'>('Todos');
  const [query, setQuery] = useState('');

  const filtrados = EVENTOS_CONDUCCION.filter(
    (e) =>
      (tipo === 'Todos' || e.tipo === tipo) &&
      (e.placa.toLowerCase().includes(query.toLowerCase()) || e.conductor.toLowerCase().includes(query.toLowerCase())),
  );

  const porHoraOption = useMemo(() => {
    const horas = Array.from({ length: 24 }, (_, h) => h);
    return {
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: AXIS_TEXT, fontSize: 11 } },
      grid: { left: 32, right: 12, top: 12, bottom: 54 },
      xAxis: {
        type: 'category',
        data: horas.map((h) => `${String(h).padStart(2, '0')}h`),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: AXIS_TEXT, fontSize: 10.5, interval: 1 },
      },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { lineStyle: { color: GRID_LINE } } },
      series: TIPOS_EVENTO.map((t) => ({
        name: t,
        type: 'bar',
        stack: 'eventos',
        barWidth: '62%',
        itemStyle: { color: COLOR_EVENTO[t] },
        data: horas.map((h) => EVENTOS_CONDUCCION.filter((e) => e.tipo === t && e.hora === h).length),
      })),
    };
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {TIPOS_EVENTO.map((t) => {
          const n = EVENTOS_CONDUCCION.filter((e) => e.tipo === t).length;
          const activo = tipo === t;
          return (
            <button
              key={t}
              onClick={() => setTipo(activo ? 'Todos' : t)}
              className={`rounded-lg border bg-white p-3 text-left shadow-sm transition-all ${
                activo ? 'border-transparent ring-2' : 'border-slate-200 hover:border-slate-300'
              }`}
              style={activo ? ({ '--tw-ring-color': COLOR_EVENTO[t] } as React.CSSProperties) : undefined}
            >
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLOR_EVENTO[t] }} />
                {t}
              </span>
              <span className="mt-1 block text-[22px] font-bold tabular-nums text-slate-900">{n}</span>
            </button>
          );
        })}
      </div>

      <Panel title="Eventos por hora del día" subtitle="Hoy · apilado por tipo">
        <EChartTel option={porHoraOption} height={240} />
      </Panel>

      <Panel
        title={`Detalle de eventos${tipo !== 'Todos' ? ` · ${tipo}` : ''}`}
        subtitle={`${filtrados.length} eventos`}
        bodyClassName="p-0"
        right={
          <div className="flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 focus-within:border-[#113EB9] focus-within:bg-white">
            <Search size={13} className="text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Placa o conductor"
              className="w-36 bg-transparent text-[12px] outline-none placeholder:text-slate-400"
            />
          </div>
        }
      >
        <div className="max-h-[460px] overflow-auto">
          <table className="w-full min-w-[760px] text-left text-[12.5px]">
            <thead className="sticky top-0 bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 font-bold">Fecha</th>
                <th className="px-2 py-2 font-bold">Tipo</th>
                <th className="px-2 py-2 font-bold">Placa</th>
                <th className="px-2 py-2 font-bold">Conductor</th>
                <th className="px-2 py-2 font-bold">Valor</th>
                <th className="px-4 py-2 font-bold">Ubicación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtrados.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums text-slate-600">{e.fecha}</td>
                  <td className="px-2 py-2">
                    <span
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: `${COLOR_EVENTO[e.tipo]}14`, color: COLOR_EVENTO[e.tipo] }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: COLOR_EVENTO[e.tipo] }} />
                      {e.tipo}
                    </span>
                  </td>
                  <td className="px-2 py-2 font-bold text-slate-800">{e.placa}</td>
                  <td className="px-2 py-2 text-slate-700">{e.conductor}</td>
                  <td className="whitespace-nowrap px-2 py-2 font-semibold tabular-nums text-slate-800">{e.valor}</td>
                  <td className="px-4 py-2 text-slate-500">
                    <span className="flex items-center gap-1">
                      <MapPin size={12} className="flex-shrink-0" />
                      {e.ubicacion}
                    </span>
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">Sin eventos</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
