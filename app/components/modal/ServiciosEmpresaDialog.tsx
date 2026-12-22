import React, { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Trash2, Plus } from 'lucide-react';
import BaseModal from '@/app/components/ui/BaseModal';
import {
  API_SERVICIOS,
  ETIQUETA_PREDETERMINADA,
  MODULOS,
  ServicioEmpresa,
  leerMensajeError,
} from '@/app/trackvelnew/gestionconductores/servicios';

interface ServiciosEmpresaDialogProps {
  isOpen: boolean;
  onClose: () => void;
  username: string;
  servicios: ServicioEmpresa[];
  onChanged: () => void;
}

/** Tipos de servicio de la empresa: cómo se llaman en la app y cuáles puede marcar en cada conductor. */
export default function ServiciosEmpresaDialog({
  isOpen,
  onClose,
  username,
  servicios,
  onChanged,
}: ServiciosEmpresaDialogProps) {
  const [ocupado, setOcupado] = useState(false);
  const [nombres, setNombres] = useState<Record<number, string>>({});
  const [nuevoModulo, setNuevoModulo] = useState<string>('');
  const [nuevoNombre, setNuevoNombre] = useState('');

  const faltantes = MODULOS.filter((m) => !servicios.some((s) => s.modulo === m));

  useEffect(() => {
    if (!isOpen) return;
    setNombres(Object.fromEntries(servicios.map((s) => [s.id, s.etiqueta])));
  }, [isOpen, servicios]);

  useEffect(() => {
    if (faltantes.length > 0 && !faltantes.includes(nuevoModulo as (typeof MODULOS)[number])) {
      setNuevoModulo(faltantes[0]);
      setNuevoNombre(ETIQUETA_PREDETERMINADA[faltantes[0]]);
    }
  }, [faltantes, nuevoModulo]);

  const llamar = async (url: string, metodo: string, cuerpo?: unknown, exito?: string) => {
    setOcupado(true);
    try {
      const respuesta = await fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      });
      if (!respuesta.ok) throw new Error(await leerMensajeError(respuesta));
      if (exito) toast.success(exito);
      onChanged();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'No se pudo completar la acción');
    } finally {
      setOcupado(false);
    }
  };

  const guardar = (servicio: ServicioEmpresa, cambios: { etiqueta?: string; activo?: boolean }) => {
    const etiqueta = (cambios.etiqueta ?? nombres[servicio.id] ?? servicio.etiqueta).trim();
    if (!etiqueta) {
      toast.error('El nombre del tipo de servicio es obligatorio');
      return;
    }
    return llamar(
      `${API_SERVICIOS}/${servicio.id}`,
      'PUT',
      { etiqueta, activo: cambios.activo ?? servicio.activo },
      'Tipo de servicio actualizado',
    );
  };

  const crearPredeterminados = () =>
    llamar(`${API_SERVICIOS}/${encodeURIComponent(username)}/predeterminados`, 'POST', undefined, 'Tipos de servicio creados');

  const agregar = () => {
    if (!nuevoModulo || !nuevoNombre.trim()) {
      toast.error('Elige el tipo de servicio y escribe su nombre');
      return;
    }
    llamar(
      `${API_SERVICIOS}/${encodeURIComponent(username)}`,
      'POST',
      { modulo: nuevoModulo, etiqueta: nuevoNombre.trim() },
      'Tipo de servicio creado',
    );
  };

  const eliminar = (servicio: ServicioEmpresa) => {
    if (!window.confirm(`¿Eliminar el tipo de servicio "${servicio.etiqueta}"?`)) return;
    llamar(`${API_SERVICIOS}/${servicio.id}`, 'DELETE', undefined, 'Tipo de servicio eliminado');
  };

  const inputClass =
    'w-full rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-[12px] focus:border-[#113EB9] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#113EB9] disabled:opacity-50';

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title="Tipos de servicio de la empresa"
      subtitle="Los tipos de servicio que tus conductores ven en la app y el nombre con el que aparecen."
      variant="brand"
      size="2xl"
      hideFooter
    >
      <div className="space-y-3">
        {servicios.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-gray-50 p-4 text-center">
            <p className="text-[12px] text-gray-600">
              Todavía no definiste los tipos de servicio de tu empresa. Mientras tanto, tus conductores solo ven «Servicios».
            </p>
            <button
              type="button"
              onClick={crearPredeterminados}
              disabled={ocupado}
              className="mt-3 rounded-md bg-[#113EB9] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#0d2f8c] disabled:opacity-50"
            >
              Crear los tipos Servicios, Turismo y Rutas
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {servicios.map((servicio) => (
              <div key={servicio.id} className="flex items-center gap-2 rounded-md border border-gray-200 bg-white p-2">
                <span className="w-24 shrink-0 text-[10.5px] font-bold uppercase tracking-wider text-gray-500">
                  {ETIQUETA_PREDETERMINADA[servicio.modulo] ?? servicio.modulo}
                </span>
                <Input
                  value={nombres[servicio.id] ?? servicio.etiqueta}
                  onChange={(e) => setNombres((prev) => ({ ...prev, [servicio.id]: e.target.value }))}
                  onBlur={() => {
                    if ((nombres[servicio.id] ?? servicio.etiqueta).trim() !== servicio.etiqueta) guardar(servicio, {});
                  }}
                  maxLength={60}
                  disabled={ocupado}
                  className={inputClass}
                />
                <label className="flex shrink-0 items-center gap-1.5 text-[12px] text-gray-700">
                  <input
                    type="checkbox"
                    checked={servicio.activo}
                    disabled={ocupado}
                    onChange={(e) => guardar(servicio, { activo: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-[#113EB9] focus:ring-[#113EB9]"
                  />
                  Activo
                </label>
                <button
                  type="button"
                  title="Eliminar"
                  onClick={() => eliminar(servicio)}
                  disabled={ocupado}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-gray-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {faltantes.length > 0 && servicios.length > 0 && (
          <div className="flex items-end gap-2 border-t border-gray-200 pt-3">
            <div className="w-40 space-y-1">
              <span className="text-[12px] font-semibold text-gray-800">Tipo de servicio</span>
              <select
                value={nuevoModulo}
                onChange={(e) => {
                  setNuevoModulo(e.target.value);
                  setNuevoNombre(ETIQUETA_PREDETERMINADA[e.target.value as (typeof MODULOS)[number]] ?? '');
                }}
                disabled={ocupado}
                className={inputClass}
              >
                {faltantes.map((m) => (
                  <option key={m} value={m}>
                    {ETIQUETA_PREDETERMINADA[m]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 space-y-1">
              <span className="text-[12px] font-semibold text-gray-800">Nombre en la app</span>
              <Input
                value={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value)}
                maxLength={60}
                disabled={ocupado}
                className={inputClass}
                placeholder="Ej.: Menores"
              />
            </div>
            <button
              type="button"
              onClick={agregar}
              disabled={ocupado}
              className="flex items-center gap-1.5 rounded-md bg-[#113EB9] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#0d2f8c] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar
            </button>
          </div>
        )}

        <p className="text-[11px] text-gray-500">
          Un tipo de servicio desactivado ya no se puede marcar en conductores nuevos; los que ya lo tienen lo conservan. Para
          eliminarlo, primero quítaselo a los conductores.
        </p>
      </div>
    </BaseModal>
  );
}
