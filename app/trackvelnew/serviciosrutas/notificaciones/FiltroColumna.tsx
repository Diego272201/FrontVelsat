'use client';

import React, { useState } from 'react';
import { ArrowDownAZ, ArrowUpAZ, Filter, FilterX, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export const VACIO = '(Vacías)';

export type Orden = 'asc' | 'desc';

export const compararValores = (a: string, b: string) => {
  // Las celdas vacías van siempre al final, como en Excel.
  if (a === VACIO || b === VACIO) return a === b ? 0 : a === VACIO ? 1 : -1;
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
};

interface Props {
  titulo: string;
  /** Valores presentes en la columna (se muestran sin repetir). */
  opciones: string[];
  /** Valores marcados; null = sin filtro. */
  seleccion: Set<string> | null;
  orden: Orden | null;
  onFiltrar: (seleccion: Set<string> | null) => void;
  onOrdenar: (orden: Orden | null) => void;
}

// Filtro de columna al estilo de Excel: ordenar, buscar, marcar/desmarcar valores y aceptar.
const FiltroColumna: React.FC<Props> = ({ titulo, opciones, seleccion, orden, onFiltrar, onOrdenar }) => {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  const visibles = opciones.filter((o) => o.toLocaleLowerCase('es').includes(busqueda.trim().toLocaleLowerCase('es')));
  const marcadosVisibles = visibles.filter((o) => marcados.has(o));
  const todos = visibles.length > 0 && marcadosVisibles.length === visibles.length;
  const activo = seleccion !== null || orden !== null;

  const abrir = (v: boolean) => {
    if (v) {
      setBusqueda('');
      setMarcados(new Set(seleccion ? opciones.filter((o) => seleccion.has(o)) : opciones));
    }
    setAbierto(v);
  };

  // Al buscar, quedan marcadas solo las coincidencias (igual que Excel).
  const buscar = (texto: string) => {
    setBusqueda(texto);
    const t = texto.trim().toLocaleLowerCase('es');
    if (t) setMarcados(new Set(opciones.filter((o) => o.toLocaleLowerCase('es').includes(t))));
    else setMarcados(new Set(seleccion ? opciones.filter((o) => seleccion.has(o)) : opciones));
  };

  const alternar = (valor: string) => {
    const nuevo = new Set(marcados);
    if (!nuevo.delete(valor)) nuevo.add(valor);
    setMarcados(nuevo);
  };

  const alternarTodos = () => {
    const nuevo = new Set(marcados);
    visibles.forEach((o) => (todos ? nuevo.delete(o) : nuevo.add(o)));
    setMarcados(nuevo);
  };

  const aceptar = () => {
    onFiltrar(marcadosVisibles.length === opciones.length ? null : new Set(marcadosVisibles));
    setAbierto(false);
  };

  const ordenar = (o: Orden) => {
    onOrdenar(orden === o ? null : o);
    setAbierto(false);
  };

  const opcionMenu = 'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 disabled:opacity-40 disabled:hover:bg-transparent';

  return (
    <Popover open={abierto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`Filtrar ${titulo}`}
          className="inline-flex items-center gap-1 rounded px-1 py-0.5 uppercase hover:bg-gray-200"
        >
          {titulo}
          <span className={`flex h-4 w-4 items-center justify-center rounded border bg-white text-[#113EB9] ${activo ? 'border-[#113EB9]' : 'border-gray-300'}`}>
            <Filter className={`h-2.5 w-2.5 ${seleccion ? 'fill-current' : ''}`} />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 bg-white p-2 text-[12px] font-normal normal-case text-gray-700">
        <button type="button" onClick={() => ordenar('asc')} className={`${opcionMenu} ${orden === 'asc' ? 'bg-blue-100' : ''}`}>
          <ArrowDownAZ className="h-3.5 w-3.5" /> Ordenar de A a Z
        </button>
        <button type="button" onClick={() => ordenar('desc')} className={`${opcionMenu} ${orden === 'desc' ? 'bg-blue-100' : ''}`}>
          <ArrowUpAZ className="h-3.5 w-3.5" /> Ordenar de Z a A
        </button>
        <button
          type="button"
          disabled={seleccion === null}
          onClick={() => {
            onFiltrar(null);
            setAbierto(false);
          }}
          className={opcionMenu}
        >
          <FilterX className="h-3.5 w-3.5" /> Borrar filtro
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (marcadosVisibles.length > 0) aceptar();
          }}
          className="mt-1 border-t border-gray-200 pt-2"
        >
          <div className="relative">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-gray-400" />
            <input
              value={busqueda}
              onChange={(e) => buscar(e.target.value)}
              placeholder="Buscar"
              className="h-8 w-full rounded-md border border-gray-300 pl-7 pr-2 focus:border-[#113EB9] focus:outline-none focus:ring-1 focus:ring-[#113EB9]"
            />
          </div>

          <div className="mt-2 max-h-52 overflow-auto rounded-md border border-gray-200 p-1">
            {visibles.length === 0 ? (
              <p className="px-2 py-2 text-gray-400">Sin coincidencias</p>
            ) : (
              <>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={todos}
                    ref={(el) => {
                      if (el) el.indeterminate = !todos && marcadosVisibles.length > 0;
                    }}
                    onChange={alternarTodos}
                  />
                  {busqueda.trim() ? '(Seleccionar resultados)' : '(Seleccionar todo)'}
                </label>
                {visibles.map((o) => (
                  <label key={o} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-gray-50">
                    <input type="checkbox" checked={marcados.has(o)} onChange={() => alternar(o)} />
                    <span className="break-all">{o}</span>
                  </label>
                ))}
              </>
            )}
          </div>

          <div className="mt-2 flex justify-end gap-2">
            <button
              type="submit"
              disabled={marcadosVisibles.length === 0}
              className="h-7 rounded-md bg-[#113EB9] px-3 font-semibold text-white hover:bg-[#0C2D78] disabled:opacity-40"
            >
              Aceptar
            </button>
            <button type="button" onClick={() => setAbierto(false)} className="h-7 rounded-md border border-gray-300 px-3 font-semibold hover:bg-gray-50">
              Cancelar
            </button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
};

export default FiltroColumna;
