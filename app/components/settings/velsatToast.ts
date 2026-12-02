'use client';

import { toast, type ExternalToast } from 'sonner';

/*
 * Estilo único de los avisos de Trackvel: fondo de color fuerte y letras blancas
 * (clase "velsat-alert-toast", ver globals.css). Nunca salen centrados:
 * - Pantallas con mapa: arriba a la izquierda, sobre el panel de unidades.
 * - Demás pantallas: arriba a la derecha.
 */

export const VELSAT_TOAST_CLASS = 'velsat-alert-toast';

export function velsatToastPosition(): 'top-left' | 'top-right' {
  const hasMap = typeof document !== 'undefined' && Boolean(document.querySelector('.gm-style'));
  return hasMap ? 'top-left' : 'top-right';
}

const withStyle = (opts: ExternalToast = {}): ExternalToast => ({
  position: velsatToastPosition(),
  ...opts,
  className: [VELSAT_TOAST_CLASS, opts.className].filter(Boolean).join(' '),
});

export const velsatToast = {
  success: (title: string, opts?: ExternalToast) => toast.success(title, withStyle(opts)),
  error: (title: string, opts?: ExternalToast) => toast.error(title, withStyle(opts)),
  warning: (title: string, opts?: ExternalToast) => toast.warning(title, withStyle(opts)),
  info: (title: string, opts?: ExternalToast) => toast.info(title, withStyle(opts)),
};
