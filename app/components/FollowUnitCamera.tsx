'use client';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Maximize,
  Minimize,
  Pin,
  X,
} from 'lucide-react';

interface DeviceData {
  deviceId: string;
  lastValidLatitude: number;
  lastValidLongitude: number;
  lastValidSpeed: number;
  direccion: string;
  lastValidHeading: number;
  lastGPSTimestamp?: number;
  ultimoServicio?: {
    conductor?: {
      apepate?: string;
    };
    numero?: string;
    empresa?: string;
    tipo?: string;
  } | null;
}

interface FollowUnitCameraProps {
  device: DeviceData;
  onClose?: () => void;
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
  /**
   * Ya no se usa: el botón "abrir seguimiento en nueva pestaña" se quitó del visor
   * (sigue disponible en el popup de la unidad). Se conserva para no romper llamadas.
   */
  followPath?: string;
  /**
   * Usa el embed público de Google ("Compartir > Insertar mapa"), que no
   * lleva API key ni está ligado a ninguna cuenta de facturación.
   * subtrackvelnew lo exige: ahí no debe usarse ninguna API key de Google.
   */
  keyless?: boolean;
  /**
   * Fijado: el visor sigue abierto aunque se cierre el popup de la unidad, y se
   * mantiene al cambiar de unidad hasta que se desactive. Sin fijar, se cierra
   * junto con el popup. Si no se pasa onTogglePin, no se muestra el botón.
   */
  pinned?: boolean;
  onTogglePin?: () => void;
  /**
   * Incrustado: miniatura que llena el hueco que le da el panel de telemetría, en vez de flotar
   * en la esquina. Al hacer clic se amplía justo encima del panel (el ancestro posicionado).
   * Sin fijar ni cerrar: vive con el panel.
   */
  embedded?: boolean;
}

const GOOGLE_MAPS_API_KEY =
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY_K ||
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
  '';

