'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { CATEGORIAS, COLOR_CATEGORIA, OpcionTipo } from './eventosApi';

interface Props {
  opciones: OpcionTipo[];
  /** Vacío = todos los eventos */
  seleccion: Set<string>;
  onChange: (s: Set<string>) => void;
  /** Cantidad por tipo en el resultado actual (se muestra al lado de cada opción) */
  conteo?: Map<string, number>;
}

/** Selector múltiple de tipos de evento, como "Event Types" de Traccar, agrupado por categoría */
export default function TipoEventoSelect({ opciones, seleccion, onChange, conteo }: Props) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', cerrar);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  const grupos = useMemo(
    () => CATEGORIAS.map((c) => ({ ...c, opciones: opciones.filter((o) => o.categoria === c.id) })).filter((g) => g.opciones.length),
    [opciones],
  );

  const toggle = (clave: string) => {
    const s = new Set(seleccion);
    if (s.has(clave)) s.delete(clave);
    else s.add(clave);
    onChange(s);
  };

  const toggleGrupo = (claves: string[]) => {
    const todas = claves.every((c) => seleccion.has(c));
    const s = new Set(seleccion);
    claves.forEach((c) => (todas ? s.delete(c) : s.add(c)));
    onChange(s);
  };

  const elegidas = opciones.filter((o) => seleccion.has(o.clave));
  const resumen = !elegidas.length ? 'Todos los eventos' : elegidas.length === 1 ? elegidas[0].label : `${elegidas.length} tipos de evento`;

  return (
    <div ref={ref} className="relative flex h-8 items-stretch overflow-visible rounded-md border border-slate-200 bg-white">
      <span className="flex items-center rounded-l-md border-r border-slate-200 bg-slate-100 px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        Tipos
      </span>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex min-w-[190px] max-w-[260px] items-center gap-1.5 pl-2.5 pr-1.5 text-left text-[12.5px] font-semibold text-slate-900"
        title={elegidas.map((o) => o.label).join(', ') || 'Todos los eventos'}
      >
        {!!elegidas.length && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#113EB9] px-1 text-[10px] font-bold text-white">
            {elegidas.length}
          </span>
        )}
        <span className="flex-1 truncate">{resumen}</span>
        {!!elegidas.length && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onChange(new Set());
            }}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="Ver todos los eventos"
          >
            <X size={13} />
          </span>
        )}
        <ChevronDown size={14} className={`text-slate-500 transition-transform ${abierto ? 'rotate-180' : ''}`} />
      </button>

      {abierto && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-[330px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          <button
            type="button"
            onClick={() => onChange(new Set())}
            className={`flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left text-[12.5px] font-semibold hover:bg-slate-50 ${
              !elegidas.length ? 'text-[#113EB9]' : 'text-slate-700'
            }`}
          >
            <Casilla marcada={!elegidas.length} />
            Todos los eventos
          </button>
          <div className="max-h-[360px] overflow-y-auto py-1">
            {grupos.map((g) => {
              const claves = g.opciones.map((o) => o.clave);
              const todas = claves.every((c) => seleccion.has(c));
              return (
                <div key={g.id} className="py-1">
                  <button
                    type="button"
                    onClick={() => toggleGrupo(claves)}
                    className="flex w-full items-center justify-between px-3 py-1 text-left text-[10.5px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-700"
                    title={g.desc}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLOR_CATEGORIA[g.id] }} />
                      {g.label}
                    </span>
                    <span className="font-semibold normal-case tracking-normal">{todas ? 'Quitar todos' : 'Elegir todos'}</span>
                  </button>
                  {g.opciones.map((o) => {
                    const n = conteo?.get(o.clave) ?? 0;
                    return (
                      <button
                        key={o.clave}
                        type="button"
                        onClick={() => toggle(o.clave)}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-slate-700 hover:bg-slate-50"
                      >
                        <Casilla marcada={seleccion.has(o.clave)} />
                        <span className={`flex-1 truncate ${conteo && !n ? 'text-slate-400' : ''}`}>{o.label}</span>
                        {conteo && <span className="text-[11px] tabular-nums text-slate-400">{n}</span>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Casilla({ marcada }: { marcada: boolean }) {
  return (
    <span
      className={`flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-[3px] border ${
        marcada ? 'border-[#113EB9] bg-[#113EB9] text-white' : 'border-slate-300 bg-white'
      }`}
    >
      {marcada && <Check size={10} strokeWidth={3} />}
    </span>
  );
}
