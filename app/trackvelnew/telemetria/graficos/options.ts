import * as echarts from 'echarts/core';
import type { FuelEvent, FuelPoint, GeneralPoint, IdleSpan, IgnitionPeriod, IgnitionState, KmItem, RoutePoint, SpeedPoint, StopItem } from './data';

export interface TimeRange {
  min: number;
  max: number;
}

/** Tramo que se muestra al abrir los gráficos; el resto se recorre con la ventana de arriba */
export interface Vista {
  start: number;
  end: number;
}

const ventana = (vista?: Vista) => (vista ? { startValue: vista.start, endValue: vista.end } : {});

const FONT = "'IBM Plex Sans', 'Segoe UI', sans-serif";
const BLUE = '#1F4FD1';
const LINE_BLUE = BLUE;
/** Naranja: solo combustible */
const ORANGE = '#F26B1D';
/** Segunda serie de un gráfico que no es RPM ni combustible (odómetro, litros acumulados) */
const NEUTRO = '#4A5A70';
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const AXIS_TEXT = '#5F6E84';
const GRID_LINE = '#DDE3EA';

const pad = (n: number) => String(n).padStart(2, '0');

export function formatDateTime(ms: number, withSeconds = true): string {
  const d = new Date(ms);
  const base = `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withSeconds ? `${base}:${pad(d.getSeconds())}` : base;
}

export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

const tooltipBase = {
  trigger: 'axis' as const,
  backgroundColor: '#1f2937',
  borderWidth: 0,
  padding: [6, 10],
  textStyle: { color: '#fff', fontFamily: FONT, fontSize: 12 },
  axisPointer: { type: 'line' as const, lineStyle: { color: '#94a3b8', type: 'dashed' as const } },
};

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const diaCorto = (d: Date) => `${DIAS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;

function timeXAxis(range: TimeRange) {
  return {
    type: 'time' as const,
    min: range.min,
    max: range.max,
    axisLine: { lineStyle: { color: '#C3CCD8' } },
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: {
      color: AXIS_TEXT,
      fontFamily: MONO,
      fontSize: 11,
      hideOverlap: true,
      // A medianoche se muestra el día (resaltado); el resto de marcas, la hora
      formatter: (value: number) => {
        const d = new Date(value);
        if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) return `{dia|${diaCorto(d)}}`;
        return d.getSeconds() ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
      },
      rich: { dia: { color: '#0F1B2D', fontWeight: 'bold', fontFamily: FONT, fontSize: 11 } },
    },
  };
}

/**
 * Franjas por día (una sí, una no) con el nombre del día arriba y una línea en cada medianoche,
 * para saber a qué día corresponde cada tramo cuando el rango abarca varios días.
 * Va como una serie vacía al final, así no afecta tooltips, leyendas ni colores.
 */
function diasSerie(range: TimeRange) {
  const inicio = new Date(range.min);
  const primerDia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  if (primerDia.getTime() + 86400000 > range.max) return [];
  const areas: unknown[] = [];
  const lineas: unknown[] = [];
  for (let d = new Date(primerDia), i = 0; d.getTime() < range.max; i++) {
    const siguiente = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const desde = Math.max(d.getTime(), range.min);
    const hasta = Math.min(siguiente.getTime(), range.max);
    areas.push([
      {
        xAxis: desde,
        itemStyle: { color: i % 2 ? 'rgba(148,163,184,0.10)' : 'rgba(0,0,0,0)' },
        label: { formatter: diaCorto(d) },
      },
      { xAxis: hasta },
    ]);
    if (d.getTime() > range.min) lineas.push({ xAxis: d.getTime() });
    d = siguiente;
  }
  return [
    {
      name: '__dias',
      type: 'line' as const,
      data: [],
      silent: true,
      tooltip: { show: false },
      markArea: {
        silent: true,
        label: {
          show: true,
          position: 'insideTop' as const,
          color: '#4A5A70',
          fontFamily: FONT,
          fontSize: 10.5,
          fontWeight: 'bold' as const,
          distance: 4,
        },
        data: areas,
      },
      markLine: {
        silent: true,
        symbol: 'none',
        label: { show: false },
        lineStyle: { color: '#94a3b8', type: 'dashed' as const, width: 1 },
        data: lineas,
      },
    },
  ];
}

function valueYAxis(name: string, extra: Record<string, unknown> = {}) {
  return {
    type: 'value' as const,
    name,
    nameTextStyle: { color: AXIS_TEXT, fontFamily: FONT, fontSize: 11, align: 'left' as const },
    axisLabel: { color: AXIS_TEXT, fontFamily: MONO, fontSize: 11 },
    splitLine: { lineStyle: { color: GRID_LINE } },
    ...extra,
  };
}

const zoomToolbox = {
  // A la izquierda del eje derecho, para no tapar sus etiquetas
  right: 62,
  top: 0,
  itemSize: 14,
  iconStyle: { borderColor: '#5F6E84' },
  emphasis: { iconStyle: { borderColor: BLUE } },
  feature: {
    dataZoom: {
      yAxisIndex: 'none' as const,
      title: { zoom: 'Arrastra para hacer zoom', back: 'Deshacer zoom' },
    },
    restore: { title: 'Ver todo el rango' },
  },
};

// La rueda sola desplaza la página; Ctrl + rueda hace zoom
const insideZoom = (vista?: Vista) => ({
  ...ventana(vista),
  type: 'inside' as const,
  xAxisIndex: 0,
  filterMode: 'none' as const,
  zoomOnMouseWheel: 'ctrl' as const,
  moveOnMouseWheel: false,
  preventDefaultMouseMove: false,
});
const timeGrid = { left: 52, right: 60, top: 36, bottom: 22 };

function speedMarkLine(limit: number) {
  return {
    silent: true,
    symbol: 'none',
    lineStyle: { color: '#C2312F', type: 'dashed' as const, width: 1 },
    label: {
      formatter: `Límite ${limit} km/h`,
      color: '#C2312F',
      fontFamily: FONT,
      fontSize: 10,
      position: 'insideStartTop' as const,
    },
    data: [{ yAxis: limit }],
  };
}

export function navigatorOption(points: SpeedPoint[], range: TimeRange, vista?: Vista) {
  return {
    animation: false,
    // Toolbox invisible: necesaria para que el "arrastrar para zoom" de los otros gráficos también mueva esta ventana
    toolbox: { ...zoomToolbox, itemSize: 0, itemGap: 0, showTitle: false },
    grid: { left: 52, right: 60, top: 0, height: 1 },
    xAxis: { ...timeXAxis(range), show: false },
    yAxis: { type: 'value', show: false },
    series: [
      {
        type: 'line',
        data: points.map((p) => [p.t, p.speed]),
        showSymbol: false,
        sampling: 'lttb',
        lineStyle: { opacity: 0 },
      },
    ],
    dataZoom: [
      {
        ...ventana(vista),
        type: 'slider',
        xAxisIndex: 0,
        filterMode: 'none',
        left: 52,
        right: 60,
        top: 4,
        height: 46,
        borderColor: '#DDE3EA',
        backgroundColor: '#EEF1F5',
        fillerColor: 'rgba(31,79,209,0.12)',
        handleStyle: { color: '#fff', borderColor: BLUE },
        moveHandleStyle: { color: BLUE, opacity: 0.6 },
        dataBackground: {
          lineStyle: { color: '#5F6E84', width: 0.8 },
          areaStyle: { color: 'rgba(100,116,139,0.08)' },
        },
        selectedDataBackground: {
          lineStyle: { color: BLUE, width: 0.8 },
          areaStyle: { color: 'rgba(31,79,209,0.1)' },
        },
        textStyle: { color: AXIS_TEXT, fontFamily: FONT, fontSize: 10 },
        labelFormatter: (value: number) => formatDateTime(value, false),
      },
    ],
  };
}

export function speedOption(points: SpeedPoint[], range: TimeRange, limit: number, vista?: Vista) {
  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: timeGrid,
    toolbox: zoomToolbox,
    tooltip: {
      ...tooltipBase,
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params;
        if (!p) return '';
        return `${formatDateTime(p.value[0])}&nbsp;&nbsp;<b>${Math.round(p.value[1])} km/h</b>`;
      },
    },
    xAxis: timeXAxis(range),
    yAxis: valueYAxis('km/h', { min: 0 }),
    dataZoom: [insideZoom(vista)],
    series: [
      {
        name: 'Velocidad',
        type: 'line',
        data: points.map((p) => [p.t, p.speed]),
        showSymbol: false,
        lineStyle: { width: 1.2, color: LINE_BLUE },
        itemStyle: { color: LINE_BLUE },
        areaStyle: { color: 'rgba(31,79,209,0.08)' },
        markLine: speedMarkLine(limit),
      },
      ...diasSerie(range),
    ],
  };
}

