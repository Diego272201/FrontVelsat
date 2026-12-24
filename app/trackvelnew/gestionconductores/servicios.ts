// Tipos de servicio que la empresa ofrece a sus conductores en la app (tabla servicio_empresa).
// La clave (modulo) es fija y decide qué pantalla abre la app; el nombre (etiqueta) lo define cada empresa.

export const MODULOS = ['conductor', 'turismo', 'rutas'] as const;
export type Modulo = (typeof MODULOS)[number];

export interface ServicioEmpresa {
  id: number;
  codusuario: string;
  modulo: Modulo;
  etiqueta: string;
  activo: boolean;
}

export const ETIQUETA_PREDETERMINADA: Record<Modulo, string> = {
  conductor: 'Servicios',
  turismo: 'Turismo',
  rutas: 'Rutas',
};

export const API_SERVICIOS = 'https://do.velsat.pe:2083/api/Preplan/ServiciosEmpresa';

export const esModulo = (valor: string): valor is Modulo =>
  (MODULOS as readonly string[]).includes(valor);

/** El DNI tiene 8 dígitos; 9 si es un documento de extranjería. */
export const dniValido = (dni: string | null | undefined): boolean => /^\d{8,9}$/.test((dni ?? '').trim());

/** Nombre del tipo de servicio: el de la empresa si lo definió; si no, el estándar. */
export const etiquetaDe = (servicios: ServicioEmpresa[], modulo: string): string => {
  const propio = servicios.find((s) => s.modulo === modulo)?.etiqueta?.trim();
  return propio || (esModulo(modulo) ? ETIQUETA_PREDETERMINADA[modulo] : modulo);
};

/**
 * Servicios que se ofrecen al marcar un conductor: los activos de la empresa (si no definió ninguno, solo
 * «Servicios»), más los que el conductor ya tiene aunque la empresa los haya desactivado (para no quitárselos sin querer).
 */
export const opcionesServicio = (
  servicios: ServicioEmpresa[],
  actuales: string[],
): { modulo: Modulo; etiqueta: string }[] => {
  const activos = servicios.filter((s) => s.activo).map((s) => s.modulo);
  const base: string[] = activos.length > 0 ? activos : ['conductor'];
  const todos = MODULOS.filter((m) => base.includes(m) || actuales.includes(m));
  return todos.map((m) => ({ modulo: m, etiqueta: etiquetaDe(servicios, m) }));
};

/** Servicio marcado por defecto en un conductor nuevo. */
export const modulosPorDefecto = (servicios: ServicioEmpresa[]): Modulo[] => {
  const opciones = opcionesServicio(servicios, []);
  if (opciones.some((o) => o.modulo === 'conductor')) return ['conductor'];
  return opciones.length > 0 ? [opciones[0].modulo] : ['conductor'];
};

interface FichaConductor {
  modulos?: string[] | null;
  /** Texto guardado en la base; null = la ficha aún no tiene servicios definidos. */
  modulosTexto?: string | null;
  tipo?: string | null;
  turismo?: string | null;
  ruta?: string | null;
}

/**
 * Servicios de un conductor. Si ya los tiene guardados, esos; si no (fichas anteriores al cambio), se deducen de
 * sus marcas de turismo y rutas y del tipo de movilbus. «Tdp Mayores» no es un servicio de la app: queda sin servicios.
 */
export const modulosDe = (c: FichaConductor): Modulo[] => {
  // Servicios ya definidos (aunque sean ninguno): se respetan tal cual.
  if (c.modulosTexto != null && c.modulosTexto !== '') return (c.modulos ?? []).filter(esModulo);

  const tipo = (c.tipo ?? '').trim();
  if (tipo === 'Tdp Mayores') return [];

  const deducidos: Modulo[] = [];
  if (c.turismo === '1' || tipo === 'Turismo') deducidos.push('turismo');
  if (c.ruta === '1' || tipo === 'Rutas') deducidos.push('rutas');
  return deducidos.length > 0 ? deducidos : ['conductor'];
};

/** Mensaje claro del servidor para mostrar en un aviso. */
export const leerMensajeError = async (response: Response): Promise<string> => {
  const texto = await response.text();
  try {
    const json = JSON.parse(texto);
    const mensaje = json?.message ?? json?.mensaje;
    if (typeof mensaje === 'string' && mensaje) return mensaje;
  } catch {
    // no era JSON
  }
  return `Error ${response.status}${texto ? `: ${texto}` : ''}`;
};
