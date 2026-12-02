'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowBigDownDash,
  ArrowBigUpDash,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  BellRing,
  BookOpen,
  Calendar,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Footprints,
  Fuel,
  Gauge,
  Hourglass,
  Info,
  KeyRound,
  Route,
  Search,
  Siren,
  SlidersHorizontal,
  Spline,
  TimerOff,
  TriangleAlert,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import EChartTel, { AXIS_TEXT, FONT, GRID_LINE, tooltipBase } from '../EChartTel';
import { KpiCard, nf } from '../ui';
import {
  Agrupar,
  FilaEficiencia,
  KM_MINIMOS,
  METRICAS,
  Metrica,
  MetricaId,
  Nivel,
  PERIODOS,
  PUNTAJE_ATENCION,
  Periodo,
  RegistroDia,
  SIN_IDENTIFICAR,
  VEHICULOS,
  agregar,
  conductorDemo,
  fmtDuracion,
  nivelMetrica,
  nivelPuntaje,
  notaMetrica,
  rangoPeriodo,
  registrosDelPeriodo,
  seriePorDia,
  totalFlota,
} from '../eficienciaData';

/* ------------------------------------------------------------------ */
/* Apariencia                                                          */
/* ------------------------------------------------------------------ */

const ICONO: Record<MetricaId, LucideIcon> = {
  acelBaja: ArrowBigUpDash,
  acelAlta: ArrowBigUpDash,
  frenoBajo: ArrowBigDownDash,
  frenoAlto: ArrowBigDownDash,
  acelFreno: ArrowDownUp,
  giros: Spline,
  exceso: Siren,
  ralenti: Hourglass,
  rpm: Gauge,
  alarmas: BellRing,
  sinCrucero: TimerOff,
  acelCrucero: Footprints,
};

const COLOR: Record<Nivel, string> = { bueno: '#22c55e', alerta: '#f59e0b', malo: '#ef4444' };
const TEXTO_NIVEL: Record<Nivel, string> = { bueno: 'text-emerald-700', alerta: 'text-amber-700', malo: 'text-red-600' };
const ETIQUETA_PUNTAJE: Record<Nivel, string> = { bueno: 'Buena conducción', alerta: 'Puede mejorar', malo: 'Requiere atención' };

const CONSEJOS: Record<MetricaId, string> = {
  acelBaja: 'Al salir de paraderos y semáforos, pisar el acelerador de forma progresiva.',
  acelAlta: 'Planificar los adelantamientos con anticipación en lugar de acelerar a fondo.',
  frenoBajo: 'Mantener más distancia con el vehículo de adelante para frenar con suavidad.',
  frenoAlto: 'Anticipar el tráfico y soltar el acelerador antes; las frenadas fuertes a alta velocidad son las más riesgosas.',
  acelFreno: 'Evitar el manejo a "tirones": velocidad constante y anticipación.',
  giros: 'Reducir la velocidad antes de la curva, no durante.',
  exceso: 'Respetar el límite de velocidad configurado para la unidad.',
  ralenti: 'Apagar el motor en esperas de más de 5 minutos.',
  rpm: 'Hacer los cambios dentro de la zona verde del tacómetro.',
  alarmas: 'Revisar con el conductor el motivo de cada alarma.',
  sinCrucero: 'En carretera, activar el control de crucero a velocidad constante.',
  acelCrucero: 'Con el crucero activo, no pisar el acelerador; ajustar la velocidad con los mandos.',
};

const fmtTasa = (m: Metrica, t: number) =>
  m.tipo === 'eventos' ? `${nf(t, t < 10 ? 2 : 1)} por 100 km` : `${nf(t, 1)} % del tiempo`;

const fmtUmbral = (m: Metrica, v: number) => (m.tipo === 'eventos' ? `${nf(v, 1)}/100 km` : `${nf(v, 0)} %`);

const horas = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;

const valorMetrica = (m: Metrica, v: number) => (m.tipo === 'eventos' ? nf(v) : fmtDuracion(v));

/* ------------------------------------------------------------------ */
/* Columnas                                                            */
/* ------------------------------------------------------------------ */

type Vista = 'simple' | 'detalle';
type ColId = 'estado' | 'nombre' | 'otros' | 'puntaje' | MetricaId | 'km' | 'tiempo' | 'consumo';

interface Columna {
  id: ColId;
  titulo: string;
  /** Texto del encabezado en pantalla (si difiere del título) */
  corto?: string;
  icono?: LucideIcon;
  vistas: Vista[];
  fija?: boolean;
  alinear?: 'left' | 'right' | 'center';
  ancho: string;
  orden?: (f: FilaEficiencia) => number | string;
}