export function generalOption(points: GeneralPoint[], range: TimeRange, vista?: Vista) {
  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: timeGrid,
    toolbox: zoomToolbox,
    legend: {
      top: 0,
      left: 92,
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { color: AXIS_TEXT, fontFamily: FONT, fontSize: 11 },
      data: ['Velocidad', 'Odómetro'],
      formatter: (name: string) => (name === 'Odómetro' ? 'Odómetro (km, eje derecho)' : 'Velocidad (km/h)'),
    },
    tooltip: {
      ...tooltipBase,
      formatter: (params: any) => {
        const list = Array.isArray(params) ? params : [params];
        if (!list.length) return '';
        const lines = list.map((p: any) =>
          p.seriesName === 'Odómetro'
            ? `${p.marker}Odómetro: <b>${Number(p.value[1]).toLocaleString('en-US', { maximumFractionDigits: 1 })} km</b>`
            : `${p.marker}Velocidad: <b>${Math.round(p.value[1])} km/h</b>`,
        );
        return `${formatDateTime(list[0].value[0])}<br/>${lines.join('<br/>')}`;
      },
    },
    xAxis: timeXAxis(range),
    yAxis: [
      valueYAxis('km/h', { min: 0 }),
      valueYAxis('', {
        scale: true,
        position: 'right',
        splitLine: { show: false },
        nameTextStyle: { color: AXIS_TEXT, fontFamily: FONT, fontSize: 11, align: 'right' },
      }),
    ],
    dataZoom: [insideZoom(vista)],
    series: [
      {
        name: 'Velocidad',
        type: 'line',
        data: points.map((p) => [p.t, p.speed]),
        showSymbol: false,
        lineStyle: { width: 1.1, color: LINE_BLUE },
        itemStyle: { color: LINE_BLUE },
        areaStyle: { color: 'rgba(31,79,209,0.07)' },
      },
      {
        name: 'Odómetro',
        type: 'line',
        yAxisIndex: 1,
        data: points.filter((p) => p.odometer > 0).map((p) => [p.t, p.odometer]),
        showSymbol: false,
        lineStyle: { width: 2, color: NEUTRO },
        itemStyle: { color: NEUTRO },
      },
      ...diasSerie(range),
    ],
  };
}

