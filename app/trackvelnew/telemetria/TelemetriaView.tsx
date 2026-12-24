'use client';
import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import {
  ChartColumn,
  FileText,
  Fuel,
  IdCard,
  Gauge,
  Info,
  LayoutDashboard,
  Leaf,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  Settings2,
  Trophy,
  Truck,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { FONT } from './EChartTel';
import Resumen from './sections/Resumen';
import Unidades from './sections/Unidades';
import Combustible from './sections/Combustible';
import Conductores from './sections/Conductores';
import Eventos from './sections/Eventos';
import Viajes from './sections/Viajes';
import Mantenimiento from './sections/Mantenimiento';
import Reportes from './sections/Reportes';
import GestionConductores from './sections/GestionConductores';
import ConduccionEficiente from './sections/ConduccionEficiente';
import Configuracion from './sections/Configuracion';
import GraficosContent from './graficos/GraficosContent';
import { Toaster } from 'sonner';
import './estilos.css';

export type Seccion =
  | 'resumen'
  | 'unidades'
  | 'combustible'
  | 'puntaje'
  | 'eficiencia'
  | 'graficos'
  | 'viajes'
  | 'conductores'
  | 'eventos'
  | 'mantenimiento'
  | 'reportes'
  | 'configuracion';

interface NavItem {
  id: Seccion;
  label: string;
  icon: LucideIcon;
  desc: string;
}

const NAV: { grupo: string; items: NavItem[] }[] = [
  {
    grupo: 'Monitoreo',
    items: [
      { id: 'resumen', label: 'Resumen', icon: LayoutDashboard, desc: 'Vista general de la flota con telemetría' },
      { id: 'unidades', label: 'Unidades en vivo', icon: Truck, desc: 'Datos CAN en tiempo real por unidad' },
    ],
  },
  {
    // Reportes de una unidad en un rango de fechas: mismos filtros (unidad con telemetría, desde, hasta)
    grupo: 'Reportes por unidad',
    items: [
      { id: 'graficos', label: 'Gráficos', icon: ChartColumn, desc: 'Velocidad, recorrido, combustible, ignición, paradas y kilometraje por unidad con telemetría' },
      { id: 'viajes', label: 'Viajes', icon: Route, desc: 'Cada viaje de la unidad: salida, llegada, kilometraje, duración y paradas' },
      { id: 'eventos', label: 'Eventos', icon: Gauge, desc: 'Frenadas, aceleraciones, giros, excesos y demás eventos de cada unidad' },
    ],
  },
  {
    grupo: 'Análisis',
    items: [
      { id: 'combustible', label: 'Combustible', icon: Fuel, desc: 'Consumo, rendimiento, cargas y descargas' },
      { id: 'puntaje', label: 'Puntaje de conductores', icon: Trophy, desc: 'Ranking y hábitos de manejo' },
      { id: 'eficiencia', label: 'Conducción eficiente', icon: Leaf, desc: 'Evaluación del manejo por conductor y vehículo' },
      { id: 'mantenimiento', label: 'Mantenimiento y fallas', icon: Wrench, desc: 'Plan por kilometraje y horas de motor de cada unidad' },
    ],
  },
  {
    grupo: 'Administración',
    items: [
      { id: 'conductores', label: 'Conductores', icon: IdCard, desc: 'Registro de conductores y llaves iButton' },
      { id: 'configuracion', label: 'Configuración', icon: Settings2, desc: 'Precio del galón, tanque y meta de cada unidad, y cómo se calcula el puntaje de manejo' },
    ],
  },
  {
    grupo: 'Documentos',
    items: [{ id: 'reportes', label: 'Reportes', icon: FileText, desc: 'Genera y exporta reportes de telemetría' }],
  },
];

const ALL_ITEMS = NAV.flatMap((g) => g.items);

/** Secciones que todavía muestran datos de ejemplo (telemetriaData.ts) */
const CON_DATOS_DEMO = new Set<Seccion>(['combustible', 'puntaje', 'reportes']);

export default function TelemetriaView() {
  const [seccion, setSeccion] = useState<Seccion>('resumen');
  const [unidad, setUnidad] = useState<string | undefined>();
  const [collapsed, setCollapsed] = useState(false);

  // Permite abrir directo una sección/unidad: /trackvelnew/telemetria?seccion=unidades&unidad=312-DAJ135
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const s = params.get('seccion') as Seccion | null;
    const u = params.get('unidad') ?? undefined;
    if (s && ALL_ITEMS.some((i) => i.id === s)) setSeccion(s);
    else if (u) setSeccion('unidades');
    if (u) setUnidad(u);
    try {
      setCollapsed(localStorage.getItem('telemetria_sidebar_collapsed') === '1');
    } catch {}
  }, []);

  const goTo = useCallback((s: Seccion, u?: string) => {
    setSeccion(s);
    setUnidad(u);
    const params = new URLSearchParams();
    params.set('seccion', s);
    if (u) params.set('unidad', u);
    window.history.replaceState(null, '', `?${params.toString()}`);
    document.getElementById('telemetria-main')?.scrollTo({ top: 0 });
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('telemetria_sidebar_collapsed', c ? '0' : '1');
      } catch {}
      return !c;
    });
  };

  const actual = ALL_ITEMS.find((i) => i.id === seccion)!;

  return (
    <div className="tv-app flex h-screen w-full flex-col overflow-hidden bg-[var(--bg-canvas)]" style={{ fontFamily: FONT }}>
      <Toaster richColors position="top-right" closeButton />
      {/* Encabezado */}
      <header className="flex min-h-[52px] flex-shrink-0 items-stretch bg-[#113EB9] shadow-sm">
        <div className="flex items-center bg-gradient-to-r from-orange-500 to-red-500 px-4">
          <Image src="/LogoWeb.png" alt="Velsat" width={44} height={44} className="h-9 w-9 object-contain" priority />
        </div>
        <div className="mx-3 h-7 w-[2px] self-center rounded-full bg-white/40" />
        <div className="flex min-w-0 flex-col justify-center pr-4">
          <span className="mb-0.5 text-[9.5px] font-bold uppercase leading-none tracking-wider text-blue-200">Trackvel System</span>
          <h1 className="flex items-center gap-1.5 whitespace-nowrap text-[14px] font-bold uppercase leading-none text-white">
            Telemetría <span className="font-normal text-white/80">:</span>
            <span className="truncate text-[#ffbe0b]">{actual.label}</span>
          </h1>
        </div>
        {CON_DATOS_DEMO.has(seccion) && (
          <div className="ml-auto flex items-center gap-3 pr-4">
            <span
              title="Los datos de esta sección son de ejemplo hasta conectarla con el servidor"
              className="flex items-center gap-1 rounded-md bg-[#ffbe0b] px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-900"
            >
              <Info size={12} /> Datos demo
            </span>
          </div>
        )}
      </header>

      {/* Navegación horizontal en pantallas pequeñas */}
      <nav className="tv flex flex-shrink-0 gap-1 overflow-x-auto border-b border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 md:hidden">
        {ALL_ITEMS.map((i) => (
          <button
            key={i.id}
            onClick={() => goTo(i.id)}
            aria-current={seccion === i.id ? 'page' : undefined}
            className="tv-side__item !w-auto"
          >
            <i.icon className="tv-icon" />
            {i.label}
          </button>
        ))}
      </nav>

      <div className="flex min-h-0 flex-1">
        {/* Sidebar de opciones */}
        <aside className={`tv tv-side hidden flex-shrink-0 md:flex ${collapsed ? 'is-collapsed' : ''}`}>
          <div className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto">
            {NAV.map((g, n) => (
              <React.Fragment key={g.grupo}>
                {!collapsed ? (
                  <div className="tv-side__group">{g.grupo}</div>
                ) : (
                  n > 0 && <div className="mx-2 my-1.5 border-t border-[var(--border)]" />
                )}
                {g.items.map((i) => (
                  <button
                    key={i.id}
                    onClick={() => goTo(i.id)}
                    title={collapsed ? i.label : i.desc}
                    aria-current={seccion === i.id ? 'page' : undefined}
                    className="tv-side__item"
                  >
                    <i.icon className="tv-icon" />
                    {!collapsed && <span className="truncate">{i.label}</span>}
                  </button>
                ))}
              </React.Fragment>
            ))}
          </div>
          <button onClick={toggleCollapsed} title={collapsed ? 'Expandir menú' : 'Contraer menú'} className="tv-side__item mt-2">
            {collapsed ? <PanelLeftOpen className="tv-icon" /> : <PanelLeftClose className="tv-icon" />}
            {!collapsed && 'Contraer menú'}
          </button>
        </aside>

        {/* Contenido */}
        <main id="telemetria-main" className="tv tv-denso min-w-0 flex-1 overflow-y-auto p-3">
          {/* Resumen y Unidades en vivo traen su propio título, con sus botones en la misma línea */}
          {seccion !== 'unidades' && seccion !== 'resumen' && (
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
              <h2 className="tv-page-title">{actual.label}</h2>
              <p className="tv-card__sub">{actual.desc}</p>
            </div>
          )}
          {seccion === 'resumen' && <Resumen goTo={goTo} />}
          {seccion === 'unidades' && <Unidades key={unidad ?? 'default'} unidadInicial={unidad} />}
          {seccion === 'combustible' && <Combustible />}
          {seccion === 'puntaje' && <Conductores />}
          {seccion === 'conductores' && <GestionConductores />}
          {seccion === 'eficiencia' && <ConduccionEficiente irAConfiguracion={() => goTo('configuracion')} />}
          {seccion === 'graficos' && <GraficosContent />}
          {seccion === 'eventos' && <Eventos />}
          {seccion === 'viajes' && <Viajes />}
          {seccion === 'mantenimiento' && <Mantenimiento />}
          {seccion === 'reportes' && <Reportes />}
          {seccion === 'configuracion' && <Configuracion />}
        </main>
      </div>
    </div>
  );
}