export default function FollowUnitCamera({
  device,
  onClose,
  isMinimized: controlledMinimized,
  onToggleMinimize,
  keyless = false,
  pinned = false,
  onTogglePin,
  embedded = false,
}: FollowUnitCameraProps) {
  const [internalMinimized, setInternalMinimized] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const isMinimized =
    controlledMinimized !== undefined ? controlledMinimized : internalMinimized;

  const handleToggleMinimize = () => {
    if (onToggleMinimize) {
      onToggleMinimize();
    } else {
      setInternalMinimized((prev) => !prev);
    }
  };

  // Redondear a 4 decimales (~11m de precisión) para que el iframe no parpadee ni se recargue
  // continuamente si el vehículo está detenido o con microvariaciones de GPS
  const roundedLat = device.lastValidLatitude
    ? Number(device.lastValidLatitude.toFixed(4))
    : null;
  const roundedLng = device.lastValidLongitude
    ? Number(device.lastValidLongitude.toFixed(4))
    : null;
  const headingSector = Math.floor((device.lastValidHeading || 0) / 45) * 45;

  const embedUrl = useMemo(() => {
    if (roundedLat == null || roundedLng == null) {
      return '';
    }
    if (keyless) {
      return `https://www.google.com/maps/embed?pb=!6m7!1m6!2m2!1d${roundedLat}!2d${roundedLng}!3f${headingSector}!4f0!5f0.7820865974627469`;
    }
    if (!GOOGLE_MAPS_API_KEY) {
      return '';
    }
    return `https://www.google.com/maps/embed/v1/streetview?location=${roundedLat},${roundedLng}&heading=${headingSector}&pitch=0&fov=90&key=${GOOGLE_MAPS_API_KEY}`;
  }, [roundedLat, roundedLng, headingSector, keyless]);

  // Doble buffer de iframes para eliminar el parpadeo negro durante las transiciones de posición
  const [currentUrl, setCurrentUrl] = useState<string>(embedUrl);
  const [incomingUrl, setIncomingUrl] = useState<string | null>(null);
  const [incomingReady, setIncomingReady] = useState<boolean>(false);
  const timeoutsRef = useRef<NodeJS.Timeout[]>([]);
  const lastDeviceIdRef = useRef(device.deviceId);

  // Sincronizar embedUrl cuando cambia de posición o de vehículo
  React.useEffect(() => {
    if (lastDeviceIdRef.current !== device.deviceId) {
      lastDeviceIdRef.current = device.deviceId;
      timeoutsRef.current.forEach((t) => clearTimeout(t));
      timeoutsRef.current = [];
      setIncomingUrl(null);
      setIncomingReady(false);
      setCurrentUrl(embedUrl);
      return;
    }

    if (!embedUrl) return;

    if (!currentUrl) {
      setCurrentUrl(embedUrl);
      return;
    }

    if (embedUrl === currentUrl || embedUrl === incomingUrl) {
      return;
    }

    // Nuevo destino: precargar en el segundo iframe mientras el actual permanece visible sin pantalla negra
    setIncomingUrl(embedUrl);
    setIncomingReady(false);
  }, [embedUrl, currentUrl, incomingUrl, device.deviceId]);

  const handleIncomingLoad = () => {
    // Esperar a que el canvas de Google Maps dibuje el primer frame
    const t1 = setTimeout(() => {
      setIncomingReady(true);

      // Una vez completada la transición suave (300ms), actualizar currentUrl y limpiar
      const t2 = setTimeout(() => {
        setIncomingUrl((latestIncoming) => {
          if (latestIncoming) {
            setCurrentUrl(latestIncoming);
          }
          return null;
        });
        setIncomingReady(false);
      }, 350);

      timeoutsRef.current.push(t2);
    }, 400);

    timeoutsRef.current.push(t1);
  };

  React.useEffect(() => {
    return () => {
      timeoutsRef.current.forEach((t) => clearTimeout(t));
      timeoutsRef.current = [];
    };
  }, []);

  const speed = Math.round(device.lastValidSpeed || 0);

  // Avisa dónde está el visor (al abrir, cambiar de tamaño o cerrar) para que
  // otros elementos flotantes de la esquina, como el botón de Novedades, se acomoden al instante.
  const asideRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = asideRef.current;
    if (!el) return;
    const emit = () =>
      window.dispatchEvent(
        new CustomEvent('trackvel:camera-viewer', { detail: { top: el.getBoundingClientRect().top } }),
      );
    emit();
    const ro = new ResizeObserver(emit);
    ro.observe(el);
    window.addEventListener('resize', emit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', emit);
      window.dispatchEvent(new CustomEvent('trackvel:camera-viewer', { detail: null }));
    };
  }, []);

  // Cabecera en el azul del sistema (barra superior y sidebar)
  const headerBtn =
    'flex h-6 w-6 items-center justify-center rounded-[5px] text-white/85 transition-colors hover:bg-white/15 hover:text-white';

  const visor = (
    <>
      {/* Iframe actual (permanece visible mientras el nuevo carga para evitar pantalla negra) */}
      {currentUrl && (
        <iframe
          key={currentUrl}
          src={currentUrl}
          style={{
            position: 'absolute',
            top: '-95px',
            left: '0',
            width: 'calc(100% + 60px)',
            height: 'calc(100% + 111px)',
            border: 0,
            zIndex: 1,
            opacity: 1,
          }}
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title={`Street View - ${device.deviceId}`}
        />
      )}

      {/* Iframe entrante (se precarga con opacity 0 encima y hace transición suave cuando esté listo) */}
      {incomingUrl && (
        <iframe
          key={incomingUrl}
          src={incomingUrl}
          onLoad={handleIncomingLoad}
          style={{
            position: 'absolute',
            top: '-95px',
            left: '0',
            width: 'calc(100% + 60px)',
            height: 'calc(100% + 111px)',
            border: 0,
            zIndex: 2,
            opacity: incomingReady ? 1 : 0,
            transition: 'opacity 300ms ease-in-out',
          }}
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title={`Street View nuevo - ${device.deviceId}`}
        />
      )}

      {!currentUrl && !incomingUrl && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center text-xs text-neutral-400">
          <Camera className="h-6 w-6 text-neutral-500" />
          {/* En la miniatura no cabe el texto: basta el ícono */}
          {(!embedded || isExpanded) && <span>Cargando vista de calle...</span>}
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <section
        aria-label="Cámara fija de unidad"
        className={`isolate overflow-hidden rounded-[6px] border border-[var(--border)] bg-neutral-900 ${
          isExpanded
            ? 'absolute bottom-[min(calc(100%+8px),calc(100vh-324px))] right-0 z-10 h-[260px] w-[420px] max-w-full shadow-[0_8px_24px_rgba(15,27,45,0.16)]'
            : 'relative w-full'
        }`}
      >
        {visor}
        <span className="pointer-events-none absolute bottom-1 left-1 z-10 rounded-[4px] bg-[rgba(15,27,45,.72)] px-1 text-[10px] leading-[15px] text-white">
          Vista de calle
        </span>
        {isExpanded ? (
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            title="Tamaño normal"
            aria-label="Tamaño normal"
            className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-[6px] bg-[rgba(15,27,45,.72)] text-white hover:bg-[rgba(15,27,45,.9)]"
          >
            <Minimize size={14} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            title="Ampliar vista de calle"
            aria-label="Ampliar vista de calle"
            className="absolute inset-0 z-10 h-full w-full cursor-zoom-in"
          />
        )}
      </section>
    );
  }

  return (
    <aside
      ref={asideRef}
      aria-label="Cámara fija de unidad"
      className={`fixed bottom-4 right-4 z-[990] select-none overflow-hidden rounded-lg bg-white shadow-[0_2px_6px_rgba(15,23,42,0.12),0_12px_28px_rgba(15,23,42,0.18)] transition-[width] duration-200 max-w-[calc(100vw-32px)] ${
        isExpanded ? 'w-[560px]' : 'w-[310px]'
      }`}
      style={{ fontFamily: "'IBM Plex Sans', 'Segoe UI', sans-serif" }}
    >
      <div className="flex h-8 items-center gap-1.5 bg-[#113EB9] pl-3 pr-1">
        <span className="flex-1 truncate text-[13px] font-semibold tracking-[0.01em] text-white">
          {device.deviceId.toUpperCase()}
        </span>

        <span className="flex-shrink-0 text-[12px] tabular-nums text-white/70">
          <span className="font-semibold text-white">{speed}</span> km/h
        </span>

        <span className="mx-0.5 h-4 w-px flex-shrink-0 bg-white/25" />

        <div className="flex flex-shrink-0 items-center">
          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              aria-pressed={pinned}
              title={
                pinned
                  ? 'Fijado: sigue abierto aunque cierres el popup. Clic para desfijar'
                  : 'Fijar visor: que no se cierre al cerrar el popup'
              }
              className={
                pinned
                  ? 'flex h-6 w-6 items-center justify-center rounded-[5px] bg-white text-[#113EB9] transition-colors hover:bg-white/90'
                  : headerBtn
              }
            >
              <Pin size={14} className={pinned ? 'fill-current' : ''} />
            </button>
          )}

          {!isMinimized && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              title={isExpanded ? 'Tamaño normal' : 'Agrandar visor'}
              className={`${headerBtn} ${isExpanded ? 'bg-white/15 text-white' : ''}`}
            >
              {isExpanded ? <Minimize size={14} /> : <Maximize size={14} />}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleMinimize}
            title={isMinimized ? 'Mostrar visor' : 'Minimizar visor'}
            className={headerBtn}
          >
            {isMinimized ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Detener cámara fija y cerrar"
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-white/85 transition-colors hover:bg-red-600 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          {/* overflow hidden recorta la tarjeta de dirección, los controles laterales y la franja inferior del embed */}
          <div
            className={`relative w-full bg-neutral-900 overflow-hidden transition-[height] duration-200 ${
              isExpanded ? 'h-[320px]' : 'h-[180px]'
            }`}
          >
            {visor}
          </div>

 
        </>
      )}
    </aside>
  );
}
