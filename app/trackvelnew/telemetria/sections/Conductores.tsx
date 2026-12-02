'use client';
import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Info, Trophy, TrendingDown, TrendingUp, Users } from 'lucide-react';
import EChartTel, { AXIS_TEXT, FONT, GRID_LINE, tooltipBase } from '../EChartTel';
import { KpiCard, Panel, nf } from '../ui';
import { PUNTAJE_CONDUCTORES, PUNTAJE_FLOTA_SEMANAL, PuntajeConductor, colorPuntaje } from '../telemetriaData';

type Orden = 'puntaje' | 'km' | 'eventos';

const totalEventos = (c: PuntajeConductor) =>
  c.frenadas + c.aceleraciones + c.giros + c.excesoVelocidad + c.excesoRpm;

export default function Conductores() {
  const [orden, setOrden] = useState<Orden>('puntaje');
  const [sel, setSel] = useState<PuntajeConductor>(PUNTAJE_CONDUCTORES[0]);

  const lista = useMemo(() => {
    const l = [...PUNTAJE_CONDUCTORES];
    if (orden === 'km') l.sort((a, b) => b.km - a.km);
    else if (orden === 'eventos') l.sort((a, b) => totalEventos(b) - totalEventos(a));
    return l;
  }, [orden]);

  const promedio = Math.round(PUNTAJE_CONDUCTORES.reduce((s, c) => s + c.puntaje, 0) / PUNTAJE_CONDUCTORES.length);
  const excelentes = PUNTAJE_CONDUCTORES.filter((c) => c.puntaje >= 85).length;
  const riesgo = PUNTAJE_CONDUCTORES.filter((c) => c.puntaje < 55).length;

  const tendenciaOption = useMemo(
    () => ({
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis' },
      grid: { left: 36, right: 14, top: 14, bottom: 24 },
      xAxis: {
        type: 'category',
        data: PUNTAJE_FLOTA_SEMANAL.map((s) => s.semana),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: AXIS_TEXT, fontSize: 10.5 },
      },
      yAxis: { type: 'value', min: 60, max: 100, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { lineStyle: { color: GRID_LINE } } },
      series: [
        {
          type: 'line',
          name: 'Puntaje flota',
          smooth: true,
          symbolSize: 7,
          itemStyle: { color: '#059669' },
          lineStyle: { width: 2.5 },
          areaStyle: { color: 'rgba(5,150,105,0.10)' },
          data: PUNTAJE_FLOTA_SEMANAL.map((s) => s.puntaje),
        },
      ],
    }),
    [],
  );

  const desglose = [
    { label: 'Frenadas bruscas', value: sel.frenadas, peso: 1.6 },
    { label: 'Aceleraciones bruscas', value: sel.aceleraciones, peso: 1.2 },
    { label: 'Giros bruscos', value: sel.giros, peso: 1.0 },
    { label: 'Excesos de velocidad', value: sel.excesoVelocidad, peso: 2.0 },
    { label: 'Excesos de RPM', value: sel.excesoRpm, peso: 0.8 },
  ];
  const maxDesglose = Math.max(...desglose.map((d) => d.value), 1);
  const cs = colorPuntaje(sel.puntaje);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={Trophy} label="Puntaje promedio" value={promedio} unit="/100" trend={1.2} hint="vs. semana anterior" accent="#059669" />
        <KpiCard icon={Users} label="Conductores evaluados" value={PUNTAJE_CONDUCTORES.length} hint="con unidad con telemetría" />
        <KpiCard icon={TrendingUp} label="Excelentes (≥ 85)" value={excelentes} accent="#059669" hint="conductores" />
        <KpiCard icon={TrendingDown} label="En riesgo (< 55)" value={riesgo} accent="#dc2626" hint="requieren capacitación" />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Panel
          title="Ranking de conductores"
          subtitle="Semana actual · clic en un conductor para ver el detalle"
          className="xl:col-span-2"
          bodyClassName="p-0"
          right={
            <div className="flex items-center gap-1.5">
              <ArrowUpDown size={13} className="text-slate-400" />
              <select
                value={orden}
                onChange={(e) => setOrden(e.target.value as Orden)}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[12px] font-semibold text-slate-700 outline-none focus:border-[#113EB9]"
              >
                <option value="puntaje">Por puntaje</option>
                <option value="km">Por km recorridos</option>
                <option value="eventos">Por eventos</option>
              </select>
            </div>
          }
        >
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[760px] text-left text-[12.5px]">
              <thead className="sticky top-0 bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-bold">#</th>
                  <th className="px-2 py-2 font-bold">Conductor</th>
                  <th className="px-2 py-2 font-bold">Puntaje</th>
                  <th className="px-2 py-2 text-right font-bold">Km</th>
                  <th className="px-2 py-2 text-right font-bold" title="Frenadas bruscas">Fren.</th>
                  <th className="px-2 py-2 text-right font-bold" title="Aceleraciones bruscas">Acel.</th>
                  <th className="px-2 py-2 text-right font-bold" title="Giros bruscos">Giros</th>
                  <th className="px-2 py-2 text-right font-bold" title="Excesos de velocidad">Vel.</th>
                  <th className="px-2 py-2 text-right font-bold" title="Excesos de RPM">RPM</th>
                  <th className="px-4 py-2 text-right font-bold">Tend.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map((c, i) => {
                  const col = colorPuntaje(c.puntaje);
                  return (
                    <tr
                      key={c.conductor}
                      onClick={() => setSel(c)}
                      className={`cursor-pointer ${sel.conductor === c.conductor ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="px-4 py-2 font-bold text-slate-400">{i + 1}</td>
                      <td className="px-2 py-2">
                        <p className="font-semibold text-slate-800">{c.conductor}</p>
                        <p className="text-[11px] text-slate-500">{c.placa}</p>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full" style={{ width: `${c.puntaje}%`, backgroundColor: col.hex }} />
                          </div>
                          <span className={`font-bold tabular-nums ${col.text}`}>{c.puntaje}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{nf(c.km)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.frenadas}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.aceleraciones}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.giros}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.excesoVelocidad}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.excesoRpm}</td>
                      <td className={`px-4 py-2 text-right font-semibold tabular-nums ${c.tendencia >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {c.tendencia > 0 ? '+' : ''}
                        {c.tendencia}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel title={sel.conductor} subtitle={`${sel.placa} · ${nf(sel.km)} km esta semana`}>
            <div className="mb-4 flex items-center gap-4">
              <div className={`flex h-20 w-20 flex-col items-center justify-center rounded-full ring-4 ${cs.bg} ${cs.ring}`}>
                <span className={`text-[26px] font-bold leading-none tabular-nums ${cs.text}`}>{sel.puntaje}</span>
                <span className="text-[10px] font-semibold text-slate-500">/ 100</span>
              </div>
              <div>
                <p className={`text-[15px] font-bold ${cs.text}`}>{cs.label}</p>
                <p className="text-[12px] text-slate-500">
                  {nf((totalEventos(sel) / sel.km) * 100, 2)} eventos cada 100 km
                </p>
                <p className="text-[12px] text-slate-500">Ralentí: {nf(sel.ralentiMin)} min</p>
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {desglose.map((d) => (
                <li key={d.label}>
                  <div className="mb-0.5 flex justify-between text-[12px]">
                    <span className="text-slate-600">{d.label}</span>
                    <span className="font-semibold tabular-nums text-slate-800">{d.value}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#113EB9]" style={{ width: `${(d.value / maxDesglose) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Evolución del puntaje de flota" subtitle="Últimas 8 semanas">
            <EChartTel option={tendenciaOption} height={170} />
          </Panel>

          <div className="flex gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-[11.5px] leading-relaxed text-blue-900">
            <Info size={15} className="mt-0.5 flex-shrink-0 text-blue-600" />
            <p>
              El puntaje parte de 100 y descuenta por cada evento cada 1.000 km (exceso de velocidad pesa más que una frenada
              brusca) y por las horas de ralentí. Los eventos los detecta el acelerómetro del equipo Teltonika (Eco-Driving).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
