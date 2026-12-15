'use client';
import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, CustomChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  LineChart,
  BarChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  ToolboxComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  VisualMapComponent,
  LegendComponent,
  CanvasRenderer,
]);

export const TIME_GROUP = 'graficos-tiempo';

/*
 * Gráficos del mismo grupo comparten el zoom (rueda, arrastre, ventana de arriba y "ver todo"),
 * pero no el tooltip: echarts.connect sincroniza ambos, así que el zoom se replica a mano.
 */
const grupos = new Map<string, Set<echarts.ECharts>>();
const EVENTOS_SINCRONIZADOS: [evento: string, accion: string][] = [
  ['datazoom', 'dataZoom'],
  ['restore', 'restore'],
];

function unirAlGrupo(group: string, chart: echarts.ECharts) {
  const miembros = grupos.get(group) ?? new Set<echarts.ECharts>();
  grupos.set(group, miembros);
  miembros.add(chart);

  EVENTOS_SINCRONIZADOS.forEach(([evento, accion]) => {
    chart.on(evento, (e: any) => {
      const payload = { ...e, type: accion };
      miembros.forEach((otro) => {
        // silent: el gráfico que recibe el zoom no lo vuelve a reenviar
        if (otro !== chart && !otro.isDisposed()) otro.dispatchAction(payload, { silent: true });
      });
    });
  });

  return () => {
    miembros.delete(chart);
    if (!miembros.size) grupos.delete(group);
  };
}

interface EChartProps {
  option: echarts.EChartsCoreOption;
  height: number;
  group?: string;
  brushZoom?: boolean;
}

export default function EChart({ option, height, group, brushZoom }: EChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Sin Ctrl la rueda no llega al gráfico, así la página se desplaza normal; con Ctrl hace zoom
    const passWheelToPage = (e: WheelEvent) => {
      if (!e.ctrlKey) e.stopPropagation();
    };
    container.addEventListener('wheel', passWheelToPage, { capture: true });

    const chart = echarts.init(container, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    const salirDelGrupo = group ? unirAlGrupo(group, chart) : undefined;

    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(container);

    return () => {
      container.removeEventListener('wheel', passWheelToPage, { capture: true });
      observer.disconnect();
      salirDelGrupo?.();
      chart.dispose();
      chartRef.current = null;
    };
  }, [group]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(option, { notMerge: true });
    if (brushZoom) {
      // Deja activo "arrastrar para hacer zoom", como en el selector de rango de la referencia
      chart.dispatchAction({
        type: 'takeGlobalCursor',
        key: 'dataZoomSelect',
        dataZoomSelectActive: true,
      });
    }
  }, [option, brushZoom]);

  return <div ref={containerRef} style={{ width: '100%', height }} />;
}
