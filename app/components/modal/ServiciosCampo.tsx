import React from 'react';
import { ServicioEmpresa, opcionesServicio } from '@/app/trackvelnew/gestionconductores/servicios';

interface ServiciosCampoProps {
  servicios: ServicioEmpresa[];
  value: string[];
  onChange: (modulos: string[]) => void;
  disabled?: boolean;
}

/** Casillas con los servicios que el conductor verá en la app (los nombres son los de la empresa). */
export default function ServiciosCampo({ servicios, value, onChange, disabled }: ServiciosCampoProps) {
  const opciones = opcionesServicio(servicios, value);

  const alternar = (modulo: string) => {
    onChange(value.includes(modulo) ? value.filter((m) => m !== modulo) : [...value, modulo]);
  };

  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map((opcion) => {
        const marcado = value.includes(opcion.modulo);
        return (
          <label
            key={opcion.modulo}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] transition-colors ${
              marcado
                ? 'border-[#113EB9] bg-blue-50 font-semibold text-[#113EB9]'
                : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
            } ${disabled ? 'opacity-50' : ''}`}
          >
            <input
              type="checkbox"
              checked={marcado}
              disabled={disabled}
              onChange={() => alternar(opcion.modulo)}
              className="h-3.5 w-3.5 rounded border-gray-300 text-[#113EB9] focus:ring-[#113EB9]"
            />
            {opcion.etiqueta}
          </label>
        );
      })}
    </div>
  );
}