export const SPEED_BANDS = [
  { lt: 1, color: '#FF0000', label: 'Detenido' },
  { gte: 1, lte: 20, color: '#f69300', label: '1 – 20 km/h' },
  { gt: 20, lte: 45, color: '#319602', label: '21 – 45 km/h' },
  { gt: 45, color: '#0066FF', label: '> 45 km/h' },
];

export function routeOption(points: RoutePoint[], range: TimeRange, vista?: Vista) {
  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: timeGrid,
    toolbox: zoomToolbox,
    visualMap: {
      show: false,
      type: 'piecewise',
      seriesIndex: 0,
      dimension: 1,
      pieces: SPEED_BANDS.map(({ label: _label, ...piece }) => piece),
    },
    tooltip: {
      ...tooltipBase,
      formatter: (params: any) => {
        const list = Array.isArray(params) ? params : [params];
        if (!list.length) return '';
        const speed = list.find((p: any) => p.seriesIndex === 0);
        const dist = list.find((p: any) => p.seriesIndex === 1);
        return [
          formatDateTime(list[0].value[0]),
          speed ? `Velocidad: <b>${Math.round(speed.value[1])} km/h</b>` : '',
          dist ? `Recorrido: <b>${Number(dist.value[1]).toFixed(1)} km</b>` : '',
        ]
          .filter(Boolean)
          .join('<br/>');
      },
    },
    xAxis: timeXAxis(range),
    yAxis: [
      valueYAxis('km/h', { min: 0 }),
      valueYAxis('', {
        min: 0,
        position: 'right',
        splitLine: { show: false },
        nameTextStyle: { color: AXIS_TEXT, fontFamily: FONT, fontSize: 11, align: 'right' },
      }),
    ],
    dataZoom: [insideZoom(vista)],
    series: [
      {
        name: 'Velocidad',
        type: 'line',
        data: points.map((p) => [p.t, p.speed]),
        showSymbol: false,
        lineStyle: { width: 1.3 },
      },
      {
        name: 'Distancia',
        type: 'line',
        yAxisIndex: 1,
        data: points.map((p) => [p.t, p.distanceKm]),
        showSymbol: false,
        lineStyle: { width: 1.5, color: '#4A5A70', type: 'dashed' },
        itemStyle: { color: '#4A5A70' },
      },
      ...diasSerie(range),
    ],
  };
}

