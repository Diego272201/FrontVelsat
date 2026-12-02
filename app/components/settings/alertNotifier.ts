'use client';

import { toast } from 'sonner';
import type { SoundId } from './types';
import type { SeveridadAlerta } from './settingsApi';
import { getAlertSoundConfig } from './useUserSettings';
import { isAudioBlocked, startSound, type SoundHandle } from './soundPlayer';
import { VELSAT_TOAST_CLASS, velsatToast, velsatToastPosition } from './velsatToast';

/*
 * Aviso en pantalla + sonido de una alerta, según Configuración > Alertas y sonidos.
 * Lo usan las alertas de SignalR (geocercas y del equipo) y el exceso de velocidad del mapa.
 */

const claimed = new Map<string, number>();
const loopingSounds = new Map<string, SoundHandle>();
let audioHintShown = false;

/**
 * true solo la primera vez que se reclama `key` dentro de `windowMs` (en toda la página).
 * Sirve para no avisar dos veces de la misma alerta: la campana se monta varias veces,
 * el servidor puede repetir el evento y el exceso de velocidad puede llegar por dos vías.
 */
export function claimOnce(key: string, windowMs: number, timeMs: number = Date.now()): boolean {
  const previous = claimed.get(key);
  if (previous !== undefined && Math.abs(timeMs - previous) < windowMs) return false;
  claimed.set(key, timeMs);
  if (claimed.size > 500) {
    const oldest = claimed.keys().next().value;
    if (oldest !== undefined) claimed.delete(oldest);
  }
  return true;
}

export function stopLoopingAlertSound(id: string) {
  loopingSounds.get(id)?.stop();
  loopingSounds.delete(id);
}

export interface NotifyAlertOptions {
  /** Id único del aviso (también evita avisos duplicados en sonner) */
  id: string;
  eventKey: string;
  title: string;
  description?: string;
  severity?: SeveridadAlerta | null;
  /** Sonido que mandó el servidor con la alerta (tiene prioridad sobre la caché local) */
  sound?: SoundId | null;
  volume?: number | null;
  loop?: boolean | null;
  /**
   * El servidor ya filtró la alerta por la configuración de la cuenta: se avisa aunque la
   * caché local todavía no tenga ese tipo agregado.
   */
  trustServer?: boolean;
  /** Agrega el botón OK al aviso (aunque el sonido no se repita) y se ejecuta al pulsarlo */
  onOk?: () => void;
}

/** Color de fondo del aviso según el tipo de alerta */
function alertToastBackground(eventKey: string, severity?: SeveridadAlerta | null): string {
  if (eventKey === 'geofenceEnter') return '#059669'; // verde
  if (eventKey === 'geofenceExit') return '#ea580c'; // naranja
  if (severity === 'critical') return '#dc2626'; // rojo
  if (severity === 'warning') return '#ea580c'; // naranja
  return '#2563eb'; // azul
}

/** Muestra el aviso y reproduce el sonido. Devuelve false si el tipo no está en "Mis notificaciones". */
export function notifyAlert(opts: NotifyAlertOptions): boolean {
  const cfg = getAlertSoundConfig(opts.eventKey);
  if (!cfg.enabled && !opts.trustServer) {
    console.info('[Alertas] Notificación no agregada en Configuración, sin aviso ni sonido:', opts.id);
    return false;
  }

  const sound: SoundId = opts.sound ?? (cfg.enabled ? cfg.sound : 'beep');
  const volume = opts.volume ?? (cfg.enabled ? cfg.volume : 80);
  const loop = Boolean(opts.loop ?? (cfg.enabled ? cfg.loop : false));

  // 1. Aviso en pantalla primero: si el audio fallara, el aviso ya salió.
  // Fondo de color fuerte y letras blancas (estilos en globals.css). En las pantallas con
  // mapa van arriba a la izquierda, en el espacio libre sobre el panel de unidades; en las
  // demás, arriba a la derecha.
  const bg = alertToastBackground(opts.eventKey, opts.severity);
  const toastOptions = {
    id: opts.id,
    description: opts.description,
    position: velsatToastPosition(),
    className: VELSAT_TOAST_CLASS,
    style: { background: bg, color: '#fff', borderColor: bg },
    actionButtonStyle: { background: '#fff', color: bg, fontWeight: 600 },
    duration: opts.severity === 'critical' ? 12000 : 7000,
    ...(loop ? { duration: Infinity } : {}),
    ...(loop || opts.onOk
      ? {
          action: {
            label: 'OK',
            onClick: () => {
              stopLoopingAlertSound(opts.id);
              opts.onOk?.();
            },
          },
          onDismiss: () => stopLoopingAlertSound(opts.id),
        }
      : {}),
  };
  if (opts.eventKey === 'geofenceEnter') toast.success(opts.title, toastOptions);
  else if (opts.eventKey === 'geofenceExit') toast.warning(opts.title, toastOptions);
  else if (opts.severity === 'critical') toast.error(opts.title, toastOptions);
  else if (opts.severity === 'warning') toast.warning(opts.title, toastOptions);
  else toast.info(opts.title, toastOptions);

  // 2. Sonido, protegido para que un error de audio no afecte a nada más
  let soundNote = 'sin sonido (silenciado u horario de silencio)';
  if (!cfg.muteAll && sound !== 'none') {
    try {
      stopLoopingAlertSound(opts.id);
      const handle = startSound(sound, volume, cfg.masterVolume, loop);
      if (loop || opts.onOk) loopingSounds.set(opts.id, handle);
      soundNote = `sonido ${sound}${loop ? ' (repite hasta OK)' : ''}`;

      // Sin ningún clic en la página el navegador no deja sonar: se avisa una vez
      if (isAudioBlocked()) {
        soundNote += ' — bloqueado por el navegador hasta un clic';
        if (!audioHintShown) {
          audioHintShown = true;
          velsatToast.info('Haz clic en cualquier parte de la página para activar el sonido de las alertas', {
            id: 'alerts-audio-blocked',
            duration: 10000,
          });
        }
      }
    } catch (err) {
      soundNote = 'error al reproducir sonido';
      console.warn('[Alertas] No se pudo reproducir el sonido:', err);
    }
  }
  console.info(`[Alertas] Aviso mostrado: ${opts.title} · ${soundNote}`);
  return true;
}

