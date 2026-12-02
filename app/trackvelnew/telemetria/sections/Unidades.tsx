'use client';
import React, { useMemo, useState } from 'react';
import { BatteryMedium, Clock, Cpu, Fuel, Gauge, Power, Search, Thermometer, TriangleAlert } from 'lucide-react';
import EChartTel, { AXIS_TEXT, FONT, GRID_LINE, tooltipBase } from '../EChartTel';
import { EstadoBadge, Panel, fuelColor, nf, tempClass } from '../ui';
import { FALLAS_DTC, FLOTA_TELEMETRIA, UnidadTelemetria, serie24h } from '../telemetriaData';

function gaugeOption(value: number, max: number, unit: string, color: string, splits: [number, string][]) {
  return {
    series: [
      {
        type: 'gauge',
        min: 0,
        max,
        startAngle: 210,
        endAngle: -30,
        radius: '96%',
        center: ['50%', '58%'],
        progress: { show: true, width: 10, itemStyle: { color } },
        axisLine: { lineStyle: { width: 10, color: splits.map(([p, c]) => [p, c]) } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        pointer: { show: false },
        anchor: { show: false },
        title: { show: false },
        detail: {
          valueAnimation: false,
          offsetCenter: [0, '8%'],
          fontSize: 20,
          fontWeight: 700,
          fontFamily: FONT,
          color: '#0f172a',
          formatter: (v: number) => `{v|${nf(v)}}\n{u|${unit}}`,
          rich: {
            v: { fontSize: 20, fontWeight: 700, color: '#0f172a', fontFamily: FONT },
            u: { fontSize: 11, color: AXIS_TEXT, fontFamily: FONT, padding: [2, 0, 0, 0] },
          },
        },
        data: [{ value }],
      },
    ],
  };
}

export default function Unidades({ unidadInicial }: { unidadInicial?: string }) {
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState<string>(
    FLOTA_TELEMETRIA.find((u) => u.placa === unidadInicial?.toUpperCase())?.placa ?? FLOTA_TELEMETRIA[0].placa,
  );
  const lista = FLOTA_TELEMETRIA.filter(
    (u) =>
      u.placa.toLowerCase().includes(query.toLowerCase()) ||
      u.conductor.toLowerCase().includes(query.toLowerCase()),
  );
  const unidad = FLOTA_TELEMETRIA.find((u) => u.placa === sel)!;

  return (
    <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-[300px_1fr]">
      <Panel bodyClassName="p-0" className="lg:max-h-[calc(100vh-120px)]">
        <div className="border-b border-slate-100 p-2.5">
          <div className="flex h-8 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 focus-within:border-[#113EB9] focus-within:bg-white">
            <Search size={14} className="text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar placa o conductor"
              className="h-full w-full bg-transparent text-[12.5px] outline-none placeholder:text-slate-400"
            />
          </div>
        </div>
        <ul className="max-h-[320px] overflow-y-auto lg:max-h-none">
          {lista.map((u) => (
            <li key={u.placa}>
              <button
                onClick={() => setSel(u.placa)}
                className={`flex w-full items-center gap-2.5 border-l-[3px] px-3 py-2 text-left transition-colors ${
                  sel === u.placa ? 'border-[#FB7B0F] bg-blue-50/70' : 'border-transparent hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-bold text-slate-800">{u.placa}</p>
                  <p className="truncate text-[11px] text-slate-500">{u.conductor}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <EstadoBadge estado={u.estado} />
                  <span className="flex items-center gap-1 text-[11px] font-semibold tabular-nums text-slate-600">
                    <Fuel size={11} style={{ color: fuelColor(u.combustiblePct) }} />
                    {Math.round(u.combustiblePct)}%
                  </span>
                </div>
              </button>
            </li>
          ))}
          {lista.length === 0 && <li className="px-3 py-6 text-center text-[12px] text-slate-400">Sin resultados</li>}
        </ul>
      </Panel>

      <DetalleUnidad unidad={unidad} />
    </div>
  );
}

function DetalleUnidad({ unidad: u }: { unidad: UnidadTelemetria }) {
  const serie = useMemo(() => serie24h(u.placa), [u.placa]);
  const fallas = FALLAS_DTC.filter((f) => f.placa === u.placa && f.estado !== 'Resuelta');

  const lineas = useMemo(() => {
    const horas = serie.puntos.map((p) => p.hora);
    const markPoints = [
      { coord: [serie.recarga, serie.puntos[serie.recarga].combustible], value: 'Recarga', itemStyle: { color: '#10b981' } },
      ...(serie.caida >= 0
        ? [{ coord: [serie.caida, serie.puntos[serie.caida].combustible], value: 'Caída', itemStyle: { color: '#dc2626' } }]
        : []),
    ];
    return {
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis' },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: AXIS_TEXT, fontSize: 11 } },
      grid: [
        { left: 46, right: 50, top: 30, height: '36%' },
        { left: 46, right: 50, top: '60%', height: '30%' },
      ],
      xAxis: [
        { type: 'category', data: horas, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: '#cbd5e1' } } },
        { type: 'category', data: horas, gridIndex: 1, axisLabel: { color: AXIS_TEXT, fontSize: 10.5, interval: 5 }, axisTick: { show: false }, axisLine: { lineStyle: { color: '#cbd5e1' } } },
      ],
      yAxis: [
        { type: 'value', gridIndex: 0, name: 'Comb. %', min: 0, max: 100, nameTextStyle: { color: AXIS_TEXT, fontSize: 10.5 }, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { lineStyle: { color: GRID_LINE } } },
        { type: 'value', gridIndex: 0, name: '°C', min: 0, max: 120, position: 'right', nameTextStyle: { color: AXIS_TEXT, fontSize: 10.5 }, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { show: false } },
        { type: 'value', gridIndex: 1, name: 'km/h', nameTextStyle: { color: AXIS_TEXT, fontSize: 10.5 }, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { lineStyle: { color: GRID_LINE } } },
        { type: 'value', gridIndex: 1, name: 'RPM', position: 'right', nameTextStyle: { color: AXIS_TEXT, fontSize: 10.5 }, axisLabel: { color: AXIS_TEXT, fontSize: 10.5 }, splitLine: { show: false } },
      ],
      series: [
        {
          name: 'Combustible %',
          type: 'line',
          xAxisIndex: 0,
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.5, color: '#FB7B0F' },
          itemStyle: { color: '#FB7B0F' },
          areaStyle: { color: 'rgba(251,123,15,0.10)' },
          data: serie.puntos.map((p) => p.combustible),
          markPoint: { symbol: 'pin', symbolSize: 38, label: { fontSize: 9, color: '#fff' }, data: markPoints },
        },
        {
          name: 'Temp. motor',
          type: 'line',
          xAxisIndex: 0,
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#dc2626', type: 'dashed' },
          itemStyle: { color: '#dc2626' },
          data: serie.puntos.map((p) => p.temp),
        },
        {
          name: 'Velocidad',
          type: 'bar',
          xAxisIndex: 1,
          yAxisIndex: 2,
          barWidth: '60%',
          itemStyle: { color: '#113EB9' },
          data: serie.puntos.map((p) => p.velocidad),
        },
        {
          name: 'RPM',
          type: 'line',
          xAxisIndex: 1,
          yAxisIndex: 3,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#0891b2' },
          itemStyle: { color: '#0891b2' },
          data: serie.puntos.map((p) => p.rpm),
        },
      ],
    };
  }, [serie]);

  const datos: { icon: typeof Gauge; label: string; value: string; cls?: string }[] = [
    { icon: Power, label: 'Ignición', value: u.ignicion ? 'Encendido' : 'Apagado', cls: u.ignicion ? 'text-emerald-600' : 'text-slate-500' },
    { icon: Gauge, label: 'Velocidad (ECU)', value: `${u.velocidad} km/h` },
    { icon: Cpu, label: 'Carga del motor', value: `${u.cargaMotor}%` },
    { icon: BatteryMedium, label: 'Batería', value: `${u.bateriaV.toFixed(1)} V` },
    { icon: Clock, label: 'Horas de motor', value: `${nf(u.horasMotor)} h` },
    { icon: Gauge, label: 'Odómetro (CAN)', value: `${nf(u.odometro)} km` },
    { icon: Fuel, label: 'Consumo hoy', value: `${u.consumoHoyL} L · ${u.rendimiento} km/L` },
    { icon: Clock, label: 'Ralentí hoy', value: `${u.ralentiMin} min` },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Panel>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[19px] font-bold text-slate-900">{u.placa}</h2>
              <EstadoBadge estado={u.estado} />
            </div>
            <p className="text-[12px] text-slate-500">
              {u.conductor} · {u.modelo} · Equipo {u.equipo}
            </p>
          </div>
          <p className="ml-auto flex items-center gap-1 text-[11.5px] text-slate-500">
            <Clock size={12} /> Último dato CAN {u.ultimoReporte}
          </p>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Panel title="Combustible" subtitle={`${u.combustibleL} L de ${u.tanqueL} L`}>
          <EChartTel
            height={150}
            option={gaugeOption(u.combustiblePct, 100, '%', fuelColor(u.combustiblePct), [[0.2, '#fee2e2'], [0.35, '#fef3c7'], [1, '#e2e8f0']])}
          />
        </Panel>
        <Panel title="RPM del motor" subtitle="Rango verde: 1.100 – 1.900">
          <EChartTel
            height={150}
            option={gaugeOption(u.rpm, 3000, 'rpm', u.rpm > 2300 ? '#dc2626' : '#0891b2', [[0.77, '#e2e8f0'], [1, '#fee2e2']])}
          />
        </Panel>
        <Panel title="Temperatura del motor" subtitle="Normal: 80 – 95 °C">
          <EChartTel
            height={150}
            option={gaugeOption(u.tempMotor, 120, '°C', u.tempMotor >= 95 ? '#dc2626' : '#10b981', [[0.79, '#e2e8f0'], [1, '#fee2e2']])}
          />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Panel title="Últimas 24 horas" subtitle="Combustible, temperatura, velocidad y RPM" className="xl:col-span-2">
          <EChartTel option={lineas} height={330} />
        </Panel>
        <div className="flex flex-col gap-3">
          <Panel title="Datos del vehículo" bodyClassName="p-0">
            <ul className="divide-y divide-slate-100">
              {datos.map((d) => (
                <li key={d.label} className="flex items-center gap-2.5 px-4 py-2">
                  <d.icon size={14} className="text-slate-400" />
                  <span className="flex-1 text-[12px] text-slate-500">{d.label}</span>
                  <span className={`text-[12.5px] font-semibold tabular-nums text-slate-800 ${d.cls ?? ''}`}>{d.value}</span>
                </li>
              ))}
              <li className="flex items-center gap-2.5 px-4 py-2">
                <Thermometer size={14} className="text-slate-400" />
                <span className="flex-1 text-[12px] text-slate-500">Temp. refrigerante</span>
                <span className={`text-[12.5px] font-semibold tabular-nums ${tempClass(u.tempMotor)}`}>{u.tempMotor} °C</span>
              </li>
            </ul>
          </Panel>
          <Panel title="Fallas activas (DTC)" bodyClassName="p-3">
            {fallas.length === 0 ? (
              <p className="py-2 text-center text-[12px] text-slate-400">Sin códigos de falla</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {fallas.map((f) => (
                  <li key={f.codigo} className="flex gap-2 rounded-md bg-red-50 p-2">
                    <TriangleAlert size={15} className="mt-0.5 flex-shrink-0 text-red-600" />
                    <div>
                      <p className="text-[12px] font-bold text-red-800">{f.codigo} · {f.severidad}</p>
                      <p className="text-[11.5px] text-red-700">{f.descripcion}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