export const FUEL_LEVEL_COLOR = ORANGE;
export const FUEL_CONSUMED_COLOR = NEUTRO;
export const FUEL_REFILL_COLOR = '#0E7A54';
export const FUEL_DROP_COLOR = '#C2312F';
/** Por debajo de este nivel el tanque se considera en reserva */
export const FUEL_RESERVE_PCT = 20;

const LITROS_POR_GALON = 3.78541;
export const toGallons = (litros: number) => litros / LITROS_POR_GALON;

function fuelEventPin(e: FuelEvent) {
  const recarga = e.type === 'recarga';
  const delta = Math.round(e.to - e.from);
  return {
    coord: [e.t, e.to],
    value: `${delta > 0 ? '+' : ''}${delta}%`,
    symbol: 'pin',
    symbolSize: 44,
    itemStyle: { color: recarga ? FUEL_REFILL_COLOR : FUEL_DROP_COLOR },
    label: { color: '#fff', fontFamily: FONT, fontSize: 9, fontWeight: 'bold' as const, offset: [0, -2] },
  };
}

export function fuelOption(points: FuelPoint[], events: FuelEvent[], range: TimeRange, vista?: Vista) {
  const fmtL = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: timeGrid,
    toolbox: zoomToolbox,
    tooltip: {
      ...tooltipBase,
      formatter: (params: any) => {
        const list = (Array.isArray(params) ? params : [params]).filter((p: any) => p.seriesName !== '__dias');
        if (!list.length) return '';
        const nivel = list.find((p: any) => p.seriesName === 'Nivel');
        const consumo = list.find((p: any) => p.seriesName === 'Consumido');
        const extra = points[consumo?.dataIndex ?? nivel?.dataIndex ?? -1];
        const lines = [formatDateTime(list[0].value[0])];
        if (nivel && nivel.value[1] !== null) lines.push(`${nivel.marker}Nivel del tanque: <b>${Math.round(nivel.value[1])} %</b>`);
        if (consumo) {
          const l = Number(consumo.value[1]);
          lines.push(`${consumo.marker}Consumido: <b>${fmtL(l)} L</b> <span style="color:#C3CCD8">(${toGallons(l).toFixed(2)} gal)</span>`);
        }
        if (extra) lines.push(`<span style="color:#C3CCD8">${Math.round(extra.speed)} km/h · ${Math.round(extra.rpm)} RPM</span>`);
        return lines.join('<br/>');
      },
    },
    xAxis: timeXAxis(range),
    yAxis: [
      valueYAxis('% tanque', { min: 0, max: 100, interval: 25 }),
      valueYAxis('L', {
        min: 0,
        position: 'right',
        splitLine: { show: false },
        nameTextStyle: { color: AXIS_TEXT, fontFamily: FONT, fontSize: 11, align: 'right' },
      }),
    ],
    dataZoom: [insideZoom(vista)],
    series: [
      {
        name: 'Nivel',
        type: 'line',
        data: points.map((p) => [p.t, p.level]),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.3, color: FUEL_LEVEL_COLOR },
        itemStyle: { color: FUEL_LEVEL_COLOR },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(242,107,29,0.18)' },
            { offset: 1, color: 'rgba(242,107,29,0.03)' },
          ]),
        },
        markArea: {
          silent: true,
          itemStyle: { color: 'rgba(194,49,47,0.06)' },
          label: {
            position: 'insideBottomLeft' as const,
            color: '#C2312F',
            fontFamily: FONT,
            fontSize: 10,
          },
          data: [[{ yAxis: 0, name: 'Reserva' }, { yAxis: FUEL_RESERVE_PCT }]],
        },
        markPoint: { data: events.map(fuelEventPin) },
      },
      {
        name: 'Consumido',
        type: 'line',
        yAxisIndex: 1,
        data: points.map((p) => [p.t, p.consumedL]),
        showSymbol: false,
        lineStyle: { width: 2, color: FUEL_CONSUMED_COLOR },
        itemStyle: { color: FUEL_CONSUMED_COLOR },
      },
      ...diasSerie(range),
    ],
  };
}

