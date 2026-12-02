'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { velsatToast } from './velsatToast';

/**
 * Avisos de la pantalla de Configuración.
 *
 * El panel de Configuración se dibuja en un portal con z-index 10000, por encima de todo
 * (incluido el <Toaster> de sonner de cada página, que queda dentro de un contexto de apilado
 * más bajo y se ve DETRÁS del panel). Por eso estos avisos se pintan dentro del propio portal,
 * con un z-index mayor que el del panel. Si no hay un <SettingsToaster> montado, se usa sonner.
 */

type Kind = 'success' | 'error' | 'warning' | 'info';

interface ToastOptions {
  description?: string;
  /** Milisegundos en pantalla (por defecto 4000) */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  kind: Kind;
  title: string;
}

const listeners = new Set<(item: ToastItem) => void>();
let seq = 0;

function emit(kind: Kind, title: string, opts: ToastOptions = {}) {
  if (listeners.size === 0) {
    velsatToast[kind](title, { description: opts.description, duration: opts.duration });
    return;
  }
  const item: ToastItem = { id: ++seq, kind, title, ...opts };
  // El menú de usuario se monta dos veces en la barra: un solo contenedor muestra el aviso
  Array.from(listeners).pop()?.(item);
}

export const settingsToast = {
  success: (title: string, opts?: ToastOptions) => emit('success', title, opts),
  error: (title: string, opts?: ToastOptions) => emit('error', title, opts),
  warning: (title: string, opts?: ToastOptions) => emit('warning', title, opts),
  info: (title: string, opts?: ToastOptions) => emit('info', title, opts),
};

// Mismos colores que los avisos de alertas (globals.css, .velsat-alert-toast)
const STYLES: Record<Kind, { bg: string; icon: React.ElementType }> = {
  success: { bg: 'bg-[#059669]', icon: CheckCircle2 },
  error: { bg: 'bg-[#dc2626]', icon: XCircle },
  warning: { bg: 'bg-[#ea580c]', icon: AlertTriangle },
  info: { bg: 'bg-[#2563eb]', icon: Info },
};

/** Borde inferior de las alertas en tiempo real que ocupan la misma esquina (0 si no hay) */
function alertsBottom(): number {
  const toasts = document.querySelectorAll(
    "[data-sonner-toaster][data-x-position='left'][data-y-position='top'] [data-sonner-toast]",
  );
  return Array.from(toasts).reduce((max, t) => Math.max(max, t.getBoundingClientRect().bottom), 0);
}

const TOP_PX = 50;

export function SettingsToaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [top, setTop] = useState(TOP_PX);

  // Si hay alertas en tiempo real en esa esquina, estos avisos van justo debajo (no se tapan)
  const hasItems = items.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    const place = () => setTop(Math.max(TOP_PX, Math.round(alertsBottom()) + 10));
    place();
    const id = setInterval(place, 200);
    return () => clearInterval(id);
  }, [hasItems]);

  useEffect(() => {
    const onToast = (item: ToastItem) => {
      setItems((prev) => [...prev, item]);
      setTimeout(
        () => setItems((prev) => prev.filter((i) => i.id !== item.id)),
        item.duration ?? 4000,
      );
    };
    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
    };
  }, []);

  const dismiss = (id: number) => setItems((prev) => prev.filter((i) => i.id !== id));

  return (
    // Por encima del panel de Configuración (z-[10000]); no bloquea los clics fuera de los avisos.
    // Arriba a la izquierda, donde salen las demás alertas (en celular, a todo el ancho).
    <div
      className="pointer-events-none fixed inset-x-4 z-[10001] flex flex-col gap-2 transition-[top] duration-200 sm:left-[10px] sm:right-auto sm:w-[288px]"
      style={{ top }}
    >
      <AnimatePresence initial={false}>
        {items.map((t) => {
          const { bg, icon: Icon } = STYLES[t.kind];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              transition={{ duration: 0.2 }}
              role="status"
              className={`pointer-events-auto flex w-full items-start gap-2.5 rounded-lg p-3.5 text-white shadow-[0_10px_25px_-5px_rgba(0,0,0,0.35),0_4px_10px_-4px_rgba(0,0,0,0.25)] ${bg}`}
            >
              <Icon size={18} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-snug">{t.title}</p>
                {t.description && <p className="mt-0.5 text-[12px] leading-snug text-white/90">{t.description}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100"
                aria-label="Cerrar aviso"
              >
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
