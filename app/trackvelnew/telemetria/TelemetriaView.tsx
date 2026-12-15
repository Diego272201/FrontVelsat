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
  Trophy,
  Truck,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { FONT } from './EChartTel';
import { FLOTA_TELEMETRIA } from './telemetriaData';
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
import GraficosContent from './graficos/GraficosContent';
import { Toaster } from 'sonner';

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
  | 'reportes';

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
      { id: 'mantenimiento', label: 'Mantenimiento y fallas', icon: Wrench, desc: 'Códigos DTC y plan por kilometraje' },
    ],
  },
  {
    grupo: 'Administración',
    items: [{ id: 'conductores', label: 'Conductores', icon: IdCard, desc: 'Registro de conductores y llaves iButton' }],
  },
  {
    grupo: 'Documentos',
    items: [{ id: 'reportes', label: 'Reportes', icon: FileText, desc: 'Genera y exporta reportes de telemetría' }],
  },
];

const ALL_ITEMS = NAV.flatMap((g) => g.items);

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
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#f0f4f8]" style={{ fontFamily: FONT }}>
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
        <div className="ml-auto flex items-center gap-3 pr-4">
          <span className="hidden items-center gap-1.5 text-[12px] text-blue-100 sm:flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            {FLOTA_TELEMETRIA.length} unidades con telemetría
          </span>
          <span
            title="Los datos de este módulo son estáticos hasta conectar el backend de telemetría"
            className="flex items-center gap-1 rounded-md bg-[#ffbe0b] px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-900"
          >
            <Info size={12} /> Datos demo
          </span>
        </div>
      </header>

      {/* Navegación horizontal en pantallas pequeñas */}
      <nav className="flex flex-shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white px-2 py-1.5 md:hidden">
        {ALL_ITEMS.map((i) => (
          <button
            key={i.id}
            onClick={() => goTo(i.id)}
            className={`flex flex-shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-semibold ${
              seccion === i.id ? 'bg-[#113EB9] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <i.icon size={14} />
            {i.label}
          </button>
        ))}
      </nav>

      <div className="flex min-h-0 flex-1">
        {/* Sidebar de opciones */}
        <aside
          className={`hidden flex-shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 md:flex ${
            collapsed ? 'w-[60px]' : 'w-[236px]'
          }`}
        >
          <div className="flex-1 overflow-y-auto py-3">
            {NAV.map((g) => (
              <div key={g.grupo} className="mb-3">
                {!collapsed ? (
                  <p className="px-4 pb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{g.grupo}</p>
                ) : (
                  <div className="mx-3 mb-1.5 border-t border-slate-100" />
                )}
                <ul className="flex flex-col gap-0.5 px-2">
                  {g.items.map((i) => {
                    const activo = seccion === i.id;
                    return (
                      <li key={i.id}>
                        <button
                          onClick={() => goTo(i.id)}
                          title={collapsed ? i.label : i.desc}
                          className={`group flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${
                            activo ? 'bg-[#113EB9] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          } ${collapsed ? 'justify-center' : ''}`}
                        >
                          <i.icon size={17} strokeWidth={activo ? 2.2 : 1.9} className="flex-shrink-0" />
                          {!collapsed && <span className="truncate text-[12.8px] font-semibold">{i.label}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <button
            onClick={toggleCollapsed}
            className="flex items-center gap-2 border-t border-slate-100 px-4 py-2.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={collapsed ? 'Expandir menú' : 'Contraer menú'}
          >
            {collapsed ? <PanelLeftOpen size={16} className="mx-auto" /> : <PanelLeftClose size={16} />}
            {!collapsed && 'Contraer'}
          </button>
        </aside>

        {/* Contenido */}
        <main id="telemetria-main" className="min-w-0 flex-1 overflow-y-auto p-3 md:p-4">
          <div className="mb-3">
            <h2 className="text-[17px] font-bold text-slate-900">{actual.label}</h2>
            <p className="text-[12.5px] text-slate-500">{actual.desc}</p>
          </div>
          {seccion === 'resumen' && <Resumen goTo={goTo} />}
          {seccion === 'unidades' && <Unidades key={unidad ?? 'default'} unidadInicial={unidad} />}
          {seccion === 'combustible' && <Combustible />}
          {seccion === 'puntaje' && <Conductores />}
          {seccion === 'conductores' && <GestionConductores />}
          {seccion === 'eficiencia' && <ConduccionEficiente />}
          {seccion === 'graficos' && <GraficosContent />}
          {seccion === 'eventos' && <Eventos />}
          {seccion === 'viajes' && <Viajes />}
          {seccion === 'mantenimiento' && <Mantenimiento />}
          {seccion === 'reportes' && <Reportes />}
        </main>
      </div>
    </div>
  );
}