export const IGNITION_COLORS: Record<IgnitionState | 'ralenti', string> = {
  encendido: '#0E7A54',
  ralenti: '#A14A07',
  apagado: '#94a3b8',
  sin_dato: '#DDE3EA',
};

export const IGNITION_LABELS: Record<IgnitionState | 'ralenti', string> = {
  encendido: 'Encendido',
  ralenti: 'Ralentí',
  apagado: 'Apagado',
  sin_dato: 'Sin dato',
};

/** Segundos → "3 h 12 min", "45 min" o "30 s" */
export function formatSeconds(seconds: number): string {
  return seconds > 0 && seconds < 60 ? `${Math.round(seconds)} s` : formatMinutes(seconds / 60);
}

type TramoIgnicion = IgnitionState | 'ralenti';

interface Segmento {
  start: number;
  end: number;
  kind: TramoIgnicion;
}

/**
 * Parte cada periodo encendido en sus tramos de marcha (verde) y ralentí (ámbar), para que cada
 * pedazo que se ve en la franja tenga su propio tooltip y duración. Apagado y sin dato quedan igual.
 */
export function segmentosIgnicion(periods: IgnitionPeriod[], idle: IdleSpan[]): Segmento[] {
  const out: Segmento[] = [];
  let j = 0;
  for (const p of periods) {
    if (p.state !== 'encendido') {
      out.push({ start: p.start, end: p.end, kind: p.state });
      continue;
    }
    let cursor = p.start;
    while (j < idle.length && idle[j].end <= p.start) j++;
    for (let k = j; k < idle.length && idle[k].start < p.end; k++) {
      const a = Math.max(idle[k].start, p.start);
      const b = Math.min(idle[k].end, p.end);
      if (b <= a) continue;
      if (a > cursor) out.push({ start: cursor, end: a, kind: 'encendido' });
      out.push({ start: a, end: b, kind: 'ralenti' });
      cursor = b;
    }
    if (p.end > cursor) out.push({ start: cursor, end: p.end, kind: 'encendido' });
  }
  return out;
}

const IGNITION_HOVER: Record<TramoIgnicion, string> = {
  encendido: '#0E7A54',
  ralenti: '#A14A07',
  apagado: '#5F6E84',
  sin_dato: '#C3CCD8',
};

