'use client';
import React, { useMemo } from 'react';
import { Activity, ChevronRight, Fuel, Gauge, Siren, Timer, Trophy, Truck } from 'lucide-react';
import EChartTel, { AXIS_TEXT, FONT, GRID_LINE, tooltipBase } from '../EChartTel';
import { EstadoBadge, FuelBar, KpiCard, Panel, nf, tempClass } from '../ui';
import {
  COLOR_EVENTO,
  CONSUMO_7_DIAS,
  EVENTOS_CONDUCCION,
  FALLAS_DTC,
  FLOTA_TELEMETRIA,
  PUNTAJE_CONDUCTORES,
  TIPOS_EVENTO,
  colorPuntaje,
} from '../telemetriaData';
import type { Seccion } from '../TelemetriaView';

export default function Resumen({ goTo }: { goTo: (s: Seccion, unidad?: string) => void }) {
  const flota = FLOTA_TELEMETRIA;
  const enLinea = flota.filter((u) => u.estado !== 'Sin señal').length;
  const enMarcha = flota.filter((u) => u.estado === 'En marcha').length;
  const consumoHoy = flota.reduce((s, u) => s + u.consumoHoyL, 0);
  const kmHoy = flota.reduce((s, u) => s + u.kmHoy, 0);
  const ralentiH = flota.reduce((s, u) => s + u.ralentiMin, 0) / 60;
  const puntajeFlota = Math.round(
    PUNTAJE_CONDUCTORES.reduce((s, c) => s + c.puntaje, 0) / PUNTAJE_CONDUCTORES.length,
  );
  const fallasActivas = FALLAS_DTC.filter((f) => f.estado !== 'Resuelta').length;

  const consumoOption = useMemo(
    () => ({
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis' },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: AXIS_TEXT, fontSize: 11 } },
      grid: { left: 44, right: 44, top: 30, bottom: 24 },
      xAxis: {
        type: 'category',
        data: CONSUMO_7_DIAS.map((d) => d.dia),
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisTick: { show: false },
        axisLabel: { color: AXIS_TEXT, fontSize: 11 },
      },
      yAxis: [
        { type: 'value', name: 'L', nameTextStyle: { color: AXIS_TEXT }, axisLabel: { color: AXIS_TEXT, fontSize: 11 }, splitLine: { lineStyle: { color: GRID_LINE } } },
        { type: 'value', name: 'km/L', nameTextStyle: { color: AXIS_TEXT }, min: 2, max: 5, axisLabel: { color: AXIS_TEXT, fontSize: 11 }, splitLine: { show: false } },
      ],
      series: [
        {
          name: 'Litros consumidos',
          type: 'bar',
          barWidth: '46%',
          itemStyle: { color: '#113EB9', borderRadius: [3, 3, 0, 0] },
          data: CONSUMO_7_DIAS.map((d) => d.litros),
        },
        {
          name: 'Rendimiento (km/L)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 6,
          itemStyle: { color: '#FB7B0F' },
          lineStyle: { width: 2.5 },
          data: CONSUMO_7_DIAS.map((d) => Math.round((d.km / d.litros) * 100) / 100),
        },
      ],
    }),
    [],
  );

  const eventosOption = useMemo(() => {
    const counts = TIPOS_EVENTO.map((t) => ({
      name: t,
      value: EVENTOS_CONDUCCION.filter((e) => e.tipo === t).length,
      itemStyle: { color: COLOR_EVENTO[t] },
    }));
    return {
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      legend: {
        orient: 'vertical',
        right: 0,
        top: 'middle',
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#334155', fontSize: 11.5 },
      },
      series: [
        {
          type: 'pie',
          radius: ['52%', '78%'],
          center: ['30%', '50%'],
          avoidLabelOverlap: true,
          label: {
            show: true,
            position: 'center',
            formatter: () => `{a|${EVENTOS_CONDUCCION.length}}\n{b|eventos hoy}`,
            rich: {
              a: { fontSize: 22, fontWeight: 700, color: '#0f172a', fontFamily: FONT },
              b: { fontSize: 11, color: AXIS_TEXT, fontFamily: FONT },
            },
          },
          emphasis: { scale: false, label: { show: true } },
          itemStyle: { borderColor: '#fff', borderWidth: 2 },
          data: counts,
        },
      ],
    };
  }, []);

  const top = PUNTAJE_CONDUCTORES.slice(0, 5);
  const bottom = PUNTAJE_CONDUCTORES.slice(-5).reverse();

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard icon={Truck} label="Unidades con telemetría" value={flota.length} hint={`${enLinea} en línea · ${enMarcha} en marcha`} />
        <KpiCard icon={Fuel} label="Consumo hoy" value={nf(consumoHoy)} unit="L" trend={-4.2} trendGoodWhenUp={false} hint="vs. ayer" accent="#FB7B0F" />
        <KpiCard icon={Gauge} label="Rendimiento flota" value={nf(kmHoy / consumoHoy, 2)} unit="km/L" trend={2.1} hint="vs. ayer" accent="#0891b2" />
        <KpiCard icon={Timer} label="Ralentí hoy" value={nf(ralentiH, 1)} unit="h" hint={`≈ ${nf(ralentiH * 2.6)} L desperdiciados`} accent="#64748b" />
        <KpiCard icon={Trophy} label="Puntaje de flota" value={puntajeFlota} unit="/100" trend={1.2} hint="vs. semana anterior" accent="#059669" />
        <KpiCard icon={Siren} label="Alertas activas" value={fallasActivas + 3} hint={`${fallasActivas} fallas DTC · 3 combustible`} accent="#dc2626" />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-5">
        <Panel title="Consumo de combustible" subtitle="Últimos 7 días · toda la flota con telemetría" className="xl:col-span-3">
          <EChartTel option={consumoOption} height={260} />
        </Panel>
        <Panel
          title="Eventos de conducción"
          subtitle="Hoy, por tipo"
          className="xl:col-span-2"
          right={
            <button onClick={() => goTo('eventos')} className="flex items-center gap-0.5 text-[12px] font-semibold text-[#113EB9] hover:underline">
              Ver todos <ChevronRight size={14} />
            </button>
          }
        >
          <EChartTel option={eventosOption} height={260} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Panel
          title="Estado en vivo"
          subtitle="Datos leídos del bus CAN"
          className="xl:col-span-2"
          bodyClassName="p-0"
          right={
            <button onClick={() => goTo('unidades')} className="flex items-center gap-0.5 text-[12px] font-semibold text-[#113EB9] hover:underline">
              Ver unidades <ChevronRight size={14} />
            </button>
          }
        >
          <div className="max-h-[360px] overflow-auto">
            <table className="w-full min-w-[720px] text-left text-[12.5px]">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-bold">Placa</th>
                  <th className="px-2 py-2 font-bold">Estado</th>
                  <th className="px-2 py-2 text-right font-bold">Vel.</th>
                  <th className="px-2 py-2 text-right font-bold">RPM</th>
                  <th className="px-2 py-2 font-bold">Combustible</th>
                  <th className="px-2 py-2 text-right font-bold">Temp.</th>
                  <th className="px-2 py-2 text-right font-bold">Batería</th>
                  <th className="px-4 py-2 text-right font-bold">Fallas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flota.map((u) => (
                  <tr key={u.placa} onClick={() => goTo('unidades', u.placa)} className="cursor-pointer hover:bg-blue-50/50">
                    <td className="px-4 py-2">
                      <p className="font-bold text-slate-800">{u.placa}</p>
                      <p className="text-[11px] text-slate-500">{u.conductor}</p>
                    </td>
                    <td className="px-2 py-2"><EstadoBadge estado={u.estado} /></td>
                    <td className="px-2 py-2 text-right tabular-nums">{u.velocidad} <span className="text-slate-400">km/h</span></td>
                    <td className="px-2 py-2 text-right tabular-nums">{nf(u.rpm)}</td>
                    <td className="px-2 py-2"><FuelBar pct={u.combustiblePct} /></td>
                    <td className={`px-2 py-2 text-right tabular-nums ${tempClass(u.tempMotor)}`}>{u.tempMotor} °C</td>
                    <td className="px-2 py-2 text-right tabular-nums">{u.bateriaV.toFixed(1)} V</td>
                    <td className="px-4 py-2 text-right">
                      {u.fallas > 0 ? (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-red-700">{u.fallas} DTC</span>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Puntaje de conductores"
          subtitle="Semana actual"
          right={
            <button onClick={() => goTo('puntaje')} className="flex items-center gap-0.5 text-[12px] font-semibold text-[#113EB9] hover:underline">
              Ranking <ChevronRight size={14} />
            </button>
          }
        >
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
            <Trophy size={13} /> Mejores
          </p>
          <ul className="mb-3 flex flex-col gap-1">
            {top.map((c, i) => (
              <ScoreRow key={c.conductor} pos={i + 1} nombre={c.conductor} placa={c.placa} puntaje={c.puntaje} />
            ))}
          </ul>
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-red-700">
            <Activity size={13} /> Requieren atención
          </p>
          <ul className="flex flex-col gap-1">
            {bottom.map((c, i) => (
              <ScoreRow key={c.conductor} pos={PUNTAJE_CONDUCTORES.length - i} nombre={c.conductor} placa={c.placa} puntaje={c.puntaje} />
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function ScoreRow({ pos, nombre, placa, puntaje }: { pos: number; nombre: string; placa: string; puntaje: number }) {
  const c = colorPuntaje(puntaje);
  return (
    <li className="flex items-center gap-2.5 rounded-md px-1.5 py-1 hover:bg-slate-50">
      <span className="w-5 text-right text-[11px] font-bold text-slate-400">{pos}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-slate-800">{nombre}</p>
        <p className="text-[11px] text-slate-500">{placa}</p>
      </div>
      <span className={`rounded-md px-2 py-0.5 text-[12.5px] font-bold tabular-nums ring-1 ring-inset ${c.bg} ${c.text} ${c.ring}`}>
        {puntaje}
      </span>
    </li>
  );
}
