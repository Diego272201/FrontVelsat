'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

export const TIPOS_UNIDAD = [
  'STARIA',
  'TAUD',
  'TBUS',
  'TBUS JUNIOR',
  'TH01',
  'TMNB',
  'TSPC',
  'TSPL',
];

export interface Conductor {
  codtaxi: number;
  apellidos: string | null;
  telefono: string | null;
  brevete: string | null;
}

// Sugiere las unidades registradas, pero acepta cualquier texto: lo escrito es el valor.
export const SelectPlacaBuscable: React.FC<{
  value: string;
  opciones: string[];
  onChange: (valor: string) => void;
}> = ({ value, opciones, onChange }) => {
  const [query, setQuery] = useState(value);
  const [abierto, setAbierto] = useState(false);
  const cerrandoPorClickRef = useRef(false);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const opcionesFiltradas = useMemo(() => {
    const texto = query.trim().toLowerCase();
    if (texto === '') return opciones;
    return opciones.filter((op) => op.toLowerCase().includes(texto));
  }, [opciones, query]);

  const seleccionar = (opcion: string) => {
    setQuery(opcion);
    onChange(opcion);
    setAbierto(false);
  };

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          value={query}
          onFocus={() => setAbierto(true)}
          onChange={(e) => {
            const texto = e.target.value.toUpperCase();
            setQuery(texto);
            onChange(texto);
            setAbierto(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              if (!cerrandoPorClickRef.current) {
                setAbierto(false);
              }
              cerrandoPorClickRef.current = false;
            }, 120);
          }}
          placeholder="Buscar o escribir unidad..."
          className="w-full rounded-md border border-gray-200 bg-gray-50 px-2 py-1.5 pr-7 text-[12px] focus:border-[#113EB9] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#113EB9]"
        />
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
      </div>

      {abierto && (
        <div className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border border-gray-200 bg-white shadow-lg">
          {opcionesFiltradas.length === 0 ? (
            <div className="px-3 py-2 text-[12px] text-gray-400">
              Unidad no registrada: se guardará tal como la escribiste
            </div>
          ) : (
            opcionesFiltradas.map((opcion) => (
              <div
                key={opcion}
                onMouseDown={() => {
                  cerrandoPorClickRef.current = true;
                  seleccionar(opcion);
                }}
                className={`cursor-pointer px-3 py-1.5 text-[12px] hover:bg-blue-50 ${
                  opcion === value ? 'bg-blue-50 font-semibold text-[#113EB9]' : 'text-gray-700'
                }`}
              >
                {opcion}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export const SelectConductorBuscable: React.FC<{
  value: string;
  conductores: Conductor[];
  onSeleccionar: (conductor: Conductor) => void;
  onChangeTexto: (valor: string) => void;
  /** Fondo blanco en lugar del gris por defecto. */
  fondoBlanco?: boolean;
  /** La lista empuja el contenido en lugar de flotar (para modales con scroll propio). */
  enFlujo?: boolean;
  /** La lista se dibuja por encima de todo (fuera del modal), sin cambiar su tamaño. */
  flotante?: boolean;
}> = ({ value, conductores, onSeleccionar, onChangeTexto, fondoBlanco = false, enFlujo = false, flotante = false }) => {
  const [query, setQuery] = useState(value);
  const [abierto, setAbierto] = useState(false);
  const cerrandoPorClickRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [caja, setCaja] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);

  // Modo flotante: la lista usa posición fija calculada desde el input y se reubica al hacer scroll o redimensionar.
  useEffect(() => {
    if (!flotante || !abierto) return;
    const ubicar = () => {
      const r = inputRef.current?.getBoundingClientRect();
      if (!r) return;
      const abajo = window.innerHeight - r.bottom;
      // Si abajo no cabe la lista (~176 px) y arriba hay más espacio, se abre hacia arriba.
      if (abajo < 180 && r.top > abajo) {
        setCaja({ left: r.left, width: r.width, bottom: window.innerHeight - r.top + 4 });
      } else {
        setCaja({ left: r.left, width: r.width, top: r.bottom + 4 });
      }
    };
    ubicar();
    window.addEventListener('resize', ubicar);
    window.addEventListener('scroll', ubicar, true);
    return () => {
      window.removeEventListener('resize', ubicar);
      window.removeEventListener('scroll', ubicar, true);
    };
  }, [flotante, abierto]);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const opcionesFiltradas = useMemo(() => {
    const texto = query.trim().toLowerCase();
    if (texto === '') return conductores;
    return conductores.filter((c) =>
      (c.apellidos || '').toLowerCase().includes(texto),
    );
  }, [conductores, query]);

  const seleccionar = (conductor: Conductor) => {
    setQuery(conductor.apellidos || '');
    onSeleccionar(conductor);
    setAbierto(false);
  };

  return (
    <div className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setAbierto(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            onChangeTexto(e.target.value);
            setAbierto(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              if (!cerrandoPorClickRef.current) {
                setAbierto(false);
              }
              cerrandoPorClickRef.current = false;
            }, 120);
          }}
          placeholder="Buscar conductor..."
          className={`w-full rounded-md border border-gray-200 ${fondoBlanco ? 'bg-white' : 'bg-gray-50'} px-2 py-1.5 pr-7 text-[12px] focus:border-[#113EB9] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#113EB9]`}
        />
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
      </div>

      {abierto && (() => {
        const contenido =
          opcionesFiltradas.length === 0 ? (
            <div className="px-3 py-2 text-[12px] text-gray-400">Sin coincidencias</div>
          ) : (
            opcionesFiltradas.map((conductor) => (
              <div
                key={conductor.codtaxi}
                onMouseDown={(e) => {
                  e.preventDefault();
                  cerrandoPorClickRef.current = true;
                  seleccionar(conductor);
                }}
                className={`cursor-pointer px-3 py-1.5 text-[12px] hover:bg-blue-50 ${
                  conductor.apellidos === value
                    ? 'bg-blue-50 font-semibold text-[#113EB9]'
                    : 'text-gray-700'
                }`}
              >
                {conductor.apellidos}
              </div>
            ))
          );

        if (flotante) {
          if (!caja || typeof document === 'undefined') return null;
          return createPortal(
            <div
              style={{ position: 'fixed', left: caja.left, width: caja.width, top: caja.top, bottom: caja.bottom, zIndex: 100000 }}
              className="pointer-events-auto max-h-44 overflow-auto rounded-md border border-gray-200 bg-white shadow-lg"
            >
              {contenido}
            </div>,
            document.body,
          );
        }

        return (
          <div
            className={`${enFlujo ? 'relative' : 'absolute z-20 shadow-lg'} mt-1 max-h-40 w-full overflow-auto rounded-md border border-gray-200 bg-white`}
          >
            {contenido}
          </div>
        );
      })()}
    </div>
  );
};

export const SelectTipoUnidad: React.FC<{
  value: string;
  onChange: (valor: string) => void;
  className?: string;
}> = ({ value, onChange, className }) => {
  const coincideExacto = TIPOS_UNIDAD.some((tipo) => tipo === value);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ||
        'w-full rounded-md border border-gray-200 bg-gray-50 px-2 py-1.5 text-[12px] focus:border-[#113EB9] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#113EB9]'
      }
    >
      <option value="">Seleccionar...</option>
      {value && !coincideExacto && <option value={value}>{value}</option>}
      {TIPOS_UNIDAD.map((tipo) => (
        <option key={tipo} value={tipo}>
          {tipo}
        </option>
      ))}
    </select>
  );
};