const DETALLE_TRAMO: Record<TramoIgnicion, string> = {
  encendido: 'Motor encendido con la unidad en marcha',
  ralenti: 'Motor encendido con la unidad detenida',
  apagado: 'Motor apagado',
  sin_dato: 'El equipo no reportó en este tramo',
};

/**
 * Una franja de tiempo con un color por tramo: verde encendido en marcha, ámbar encendido y detenido
 * (ralentí), gris apagado, claro sin dato. Cada tramo se puede señalar por separado.
 * El eje Y va hasta 1.3 para dejar arriba el nombre del día; la franja ocupa de 0 a 1.
 */
export function ignitionOption(periods: IgnitionPeriod[], idle: IdleSpan[], range: TimeRange, vista?: Vista) {
  const segmentos = segmentosIgnicion(periods, idle);

  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: { ...timeGrid, top: 22 },
    toolbox: zoomToolbox,
    tooltip: {
      trigger: 'item',
      backgroundColor: '#1f2937',
      borderWidth: 0,
      padding: [6, 10],
      textStyle: { color: '#fff', fontFamily: FONT, fontSize: 12 },
      formatter: (p: any) => {
        const seg = segmentos[p.dataIndex];
        if (!seg) return '';
        const titulo = seg.kind === 'encendido' ? 'Encendido en marcha' : IGNITION_LABELS[seg.kind];
        return [
          `<span style="color:${IGNITION_COLORS[seg.kind]}">●</span> <b>${titulo} · ${formatSeconds((seg.end - seg.start) / 1000)}</b>`,
          `${formatDateTime(seg.start, false)} → ${formatDateTime(seg.end, false)}`,
          `<span style="color:#C3CCD8">${DETALLE_TRAMO[seg.kind]}</span>`,
        ].join('<br/>');
      },
    },
    xAxis: timeXAxis(range),
    yAxis: { type: 'value', min: 0, max: 1.3, show: false },
    dataZoom: [insideZoom(vista)],
    series: [
      {
        name: 'Estado',
        type: 'custom',
        encode: { x: [0, 1] },
        data: segmentos.map((s) => [s.start, s.end]),
        renderItem: (params: any, api: any) => {
          const seg = segmentos[params.dataIndex];
          if (!seg) return null;
          const topLeft = api.coord([api.value(0), 1]);
          const bottomRight = api.coord([api.value(1), 0]);
          const shape = echarts.graphic.clipRectByRect(
            { x: topLeft[0], y: topLeft[1], width: Math.max(bottomRight[0] - topLeft[0], 1), height: bottomRight[1] - topLeft[1] },
            { x: params.coordSys.x, y: params.coordSys.y, width: params.coordSys.width, height: params.coordSys.height },
          );
          if (!shape) return null;
          const color = IGNITION_COLORS[seg.kind];
          return {
            type: 'rect',
            shape,
            style:
              seg.kind === 'sin_dato'
                ? { fill: color, stroke: '#94a3b8', lineWidth: 1, lineDash: [3, 3] }
                : { fill: color },
            // Al señalar un tramo se oscurece solo ese pedazo
            emphasis: { style: { fill: IGNITION_HOVER[seg.kind] } },
          };
        },
      },
      ...diasSerie(range),
    ],
  };
}

function stopColor(minutes: number): string {
  if (minutes >= 60) return '#C2312F';
  if (minutes >= 15) return '#A14A07';
  return '#C3CCD8';
}

