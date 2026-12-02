'use client';
import React, { useMemo, useState } from 'react';
import { Droplets, Fuel, Gauge, Timer, TriangleAlert } from 'lucide-react';
import EChartTel, { AXIS_TEXT, FONT, GRID_LINE, tooltipBase } from '../EChartTel';
import { FuelBar, KpiCard, Panel, nf } from '../ui';
import {
  CONSUMO_7_DIAS,
  EVENTOS_COMBUSTIBLE,
  FLOTA_TELEMETRIA,
  LITROS_POR_GALON,
  PRECIO_DIESEL,
  serie24h,
} from '../telemetriaData';

const LITROS_RALENTI_POR_HORA = 2.6;

export default function Combustible() {
  const [placa, setPlaca] = useState(FLOTA_TELEMETRIA[1].placa);
  const litrosSemana = CONSUMO_7_DIAS.reduce((s, d) => s + d.litros, 0);
  const kmSemana = CONSUMO_7_DIAS.reduce((s, d) => s + d.km, 0);
  const costoSemana = (litrosSemana / LITROS_POR_GALON) * PRECIO_DIESEL;
  const ralentiL = (FLOTA_TELEMETRIA.reduce((s, u) => s + u.ralentiMin, 0) / 60) * LITROS_RALENTI_POR_HORA * 7;
  const sospechosas = EVENTOS_COMBUSTIBLE.filter((e) => e.tipo === 'Descarga sospechosa');

  const ranking = useMemo(
    () => [...FLOTA_TELEMETRIA].sort((a, b) => a.rendimiento - b.rendimiento),
    [],
  );

  const rendimientoOption = useMemo(
    () => ({
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 92, right: 36, top: 8, bottom: 22 },
      xAxis: { type: 'value', min: 0, max: 5, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { lineStyle: { color: GRID_LINE } } },
      yAxis: {
        type: 'category',
        data: ranking.map((u) => u.placa),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: '#334155', fontSize: 11, fontWeight: 600 },
      },
      series: [
        {
          type: 'bar',
          name: 'km/L',
          barWidth: 10,
          data: ranking.map((u) => ({
            value: u.rendimiento,
            itemStyle: { color: u.rendimiento < 3 ? '#dc2626' : u.rendimiento < 3.5 ? '#f59e0b' : '#10b981', borderRadius: [0, 3, 3, 0] },
          })),
          label: { show: true, position: 'right', color: '#334155', fontSize: 10.5, formatter: '{c}' },
          markLine: {
            symbol: 'none',
            label: { formatter: 'Meta 3.5', color: '#64748b', fontSize: 10 },
            lineStyle: { color: '#64748b', type: 'dashed' },
            data: [{ xAxis: 3.5 }],
          },
        },
      ],
    }),
    [ranking],
  );

  const nivelOption = useMemo(() => {
    const s = serie24h(placa);
    return {
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis', valueFormatter: (v: number) => `${v}%` },
      grid: { left: 40, right: 16, top: 16, bottom: 26 },
      xAxis: {
        type: 'category',
        data: s.puntos.map((p) => p.hora),
        axisLabel: { color: AXIS_TEXT, fontSize: 10.5, interval: 5 },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
      },
      yAxis: { type: 'value', min: 0, max: 100, axisLabel: { color: AXIS_TEXT, fontSize: 10.5, formatter: '{value}%' }, splitLine: { lineStyle: { color: GRID_LINE } } },
      series: [
        {
          name: 'Nivel',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.5, color: '#FB7B0F' },
          areaStyle: { color: 'rgba(251,123,15,0.12)' },
          data: s.puntos.map((p) => p.combustible),
          markPoint: {
            symbol: 'pin',
            symbolSize: 40,
            label: { fontSize: 9, color: '#fff' },
            data: [
              { coord: [s.recarga, s.puntos[s.recarga].combustible], value: 'Carga', itemStyle: { color: '#10b981' } },
              ...(s.caida >= 0 ? [{ coord: [s.caida, s.puntos[s.caida].combustible], value: 'Caída', itemStyle: { color: '#dc2626' } }] : []),
            ],
          },
          markLine: {
            symbol: 'none',
            label: { formatter: 'Reserva', color: '#dc2626', fontSize: 10, position: 'insideEndTop' },
            lineStyle: { color: '#dc2626', type: 'dashed' },
            data: [{ yAxis: 20 }],
          },
        },
      ],
    };
  }, [placa]);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={Fuel} label="Consumo 7 días" value={nf(litrosSemana)} unit="L" trend={-3.1} trendGoodWhenUp={false} hint="vs. semana anterior" accent="#FB7B0F" />
        <KpiCard icon={Gauge} label="Rendimiento promedio" value={nf(kmSemana / litrosSemana, 2)} unit="km/L" trend={1.8} hint={`${nf(kmSemana)} km recorridos`} accent="#0891b2" />
        <KpiCard icon={Droplets} label="Costo estimado 7 días" value={`S/ ${nf(costoSemana)}`} hint={`Diésel a S/ ${PRECIO_DIESEL}/gal (referencial)`} accent="#113EB9" />
        <KpiCard icon={Timer} label="Desperdicio por ralentí" value={nf(ralentiL)} unit="L" hint={`≈ S/ ${nf((ralentiL / LITROS_POR_GALON) * PRECIO_DIESEL)} en 7 días`} accent="#64748b" />
      </div>

      {sospechosas.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[12.5px] text-red-800">
          <TriangleAlert size={17} className="mt-0.5 flex-shrink-0 text-red-600" />
          <p>
            <b>{sospechosas.length} descargas sospechosas</b> de combustible en las últimas 48 h (caída brusca del nivel con el
            vehículo detenido): {sospechosas.map((e) => `${e.placa} (${e.litros} L)`).join(', ')}.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-5">
        <Panel
          title="Nivel de combustible · 24 h"
          subtitle="Lectura del sensor del tanque vía CAN"
          className="xl:col-span-3"
          right={
            <select
              value={placa}
              onChange={(e) => setPlaca(e.target.value)}
              className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[12px] font-semibold text-slate-700 outline-none focus:border-[#113EB9]"
            >
              {FLOTA_TELEMETRIA.map((u) => (
                <option key={u.placa} value={u.placa}>
                  {u.placa}
                </option>
              ))}
            </select>
          }
        >
          <EChartTel option={nivelOption} height={280} />
        </Panel>
        <Panel title="Rendimiento por unidad" subtitle="km/L hoy · menor a mayor" className="xl:col-span-2">
          <div className="max-h-[280px] overflow-y-auto">
            <EChartTel option={rendimientoOption} height={ranking.length * 22 + 30} />
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-5">
        <Panel title="Consumo por unidad" subtitle="Hoy" className="xl:col-span-3" bodyClassName="p-0">
          <div className="max-h-[340px] overflow-auto">
            <table className="w-full min-w-[620px] text-left text-[12.5px]">
              <thead className="sticky top-0 bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-bold">Placa</th>
                  <th className="px-2 py-2 font-bold">Nivel actual</th>
                  <th className="px-2 py-2 text-right font-bold">Km hoy</th>
                  <th className="px-2 py-2 text-right font-bold">Litros</th>
                  <th className="px-2 py-2 text-right font-bold">km/L</th>
                  <th className="px-4 py-2 text-right font-bold">Ralentí</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {FLOTA_TELEMETRIA.map((u) => (
                  <tr key={u.placa} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-bold text-slate-800">{u.placa}</td>
                    <td className="px-2 py-2"><FuelBar pct={u.combustiblePct} /></td>
                    <td className="px-2 py-2 text-right tabular-nums">{nf(u.kmHoy)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{nf(u.consumoHoyL)}</td>
                    <td className={`px-2 py-2 text-right font-semibold tabular-nums ${u.rendimiento < 3 ? 'text-red-600' : 'text-slate-800'}`}>{u.rendimiento}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{u.ralentiMin} min</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Cargas y descargas" subtitle="Detectadas por variación del nivel" className="xl:col-span-2" bodyClassName="p-0">
          <ul className="divide-y divide-slate-100">
            {EVENTOS_COMBUSTIBLE.map((e, i) => {
              const sosp = e.tipo === 'Descarga sospechosa';
              return (
                <li key={i} className="flex items-start gap-3 px-4 py-2.5">
                  <span className={`mt-1 h-2 w-2 flex-shrink-0 rounded-full ${sosp ? 'bg-red-500' : 'bg-emerald-500'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-slate-800">
                      {e.placa} · <span className={sosp ? 'text-red-700' : 'text-emerald-700'}>{e.tipo}</span>
                    </p>
                    <p className="truncate text-[11.5px] text-slate-500">{e.ubicacion}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-[13px] font-bold tabular-nums ${sosp ? 'text-red-700' : 'text-emerald-700'}`}>
                      {sosp ? '−' : '+'}
                      {e.litros} L
                    </p>
                    <p className="text-[11px] text-slate-400">{e.fecha}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