/* ===================================================================================
 * SIMULADOR DE ALERTAS (solo en desarrollo, `npm run dev`; no existe en producción)
 *
 * Para ver cómo se verán y sonarán las alertas en tiempo real sin esperar una real.
 * En la consola del navegador (F12 → Consola), en cualquier pantalla de Trackvel:
 *
 *   simularAlertas()            → lanza todos los tipos, uno cada 1.5 s
 *   simularAlertas('sos')       → solo uno: entrada, salida, velocidad, sos, energia,
 *                                 encendido, apagado, online, offline
 *   simularAlertas('todas', { sinSonido: true })  → sin sonido
 * =================================================================================== */

type SimulatedAlert = Omit<NotifyAlertOptions, 'id' | 'description' | 'trustServer'> & { speed?: number };

const SIMULATED_ALERTS: Record<string, SimulatedAlert> = {
  entrada: { eventKey: 'geofenceEnter', title: 'S119-CML417 entró a Desembarque (Rampa Ato)', severity: 'info', sound: 'ding' },
  salida: { eventKey: 'geofenceExit', title: '834-D6Y950 salió de Base Lima — permanencia 42 min', severity: 'info', sound: 'chime' },
  velocidad: { eventKey: 'deviceOverspeed', title: '314-CZY432 · Exceso de velocidad', severity: 'warning', sound: 'classic', speed: 98 },
  sos: { eventKey: 'alarm:sos', title: 'H449-BXR060 · Botón de pánico (SOS)', severity: 'critical', sound: 'siren', loop: true },
  energia: { eventKey: 'alarm:powercut', title: 'H450-BXQ494 · Corte de energía', severity: 'critical', sound: 'alarm' },
  encendido: { eventKey: 'ignitionOn', title: '312-DAJ135 · Encendido de motor', severity: 'info', sound: 'ding' },
  apagado: { eventKey: 'ignitionOff', title: '320-DAH636 · Apagado de motor', severity: 'info', sound: 'ding' },
  online: { eventKey: 'deviceOnline', title: 'H442-BXR197 · Unidad en línea', severity: 'info', sound: 'beep' },
  offline: { eventKey: 'deviceOffline', title: 'H443-BXR383 · Unidad desconectada', severity: 'warning', sound: 'chime' },
};

let simSeq = 0;

function simulateAlerts(tipo: string = 'todas', opciones: { sinSonido?: boolean } = {}) {
  const keys = tipo === 'todas' ? Object.keys(SIMULATED_ALERTS) : [tipo];
  const unknown = keys.filter((k) => !SIMULATED_ALERTS[k]);
  if (unknown.length) {
    console.warn(`[Simulador] Tipo desconocido: ${unknown.join(', ')}. Usa: todas, ${Object.keys(SIMULATED_ALERTS).join(', ')}`);
    return;
  }
  keys.forEach((key, i) => {
    setTimeout(() => {
      const { speed, ...alert } = SIMULATED_ALERTS[key];
      const hora = new Date().toLocaleTimeString('es-PE');
      notifyAlert({
        ...alert,
        id: `simulada-${key}-${++simSeq}`,
        description: `Hora: ${hora}${speed ? ` · ${speed} km/h` : ''}`,
        sound: opciones.sinSonido ? 'none' : alert.sound,
        // Se muestra aunque el tipo no esté en "Mis notificaciones"
        trustServer: true,
      });
    }, i * 1500);
  });
  console.info(`[Simulador] ${keys.length} alerta(s) simulada(s). Tipos: todas, ${Object.keys(SIMULATED_ALERTS).join(', ')}`);
}

if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
  (window as unknown as { simularAlertas: typeof simulateAlerts }).simularAlertas = simulateAlerts;
}