export function stopsOption(stops: StopItem[], range: TimeRange, vista?: Vista) {
  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: timeGrid,
    toolbox: zoomToolbox,
    tooltip: {
      trigger: 'item',
      backgroundColor: '#1f2937',
      borderWidth: 0,
      padding: [6, 10],
      textStyle: { color: '#fff', fontFamily: FONT, fontSize: 12 },
      extraCssText: 'max-width: 320px; white-space: normal;',
      formatter: (p: any) => {
        const [start, end, minutes, address] = p.value;
        return [
          `<b>Parada de ${formatMinutes(minutes)}</b>`,
          `${formatDateTime(start, false)} → ${formatDateTime(end, false)}`,
          address ? `<span style="color:#C3CCD8">${address}</span>` : '',
        ]
          .filter(Boolean)
          .join('<br/>');
      },
    },
    xAxis: timeXAxis(range),
    yAxis: valueYAxis('minutos', { min: 0 }),
    dataZoom: [insideZoom(vista)],
    series: [
      {
        type: 'custom',
        encode: { x: [0, 1], y: 2 },
        data: stops.map((s) => [s.start, s.end, s.minutes, s.address]),
        renderItem: (params: any, api: any) => {
          const topLeft = api.coord([api.value(0), api.value(2)]);
          const bottomRight = api.coord([api.value(1), 0]);
          const rect = echarts.graphic.clipRectByRect(
            {
              x: topLeft[0],
              y: topLeft[1],
              width: Math.max(bottomRight[0] - topLeft[0], 3),
              height: bottomRight[1] - topLeft[1],
            },
            {
              x: params.coordSys.x,
              y: params.coordSys.y,
              width: params.coordSys.width,
              height: params.coordSys.height,
            },
          );
          return rect
            ? {
                type: 'rect',
                shape: { ...rect, r: [2, 2, 0, 0] },
                style: { fill: stopColor(api.value(2)) },
                emphasis: { style: { fill: '#8F2422' } },
              }
            : null;
        },
      },
      ...diasSerie(range),
    ],
  };
}

export function kilometersOption(items: KmItem[], selectedId: string) {
  const ordered = [...items].reverse();
  const selected = selectedId.toLowerCase();
  const needsScroll = ordered.length > 14;
  return {
    animation: false,
    textStyle: { fontFamily: FONT },
    grid: { left: 96, right: needsScroll ? 56 : 40, top: 10, bottom: 24 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#1f2937',
      borderWidth: 0,
      textStyle: { color: '#fff', fontFamily: FONT, fontSize: 12 },
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params;
        return `${String(p.name).toUpperCase()}<br/><b>${Number(p.value).toLocaleString('en-US', { maximumFractionDigits: 1 })} km</b>`;
      },
    },
    xAxis: valueYAxis('km', { nameLocation: 'end' }),
    yAxis: {
      type: 'category',
      data: ordered.map((i) => i.deviceId.toUpperCase()),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#C3CCD8' } },
      axisLabel: {
        fontFamily: MONO,
        fontSize: 11,
        color: (value: string) => (value.toLowerCase() === selected ? BLUE : NEUTRO),
        fontWeight: 600,
      },
    },
    dataZoom: needsScroll
      ? [
          {
            type: 'slider',
            yAxisIndex: 0,
            right: 8,
            width: 14,
            startValue: ordered.length - 14,
            endValue: ordered.length - 1,
            zoomLock: true,
            brushSelect: false,
            showDetail: false,
            fillerColor: 'rgba(31,79,209,0.15)',
            borderColor: '#DDE3EA',
            handleSize: 0,
          },
          { type: 'inside', yAxisIndex: 0, zoomOnMouseWheel: false, moveOnMouseWheel: true },
        ]
      : [],
    series: [
      {
        type: 'bar',
        barMaxWidth: 16,
        data: ordered.map((i) => ({
          value: Number(i.km.toFixed(1)),
          itemStyle: {
            color: i.deviceId.toLowerCase() === selected ? BLUE : '#A9BAD6',
            borderRadius: [0, 3, 3, 0],
          },
        })),
        label: {
          show: true,
          position: 'right',
          fontFamily: FONT,
          fontSize: 10.5,
          color: '#4A5A70',
          formatter: (p: any) => Number(p.value).toLocaleString('en-US', { maximumFractionDigits: 1 }),
        },
      },
    ],
  };
}
