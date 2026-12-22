'use client';
import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, GaugeChart, LineChart, PieChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GaugeChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);

export const FONT = "'IBM Plex Sans', 'Segoe UI', sans-serif";
/** Cifras, placas y ejes */
export const MONO = "'IBM Plex Mono', ui-monospace, monospace";
export const AXIS_TEXT = '#5F6E84';
export const GRID_LINE = '#DDE3EA';

export const tooltipBase = {
  backgroundColor: '#1f2937',
  borderWidth: 0,
  padding: [6, 10],
  textStyle: { color: '#fff', fontFamily: FONT, fontSize: 12 },
};

export default function EChartTel({
  option,
  height,
  enVivo = false,
}: {
  option: echarts.EChartsCoreOption;
  height: number;
  /** Datos que cambian solos: actualiza el gráfico sin redibujarlo desde cero */
  enVivo?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: !enVivo });
  }, [option, enVivo]);

  return <div ref={ref} style={{ width: '100%', height }} />;
}
