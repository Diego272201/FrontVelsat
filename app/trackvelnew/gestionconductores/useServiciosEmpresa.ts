import { useCallback, useEffect, useState } from 'react';
import { API_SERVICIOS, ServicioEmpresa } from './servicios';

/** Servicios de la empresa (los nombres que ve el conductor en el selector de la app). */
export function useServiciosEmpresa(username: string | null | undefined, isReady: boolean) {
  const [servicios, setServicios] = useState<ServicioEmpresa[]>([]);
  const [cargando, setCargando] = useState(false);

  const recargar = useCallback(async () => {
    if (!isReady || !username) return;
    setCargando(true);
    try {
      const respuesta = await fetch(`${API_SERVICIOS}/${encodeURIComponent(username)}`);
      if (respuesta.ok) setServicios(await respuesta.json());
    } catch {
      // Sin conexión: se usan los nombres estándar.
    } finally {
      setCargando(false);
    }
  }, [isReady, username]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  return { servicios, cargando, recargar };
}