function columnas(agrupar: Agrupar): Columna[] {
  const porVehiculo = agrupar === 'vehiculo';
  return [
    { id: 'estado', titulo: 'Estado', corto: '', vistas: ['simple', 'detalle'], fija: true, alinear: 'center', ancho: 'w-[34px] min-w-[34px] sticky left-0',  orden: (f) => (f.requiereAtencion ? 0 : f.pocosDatos ? 2 : 1) },
    {
      id: 'nombre',
      titulo: porVehiculo ? 'Vehículo' : 'Conductor',
      vistas: ['simple', 'detalle'],
      fija: true,
      ancho: 'sticky left-[34px] shadow-[1px_0_0_#e2e8f0]',
      orden: (f) => (porVehiculo ? f.placas[0] : f.conductor),
    },
    {
      id: 'otros',
      titulo: porVehiculo ? 'Conductores' : 'Vehículo',
      vistas: ['simple', 'detalle'],
      ancho: 'min-w-[120px]',
      orden: (f) => (porVehiculo ? f.conductores.join(', ') : f.placas.join(', ')),
    },
    { id: 'puntaje', titulo: 'Puntaje de conducción', corto: 'Puntaje', vistas: ['simple', 'detalle'], ancho: 'min-w-[150px]', orden: (f) => f.puntaje },
    ...METRICAS.map<Columna>((m) => ({
      id: m.id,
      titulo: m.nombre,
      corto: m.corto,
      icono: ICONO[m.id],
      vistas: ['detalle'],
      alinear: 'left',
      ancho: 'min-w-[84px]',
      orden: (f) => f.tasas[m.id] ?? -1,
    })),
    { id: 'km', titulo: 'Kilometraje', vistas: ['simple', 'detalle'], alinear: 'right', ancho: 'min-w-[96px]', orden: (f) => f.km },
    { id: 'tiempo', titulo: 'Tiempo de conducción', corto: 'Tiempo cond.', vistas: ['simple', 'detalle'], alinear: 'right', ancho: 'min-w-[96px]', orden: (f) => f.minConduccion },
    { id: 'consumo', titulo: 'Consumo medio', vistas: ['simple', 'detalle'], alinear: 'right', ancho: 'min-w-[104px]', orden: (f) => f.rendimiento ?? -1 },
  ];
}

const CLAVE_COLUMNAS = 'telemetria_eficiencia_columnas_ocultas';

/* ------------------------------------------------------------------ */
/* Componente principal                                                */
/* ------------------------------------------------------------------ */

export default function ConduccionEficiente() {
  const [vista, setVista] = useState<Vista>('simple');
  const [periodo, setPeriodo] = useState<Periodo>('7d');
  const [desplazamiento, setDesplazamiento] = useState(0);
  const [agrupar, setAgrupar] = useState<Agrupar>('conductor');
  const [query, setQuery] = useState('');
  const [estado, setEstado] = useState<'todos' | 'atencion' | 'ok'>('todos');
  const [ocultarPocos, setOcultarPocos] = useState(false);
  const [placa, setPlaca] = useState('');
  const [orden, setOrden] = useState<{ col: ColId; asc: boolean }>({ col: 'puntaje', asc: false });
  const [ocultas, setOcultas] = useState<Set<ColId>>(new Set());
  const [detalle, setDetalle] = useState<FilaEficiencia | null>(null);
  const [leyenda, setLeyenda] = useState(false);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CLAVE_COLUMNAS) || '[]');
      if (Array.isArray(v)) setOcultas(new Set(v));
    } catch {}
  }, []);

  const alternarColumna = (id: ColId) =>
    setOcultas((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      try {
        localStorage.setItem(CLAVE_COLUMNAS, JSON.stringify([...s]));
      } catch {}
      return s;
    });

  const rango = useMemo(() => rangoPeriodo(periodo, desplazamiento), [periodo, desplazamiento]);
  const registros = useMemo(() => {
    const r = registrosDelPeriodo(rango);
    return placa ? r.filter((x) => x.placa === placa) : r;
  }, [rango, placa]);
  const filas = useMemo(() => agregar(registros, agrupar), [registros, agrupar]);
  const flota = useMemo(() => totalFlota(registros), [registros]);

  const cols = useMemo(() => columnas(agrupar).filter((c) => c.vistas.includes(vista)), [agrupar, vista]);
  const visibles = cols.filter((c) => c.fija || !ocultas.has(c.id));

  const lista = useMemo(() => {
    const q = query.trim().toLowerCase();
    const l = filas.filter((f) => {
      if (estado === 'atencion' && !f.requiereAtencion) return false;
      if (estado === 'ok' && (f.requiereAtencion || f.pocosDatos)) return false;
      if (ocultarPocos && f.pocosDatos) return false;
      if (!q) return true;
      return (
        f.conductor.toLowerCase().includes(q) ||
        (f.dni ?? '').includes(q) ||
        f.placas.some((p) => p.toLowerCase().includes(q)) ||
        f.conductores.some((c) => c.toLowerCase().includes(q))
      );
    });
    const col = columnas(agrupar).find((c) => c.id === orden.col);
    if (col?.orden) {
      const fn = col.orden;
      l.sort((a, b) => {
        const va = fn(a);
        const vb = fn(b);
        const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
        return orden.asc ? r : -r;
      });
    }
    return l;
  }, [filas, query, estado, ocultarPocos, orden, agrupar]);

  const evaluados = filas.filter((f) => !f.pocosDatos);
  const atencion = filas.filter((f) => f.requiereAtencion).length;
  const filtrosActivos = (estado !== 'todos' ? 1 : 0) + (ocultarPocos ? 1 : 0) + (placa ? 1 : 0);

  const ordenarPor = (id: ColId) =>
    setOrden((o) => (o.col === id ? { col: id, asc: !o.asc } : { col: id, asc: id === 'nombre' || id === 'otros' }));

  const exportar = () => {
    const encabezado = visibles.filter((c) => c.id !== 'estado').map((c) => c.titulo);
    const filasCsv = lista.map((f) =>
      visibles
        .filter((c) => c.id !== 'estado')
        .map((c) => textoCelda(c.id, f, agrupar)),
    );
    const csv = [encabezado, ...filasCsv]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `conduccion-eficiente_${rango.dias[0]}_${rango.dias[rango.dias.length - 1]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const nPuntaje = nivelPuntaje(flota.puntaje);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] text-blue-900">
        <KeyRound size={15} className="mt-px flex-shrink-0 text-blue-600" />
        <p>
          <b>Datos de demostración.</b> Cuando las unidades tengan lector iButton, cada viaje se asignará al conductor que
          pasó su llave. Los viajes hechos sin llave aparecen como <b>Sin conductor identificado</b>.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard
          icon={Trophy}
          label="Puntaje de la flota"
          value={nf(flota.puntaje, 1)}
          unit="/ 10"
          hint={ETIQUETA_PUNTAJE[nPuntaje]}
          accent={COLOR[nPuntaje]}
        />
        <KpiCard icon={Users} label="Conductores evaluados" value={evaluados.length} hint={`con más de ${KM_MINIMOS} km`} />
        <KpiCard icon={Route} label="Kilómetros" value={nf(flota.km)} unit="km" hint={`${nf(flota.minConduccion / 60)} h de conducción`} accent="#0891b2" />
        <KpiCard
          icon={Fuel}
          label="Consumo medio"
          value={flota.rendimiento ? nf(flota.rendimiento, 2) : '—'}
          unit="km/gal"
          hint={flota.galones ? `${nf(flota.galones)} gal consumidos` : undefined}
          accent="#FB7B0F"
        />
        <KpiCard
          icon={TriangleAlert}
          label="Requieren atención"
          value={atencion}
          hint={`puntaje menor a ${PUNTAJE_ATENCION} o con alarmas`}
          accent="#dc2626"
        />
      </div>

      <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
        {/* Vista */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 pt-2">
          <div className="flex gap-1">
            {(
              [
                ['simple', 'Vista simplificada'],
                ['detalle', 'Vista detallada'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setVista(id)}
                className={`-mb-px border-b-2 px-3 pb-2 text-[12.5px] font-semibold transition-colors ${
                  vista === id ? 'border-[#113EB9] text-[#113EB9]' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setLeyenda(true)}
            className="mb-1.5 flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <BookOpen size={14} /> Leyenda
          </button>
        </div>

        {/* Barra de herramientas */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5">
          <div className="flex h-8 min-w-[200px] flex-1 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 focus-within:border-[#113EB9] focus-within:bg-white sm:max-w-[280px]">
            <Search size={14} className="text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Conductor, DNI o placa"
              className="h-full w-full bg-transparent text-[12.5px] outline-none placeholder:text-slate-400"
            />
            {query && (
              <button onClick={() => setQuery('')} className="text-slate-400 hover:text-slate-700" title="Limpiar">
                <X size={13} />
              </button>
            )}
          </div>

          {/* Periodo */}
          <div className="flex h-8 items-center rounded-md border border-slate-200 bg-white">
            <button
              onClick={() => setDesplazamiento((d) => d - 1)}
              title="Periodo anterior"
              className="flex h-full w-7 items-center justify-center rounded-l-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <ChevronLeft size={15} />
            </button>
            <label className="relative flex h-full items-center gap-1.5 border-x border-slate-200 px-2.5 text-[12.5px] font-semibold text-slate-700">
              <Calendar size={14} className="text-slate-400" />
              <select
                value={periodo}
                onChange={(e) => {
                  setPeriodo(e.target.value as Periodo);
                  setDesplazamiento(0);
                }}
                className="cursor-pointer appearance-none bg-transparent pr-4 outline-none"
              >
                {PERIODOS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2 text-slate-400" />
            </label>
            <button
              onClick={() => setDesplazamiento((d) => Math.min(0, d + 1))}
              disabled={desplazamiento >= 0}
              title="Periodo siguiente"
              className="flex h-full w-7 items-center justify-center rounded-r-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <span className="text-[12px] font-medium text-slate-500">
            {rango.etiqueta}
            {desplazamiento < 0 && (
              <button onClick={() => setDesplazamiento(0)} className="ml-1.5 font-semibold text-[#113EB9] hover:underline">
                Volver a hoy
              </button>
            )}
          </span>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Clasificar por
              <select
                value={agrupar}
                onChange={(e) => {
                  setAgrupar(e.target.value as Agrupar);
                  setOrden({ col: 'puntaje', asc: false });
                }}
                className="h-8 cursor-pointer rounded-md border border-slate-200 bg-white px-2 text-[12.5px] font-semibold normal-case tracking-normal text-slate-700 outline-none focus:border-[#113EB9]"
              >
                <option value="conductor">Conductores</option>
                <option value="vehiculo">Vehículos</option>
                <option value="ambos">Conductor y vehículo</option>
              </select>
            </label>

            <Desplegable
              boton={(abierto) => (
                <span
                  className={`flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-semibold ${
                    filtrosActivos || abierto ? 'border-[#113EB9] bg-blue-50 text-[#113EB9]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal size={14} /> Filtro
                  {filtrosActivos > 0 && (
                    <span className="rounded-full bg-[#113EB9] px-1.5 text-[10.5px] leading-4 text-white">{filtrosActivos}</span>
                  )}
                </span>
              )}
            >
              <div className="w-[260px] p-3">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Estado</p>
                <div className="mb-3 flex flex-col gap-1">
                  {(
                    [
                      ['todos', 'Todos'],
                      ['atencion', 'Solo los que requieren atención'],
                      ['ok', 'Solo sin observaciones'],
                    ] as const
                  ).map(([id, label]) => (
                    <label key={id} className="flex cursor-pointer items-center gap-2 text-[12.5px] text-slate-700">
                      <input type="radio" checked={estado === id} onChange={() => setEstado(id)} className="accent-[#113EB9]" />
                      {label}
                    </label>
                  ))}
                </div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Vehículo</p>
                <select
                  value={placa}
                  onChange={(e) => setPlaca(e.target.value)}
                  className="mb-3 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12.5px] text-slate-700 outline-none focus:border-[#113EB9]"
                >
                  <option value="">Todos los vehículos</option>
                  {VEHICULOS.map((v) => (
                    <option key={v.placa} value={v.placa}>
                      {v.placa}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-slate-700">
                  <input type="checkbox" checked={ocultarPocos} onChange={(e) => setOcultarPocos(e.target.checked)} className="accent-[#113EB9]" />
                  Ocultar con pocos datos (menos de {KM_MINIMOS} km)
                </label>
                {filtrosActivos > 0 && (
                  <button
                    onClick={() => {
                      setEstado('todos');
                      setOcultarPocos(false);
                      setPlaca('');
                    }}
                    className="mt-3 text-[12px] font-semibold text-[#113EB9] hover:underline"
                  >
                    Quitar filtros
                  </button>
                )}
              </div>
            </Desplegable>

            <Desplegable
              alinear="right"
              boton={(abierto) => (
                <span
                  title="Columnas"
                  className={`flex h-8 w-8 items-center justify-center rounded-md border ${
                    abierto ? 'border-[#113EB9] bg-blue-50 text-[#113EB9]' : 'border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <Columns3 size={15} />
                </span>
              )}
            >
              <div className="max-h-[360px] w-[270px] overflow-y-auto p-2">
                <p className="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Columnas visibles</p>
                {cols
                  .filter((c) => !c.fija)
                  .map((c) => {
                    const Icono = c.icono;
                    return (
                      <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[12.5px] text-slate-700 hover:bg-slate-50">
                        <input type="checkbox" checked={!ocultas.has(c.id)} onChange={() => alternarColumna(c.id)} className="accent-[#113EB9]" />
                        {Icono && <Icono size={14} className="text-slate-400" />}
                        <span className="truncate">{c.titulo}</span>
                      </label>
                    );
                  })}
              </div>
            </Desplegable>

            <button
              onClick={exportar}
              disabled={!lista.length}
              title="Descargar en Excel (CSV)"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-40"
            >
              <Download size={15} />
            </button>
          </div>
        </div>

        {/* Tabla */}
        <div className="max-h-[calc(100vh-360px)] min-h-[260px] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-[12.5px]">
            <thead className="sticky top-0 z-10">
              <tr>
                {visibles.map((c) => {
                  const Icono = c.icono;
                  const activo = orden.col === c.id;
                  return (
                    <th
                      key={c.id}
                      title={c.titulo}
                      className={`border-b border-slate-200 bg-slate-50 px-2.5 py-2 align-bottom font-semibold text-slate-600 ${c.ancho} ${c.ancho.includes('sticky') ? 'z-[2]' : ''} ${
                        c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      <button
                        onClick={() => ordenarPor(c.id)}
                        className={`inline-flex items-end gap-1 hover:text-slate-900 ${activo ? 'text-[#113EB9]' : ''} ${
                          c.alinear === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        {Icono ? (
                          <span className="flex flex-col items-start gap-0.5">
                            <Icono size={17} strokeWidth={2} className={activo ? 'text-[#113EB9]' : 'text-slate-500'} />
                            <span className="whitespace-nowrap text-[11px] leading-none">{c.corto}</span>
                          </span>
                        ) : (
                          <span className="whitespace-nowrap">{c.corto ?? c.titulo}</span>
                        )}
                        {activo && (orden.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.clave} onClick={() => setDetalle(f)} className="group cursor-pointer" title="Ver el detalle">
                  {visibles.map((c) => (
                    <td
                      key={c.id}
                      className={`border-b border-slate-100 bg-white px-2.5 py-1.5 group-hover:bg-[#eef3ff] ${c.ancho.includes('sticky') ? c.ancho : ''} ${
                        c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      <Celda id={c.id} f={f} agrupar={agrupar} vista={vista} />
                    </td>
                  ))}
                </tr>
              ))}
              {!lista.length && (
                <tr>
                  <td colSpan={visibles.length} className="px-4 py-12 text-center text-[13px] text-slate-500">
                    No hay conductores que coincidan con la búsqueda o los filtros.
                  </td>
                </tr>
              )}
            </tbody>
            {lista.length > 0 && (
              <tfoot className="sticky bottom-0 z-10">
                <tr>
                  {visibles.map((c) => (
                    <td
                      key={c.id}
                      className={`border-t border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold ${c.ancho.includes('sticky') ? c.ancho : ''} ${
                        c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {c.id === 'nombre' ? (
                        <span className="text-slate-700">Total de la flota</span>
                      ) : c.id === 'otros' ? (
                        <span className="text-[11.5px] font-normal text-slate-500">{flota.placas.length} vehículos</span>
                      ) : c.id === 'estado' ? null : (
                        <Celda id={c.id} f={flota} agrupar="vehiculo" vista={vista} />
                      )}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-3 py-2 text-[11.5px] text-slate-500">
          <span>
            {lista.length} {agrupar === 'vehiculo' ? 'vehículos' : 'filas'} · clic en una fila para ver el detalle
          </span>
          <span className="flex items-center gap-1">
            <TriangleAlert size={13} className="text-red-500" /> Requiere atención
          </span>
          <span className="flex items-center gap-1">
            <Info size={13} className="text-sky-600" /> Pocos datos para evaluar
          </span>
        </div>
      </section>

      {detalle && <DetalleFila fila={detalle} agrupar={agrupar} registros={registros} rango={rango} flota={flota} onClose={() => setDetalle(null)} />}
      {leyenda && <Leyenda onClose={() => setLeyenda(false)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Celdas                                                              */
/* ------------------------------------------------------------------ */

function textoCelda(id: ColId, f: FilaEficiencia, agrupar: Agrupar): string {
  if (id === 'nombre') return agrupar === 'vehiculo' ? f.placas.join(', ') : f.dni ? `${f.dni} - ${f.conductor}` : f.conductor;
  if (id === 'otros') return agrupar === 'vehiculo' ? f.conductores.join(', ') : f.placas.join(', ');
  if (id === 'puntaje') return nf(f.puntaje, 1);
  if (id === 'km') return `${nf(f.km, 1)} km`;
  if (id === 'tiempo') return fmtDuracion(f.minConduccion);
  if (id === 'consumo') return f.rendimiento ? `${nf(f.rendimiento, 2)} km/gal` : '';
  if (id === 'estado') return '';
  const m = METRICAS.find((x) => x.id === id)!;
  const v = f.valores[m.id];
  return v === undefined ? '' : valorMetrica(m, v);
}

function Celda({ id, f, agrupar, vista }: { id: ColId; f: FilaEficiencia; agrupar: Agrupar; vista: Vista }) {
  if (id === 'estado') {
    if (f.requiereAtencion)
      return (
        <span title={(f.valores.alarmas ?? 0) > 0 ? 'Requiere atención: tiene alarmas' : `Requiere atención: puntaje menor a ${PUNTAJE_ATENCION}`}>
          <TriangleAlert size={15} className="mx-auto text-red-500" />
        </span>
      );
    if (f.pocosDatos)
      return (
        <span title={`Pocos datos: menos de ${KM_MINIMOS} km en el periodo, el puntaje es poco representativo`}>
          <Info size={15} className="mx-auto text-sky-600" />
        </span>
      );
    return null;
  }
  if (id === 'nombre') {
    if (agrupar === 'vehiculo')
      return (
        <span className="flex w-[130px] items-center gap-2 font-semibold text-slate-800">
          <CarFront size={14} className="flex-shrink-0 text-slate-400" />
          {f.placas[0]}
        </span>
      );
    const sin = f.conductorId === SIN_IDENTIFICAR;
    return (
      <span className={`block truncate ${vista === 'simple' ? 'w-[300px]' : 'w-[210px]'} ${sin ? 'italic text-slate-500' : 'text-slate-800'}`} title={sin ? 'Viajes hechos sin pasar la llave iButton' : f.conductor}>
        {f.dni && <span className="mr-1.5 tabular-nums text-slate-500">{f.dni}</span>}
        <span className="font-semibold">{f.conductor}</span>
      </span>
    );
  }
  if (id === 'otros') {
    const t = agrupar === 'vehiculo' ? f.conductores.join(', ') : f.placas.join(', ');
    return (
      <span className={`block truncate text-slate-600 ${vista === 'simple' ? 'max-w-[240px]' : 'max-w-[120px]'}`} title={t}>
        {t}
      </span>
    );
  }
  if (id === 'puntaje') {
    const n = nivelPuntaje(f.puntaje);
    return (
      <span className="flex items-center gap-2" title={`${nf(f.puntaje, 1)} de 10 · ${ETIQUETA_PUNTAJE[n]}`}>
        <Barra pct={f.puntaje * 10} color={COLOR[n]} ancho={vista === 'simple' ? 110 : 64} />
        <span className={`w-7 text-right font-bold tabular-nums ${TEXTO_NIVEL[n]}`}>{nf(f.puntaje, 1)}</span>
      </span>
    );
  }
  if (id === 'km') return <span className="tabular-nums text-slate-700">{nf(f.km, 1)} km</span>;
  if (id === 'tiempo') return <span className="tabular-nums text-slate-700">{fmtDuracion(f.minConduccion)}</span>;
  if (id === 'consumo')
    return f.rendimiento ? (
      <span className="tabular-nums text-slate-700">{nf(f.rendimiento, 2)} km/gal</span>
    ) : (
      <span className="text-slate-300" title="El equipo de este vehículo no envía el consumo de combustible">
        —
      </span>
    );

  const m = METRICAS.find((x) => x.id === id)!;
  const v = f.valores[m.id];
  const t = f.tasas[m.id];
  if (v === undefined || t === undefined)
    return (
      <span className="text-slate-300" title="No disponible: el equipo de este vehículo no lee el control de crucero">
        —
      </span>
    );
  const n = nivelMetrica(m, t);
  return (
    <span className="flex items-center gap-1.5" title={`${m.nombre}: ${valorMetrica(m, v)} · ${fmtTasa(m, t)} (aceptable hasta ${fmtUmbral(m, m.bueno)})`}>
      <Barra pct={notaMetrica(m, t) * 10} color={COLOR[n]} ancho={34} />
      <span className={`whitespace-nowrap text-[11.5px] tabular-nums ${n === 'bueno' ? 'text-slate-500' : TEXTO_NIVEL[n]}`}>{valorMetrica(m, v)}</span>
    </span>
  );
}

function Barra({ pct, color, ancho }: { pct: number; color: string; ancho: number }) {
  return (
    <span className="block h-1.5 flex-shrink-0 overflow-hidden rounded-full bg-slate-200" style={{ width: ancho }}>
      <span className="block h-full rounded-full" style={{ width: `${Math.max(6, Math.min(100, pct))}%`, backgroundColor: color }} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Desplegable simple (filtro y columnas)                              */
/* ------------------------------------------------------------------ */

function Desplegable({
  boton,
  children,
  alinear = 'left',
}: {
  boton: (abierto: boolean) => React.ReactNode;
  children: React.ReactNode;
  alinear?: 'left' | 'right';
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAbierto((a) => !a)}>
        {boton(abierto)}
      </button>
      {abierto && (
        <div
          className={`absolute top-[calc(100%+6px)] z-30 rounded-lg border border-slate-200 bg-white shadow-xl ${
            alinear === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal base                                                          */
/* ------------------------------------------------------------------ */

function Modal({ titulo, subtitulo, onClose, children, ancho = 'max-w-[980px]' }: { titulo: React.ReactNode; subtitulo?: React.ReactNode; onClose: () => void; children: React.ReactNode; ancho?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`flex max-h-[92vh] w-full ${ancho} flex-col overflow-hidden rounded-xl bg-white shadow-2xl`} style={{ fontFamily: FONT }}>
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold text-slate-900">{titulo}</h3>
            {subtitulo && <div className="mt-0.5 text-[12px] text-slate-500">{subtitulo}</div>}
          </div>
          <button onClick={onClose} title="Cerrar" className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <X size={16} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detalle de un conductor / vehículo                                  */
/* ------------------------------------------------------------------ */

function DetalleFila({
  fila,
  agrupar,
  registros,
  rango,
  flota,
  onClose,
}: {
  fila: FilaEficiencia;
  agrupar: Agrupar;
  registros: RegistroDia[];
  rango: { dias: string[]; etiqueta: string };
  flota: FilaEficiencia;
  onClose: () => void;
}) {
  const propios = useMemo(
    () =>
      registros.filter((r) =>
        agrupar === 'conductor' ? r.conductorId === fila.conductorId : agrupar === 'vehiculo' ? r.placa === fila.placas[0] : `${r.conductorId}|${r.placa}` === fila.clave,
      ),
    [registros, agrupar, fila],
  );
  const serie = useMemo(() => seriePorDia(propios, rango.dias), [propios, rango.dias]);
  const n = nivelPuntaje(fila.puntaje);
  const dif = fila.puntaje - flota.puntaje;
  const persona = conductorDemo(fila.conductorId);

  const aMejorar = METRICAS.filter((m) => fila.tasas[m.id] !== undefined && nivelMetrica(m, fila.tasas[m.id]!) !== 'bueno')
    // Primero lo que más resta al puntaje
    .sort((a, b) => (10 - notaMetrica(b, fila.tasas[b.id]!)) * b.peso - (10 - notaMetrica(a, fila.tasas[a.id]!)) * a.peso)
    .slice(0, 3);

  const option = useMemo(
    () => ({
      textStyle: { fontFamily: FONT },
      tooltip: { ...tooltipBase, trigger: 'axis' },
      legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 8, textStyle: { color: AXIS_TEXT, fontSize: 11 } },
      grid: { left: 40, right: 34, top: 28, bottom: 24 },
      xAxis: {
        type: 'category',
        data: serie.map((s) => {
          const [, mm, dd] = s.fecha.split('-');
          return `${dd}/${mm}`;
        }),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: AXIS_TEXT, fontSize: 10.5 },
      },
      yAxis: [
        { type: 'value', name: 'km', nameTextStyle: { color: AXIS_TEXT, fontSize: 10 }, axisLabel: { color: AXIS_TEXT, fontSize: 10 }, splitLine: { lineStyle: { color: GRID_LINE } } },
        { type: 'value', min: 0, max: 10, interval: 2, axisLabel: { color: AXIS_TEXT, fontSize: 10 }, splitLine: { show: false } },
      ],
      series: [
        { name: 'Kilómetros', type: 'bar', barMaxWidth: 18, itemStyle: { color: '#bfdbfe', borderRadius: [3, 3, 0, 0] }, data: serie.map((s) => s.km) },
        {
          name: 'Puntaje',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          connectNulls: true,
          symbolSize: 6,
          itemStyle: { color: '#113EB9' },
          lineStyle: { width: 2.2 },
          data: serie.map((s) => s.puntaje),
        },
      ],
    }),
    [serie],
  );

  const titulo = agrupar === 'vehiculo' ? `Vehículo ${fila.placas[0]}` : fila.conductor;

  return (
    <Modal
      titulo={titulo}
      onClose={onClose}
      subtitulo={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {fila.dni && <span>DNI {fila.dni}</span>}
          {persona && (
            <span className="flex items-center gap-1">
              <KeyRound size={12} /> {persona.ibutton.replace(/(.{4})(?=.)/g, '$1 ')}
            </span>
          )}
          <span>{agrupar === 'vehiculo' ? `Conductores: ${fila.conductores.join(', ')}` : `Vehículos: ${fila.placas.join(', ')}`}</span>
          <span className="flex items-center gap-1">
            <Calendar size={12} /> {rango.etiqueta}
          </span>
        </span>
      }
    >
      <div className="grid gap-4 md:grid-cols-[220px_1fr]">
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-slate-200 p-3 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Puntaje de conducción</p>
            <p className={`mt-1 text-[40px] font-bold leading-none tabular-nums ${TEXTO_NIVEL[n]}`}>
              {nf(fila.puntaje, 1)}
              <span className="text-[14px] font-semibold text-slate-400"> / 10</span>
            </p>
            <p className={`mt-1 text-[12.5px] font-semibold ${TEXTO_NIVEL[n]}`}>{ETIQUETA_PUNTAJE[n]}</p>
            <p className="mt-1.5 text-[11.5px] text-slate-500">
              {dif === 0 ? 'Igual que' : `${dif > 0 ? '+' : ''}${nf(dif, 1)} vs.`} el promedio de la flota ({nf(flota.puntaje, 1)})
            </p>
            {fila.pocosDatos && (
              <p className="mt-2 flex items-start gap-1 rounded-md bg-sky-50 px-2 py-1 text-left text-[11px] text-sky-800">
                <Info size={12} className="mt-px flex-shrink-0" /> Menos de {KM_MINIMOS} km: el puntaje es poco representativo.
              </p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-2 text-[12px]">
            {(
              [
                ['Kilómetros', `${nf(fila.km, 1)} km`],
                ['Conducción', horas(fila.minConduccion)],
                ['Motor encendido', horas(fila.minMotor)],
                ['Días con actividad', `${fila.dias}`],
                ['Consumo medio', fila.rendimiento ? `${nf(fila.rendimiento, 2)} km/gal` : '—'],
                ['Combustible', fila.galones ? `${nf(fila.galones, 1)} gal` : '—'],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-md bg-slate-50 px-2 py-1.5">
                <dt className="text-[10.5px] text-slate-500">{k}</dt>
                <dd className="font-semibold tabular-nums text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {rango.dias.length > 1 && (
            <div className="rounded-lg border border-slate-200 p-2">
              <EChartTel option={option} height={170} />
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-[12px]">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Indicador</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Total</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Frecuencia</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Flota</th>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Nota</th>
                </tr>
              </thead>
              <tbody>
                {METRICAS.map((m) => {
                  const Icono = ICONO[m.id];
                  const v = fila.valores[m.id];
                  const t = fila.tasas[m.id];
                  const tf = flota.tasas[m.id];
                  const nv = t !== undefined ? nivelMetrica(m, t) : undefined;
                  return (
                    <tr key={m.id} className="border-t border-slate-100">
                      <td className="px-2.5 py-1.5">
                        <span className="flex items-center gap-2 whitespace-nowrap text-slate-700" title={m.descripcion}>
                          <Icono size={14} className="flex-shrink-0 text-slate-400" />
                          {m.nombre}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums text-slate-800">{v !== undefined ? valorMetrica(m, v) : '—'}</td>
                      <td className={`whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums ${nv ? TEXTO_NIVEL[nv] : 'text-slate-300'}`}>
                        {t !== undefined ? fmtTasa(m, t) : 'No disponible'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-slate-500">{tf !== undefined ? fmtTasa(m, tf) : '—'}</td>
                      <td className="px-2.5 py-1.5">{t !== undefined && nv && <Barra pct={notaMetrica(m, t) * 10} color={COLOR[nv]} ancho={60} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <p className="mb-1.5 text-[12px] font-bold text-slate-800">Recomendaciones</p>
            {aMejorar.length ? (
              <ul className="flex flex-col gap-1.5">
                {aMejorar.map((m) => {
                  const Icono = ICONO[m.id];
                  const nv = nivelMetrica(m, fila.tasas[m.id]!);
                  return (
                    <li key={m.id} className="flex items-start gap-2 text-[12px] text-slate-700">
                      <Icono size={14} className="mt-px flex-shrink-0" style={{ color: COLOR[nv] }} />
                      <span>
                        <b>{m.nombre}:</b> {CONSEJOS[m.id]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[12px] text-slate-600">Todos los indicadores están dentro de lo aceptable. ¡Buen trabajo!</p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Leyenda                                                             */
/* ------------------------------------------------------------------ */

function Leyenda({ onClose }: { onClose: () => void }) {
  return (
    <Modal titulo="Leyenda de conducción eficiente" subtitulo="Qué mide cada indicador y cuándo se considera aceptable" onClose={onClose} ancho="max-w-[760px]">
      <div className="mb-3 grid gap-2 text-[12px] text-slate-600 sm:grid-cols-3">
        {(
          [
            ['bueno', 'Verde: dentro de lo aceptable'],
            ['alerta', 'Ámbar: por encima de lo aceptable'],
            ['malo', 'Rojo: muy por encima, requiere atención'],
          ] as const
        ).map(([nv, t]) => (
          <span key={nv} className="flex items-center gap-2">
            <Barra pct={nv === 'bueno' ? 100 : nv === 'alerta' ? 60 : 25} color={COLOR[nv]} ancho={40} />
            {t}
          </span>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-200">
        {METRICAS.map((m, i) => {
          const Icono = ICONO[m.id];
          return (
            <div key={m.id} className={`flex gap-3 px-3 py-2.5 ${i ? 'border-t border-slate-100' : ''}`}>
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-[#113EB9] text-white">
                <Icono size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px] font-semibold text-slate-800">
                  {m.nombre}
                  <span className="text-[11.5px] font-normal text-slate-500">
                    Aceptable hasta {fmtUmbral(m, m.bueno)}
                    {m.tipo === 'tiempo' && ' del tiempo'}
                  </span>
                </p>
                <p className="text-[12px] text-slate-600">{m.descripcion}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Dato del equipo: {m.fuente}
                  {m.requiereCrucero && ' · solo vehículos con equipo FMS'}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[12px] text-slate-600">
        <p className="mb-1 font-semibold text-slate-800">¿Cómo se calcula el puntaje?</p>
        <p>
          Cada indicador recibe una nota de 0 a 10 según su frecuencia (eventos por cada 100 km, o porcentaje del tiempo). El
          puntaje es el promedio ponderado de esas notas: pesan más los excesos de velocidad y las frenadas bruscas a alta
          velocidad. Con menos de {KM_MINIMOS} km en el periodo el puntaje se marca como poco representativo.
        </p>
      </div>
    </Modal>
  );
}
