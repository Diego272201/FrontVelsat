'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Gauge, Loader2, LocateFixed, MapPin } from 'lucide-react';
import { useGoogleMaps } from '@/context/GoogleMapsContext';
import { EficienciaApiError, EventoConduccion, FiltroEventos, FiltroPeriodo, obtenerEventos } from '../eficienciaApi';

/**
 * Eventos de conducción eficiente en el mapa (GET /api/conduccioneficiente/eventos).
 * Son exactamente los eventos que se cuentan en la tabla, así que los marcadores coinciden con los totales.
 */

/** Misma separación que las columnas de la tabla */
type Categoria = 'acelBaja' | 'acelAlta' | 'frenoBajo' | 'frenoAlto' | 'giros' | 'excesos' | 'alarmas';

/** Forma del ícono: cada evento se reconoce por su dibujo, no por el color */
type Glifo = 'acel' | 'freno' | 'giro' | 'exceso' | 'alarma';

/**
 * Solo dos colores: azul para los eventos normales y rojo para los más riesgosos
 * (a alta velocidad, excesos y alarmas).
 */
const AZUL = { relleno: '#1F4FD1', borde: '#1A42B0' };
const ROJO = { relleno: '#C2312F', borde: '#8F2422' };

const CATEGORIAS: { id: Categoria; nombre: string; corto: string; glifo: Glifo; grave: boolean }[] = [
  { id: 'acelBaja', nombre: 'Aceleración brusca a baja velocidad', corto: 'Acel. baja', glifo: 'acel', grave: false },
  { id: 'acelAlta', nombre: 'Aceleración brusca a alta velocidad', corto: 'Acel. alta', glifo: 'acel', grave: true },
  { id: 'frenoBajo', nombre: 'Frenada brusca a baja velocidad', corto: 'Frenada baja', glifo: 'freno', grave: false },
  { id: 'frenoAlto', nombre: 'Frenada brusca a alta velocidad', corto: 'Frenada alta', glifo: 'freno', grave: true },
  { id: 'giros', nombre: 'Giro brusco', corto: 'Giros', glifo: 'giro', grave: false },
  { id: 'excesos', nombre: 'Exceso de velocidad', corto: 'Exceso vel.', glifo: 'exceso', grave: true },
  { id: 'alarmas', nombre: 'Alarma del equipo', corto: 'Alarmas', glifo: 'alarma', grave: true },
];
const CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c])) as Record<Categoria, (typeof CATEGORIAS)[number]>;
const colorDe = (c: Categoria) => (CATEGORIA[c].grave ? ROJO : AZUL);

/** Trazos de cada ícono (lienzo de 24×24, estilo lucide) */
const TRAZOS: Record<Glifo, string[]> = {
  // Flechas hacia arriba: el vehículo gana velocidad de golpe
  acel: ['m17 11-5-5-5 5', 'm17 18-5-5-5 5'],
  // Flechas hacia abajo: pierde velocidad de golpe
  freno: ['m7 6 5 5 5-5', 'm7 13 5 5 5-5'],
  // Flecha que dobla
  giro: ['m14 15 5-5-5-5', 'M4 20v-6a4 4 0 0 1 4-4h11'],
  // Velocímetro con la aguja al máximo
  exceso: ['m12 14 4.5-4.5', 'M3.34 19a10 10 0 1 1 17.32 0'],
  // Triángulo de advertencia
  alarma: ['M10.3 4.2 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z', 'M12 9.5v4', 'M12 17.2h.01'],
};

const trazosSvg = (g: Glifo, color: string, ancho: number) =>
  TRAZOS[g].map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${ancho}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');

/**
 * Pin del mapa: gota del color del evento, círculo blanco y el ícono dentro, con sombra en el piso.
 * Lienzo de 36×48; la punta (donde ocurrió el evento) queda en (18, 44).
 */
function pinSvg(cat: Categoria) {
  const { glifo } = CATEGORIA[cat];
  const { relleno, borde } = colorDe(cat);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="48" viewBox="0 0 36 48">
    <ellipse cx="18" cy="45" rx="6.5" ry="2.2" fill="#0F1B2D" opacity="0.28"/>
    <path d="M18 1.5C9.4 1.5 2.5 8.3 2.5 16.8c0 10.9 13.1 24.9 14.4 26.3a1.5 1.5 0 0 0 2.2 0c1.3-1.4 14.4-15.4 14.4-26.3C33.5 8.3 26.6 1.5 18 1.5Z" fill="${relleno}" stroke="${borde}" stroke-width="1.5"/>
    <circle cx="18" cy="16.5" r="11.5" fill="#ffffff"/>
    <g transform="translate(8.4 6.9) scale(0.8)">${trazosSvg(glifo, relleno, 2.7)}</g>
  </svg>`;
}

/** Icono del marcador; el elegido se ve más grande */
const iconoMarcador = (cat: Categoria, grande = false): google.maps.Icon => {
  const k = grande ? 1 : 0.78;
  return {
    url: urlPin(cat),
    scaledSize: new google.maps.Size(36 * k, 48 * k),
    anchor: new google.maps.Point(18 * k, 44 * k),
  };
};

const cacheIconos = new Map<string, string>();
function urlPin(cat: Categoria) {
  let url = cacheIconos.get(cat);
  if (!url) {
    url = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(pinSvg(cat))}`;
    cacheIconos.set(cat, url);
  }
  return url;
}

/** Ícono redondo para la lista, los chips y el globo del mapa */
function IconoEvento({ cat, tam = 22, invertido = false }: { cat: Categoria; tam?: number; invertido?: boolean }) {
  const { relleno } = colorDe(cat);
  const fondo = invertido ? '#ffffff' : relleno;
  const trazo = invertido ? relleno : '#ffffff';
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" className="flex-shrink-0" aria-hidden>
      <circle cx="12" cy="12" r="12" fill={fondo} />
      <g transform="translate(5 5) scale(0.5833)" dangerouslySetInnerHTML={{ __html: trazosSvg(CATEGORIA[cat].glifo, trazo, 2.6) }} />
    </svg>
  );
}

const iconoInfoSvg = (cat: Categoria) =>
  `<svg width="17" height="17" viewBox="0 0 24 24" style="flex-shrink:0"><circle cx="12" cy="12" r="12" fill="${colorDe(cat).relleno}"/><g transform="translate(5 5) scale(0.5833)">${trazosSvg(
    CATEGORIA[cat].glifo,
    '#ffffff',
    2.6,
  )}</g></svg>`;

function categoriaDe(e: EventoConduccion): Categoria {
  if (e.tipo === 'frenada') return e.alta ? 'frenoAlto' : 'frenoBajo';
  if (e.tipo === 'aceleracion') return e.alta ? 'acelAlta' : 'acelBaja';
  if (e.tipo === 'giro') return 'giros';
  if (e.tipo === 'exceso') return 'excesos';
  return 'alarmas';
}

/** Alarmas de Traccar más comunes */
const ALARMAS: Record<string, string> = {
  powerCut: 'Corte de energía',
  powerRestored: 'Energía restaurada',
  powerOff: 'Equipo apagado',
  powerOn: 'Equipo encendido',
  sos: 'SOS (pánico)',
  lowBattery: 'Batería baja',
  lowPower: 'Voltaje bajo',
  tampering: 'Manipulación del equipo',
  jamming: 'Bloqueo de señal (jamming)',
  gpsAntennaCut: 'Antena GPS desconectada',
  vibration: 'Vibración',
  accident: 'Accidente',
  tow: 'Remolque',
  door: 'Puerta',
  movement: 'Movimiento',
  overspeed: 'Exceso de velocidad',
};

interface Punto extends EventoConduccion {
  id: string;
  cat: Categoria;
  lat: number;
  lng: number;
}

const LIMA = { lat: -12.046, lng: -77.043 };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** "16/12/2026 09:43:52" → "16/12 · 09:43:52" */
const horaCorta = (h: string) => {
  const [fecha, hora] = h.split(' ');
  return `${fecha?.slice(0, 5) ?? ''} · ${hora ?? ''}`;
};

const nombreEvento = (e: Punto) => (e.cat === 'alarmas' && e.alarma ? ALARMAS[e.alarma] ?? e.alarma : CATEGORIA[e.cat].nombre);

/** Conductor: nombre; si el iButton no está vinculado, su código; sin llave, "Ningún conductor" */
const conductorDe = (e: EventoConduccion) =>
  e.conductor || (e.codigoIbutton ? `${e.codigoIbutton.replace(/(.{4})(?=.)/g, '$1 ')} (no registrado)` : 'Ningún conductor');

/**
 * Contenido del globo. La app oculta la X de Google en todos los mapas (globals.css),
 * así que el globo trae su propio botón de cerrar.
 */
function contenidoInfo(e: Punto, onCerrar: () => void) {
  const filas: [string, string][] = [
    ['Fecha', horaCorta(e.hora)],
    ['Velocidad', e.velocidadKmh !== null ? `${e.velocidadKmh} km/h` : '—'],
    ['Vehículo', e.placa.toUpperCase()],
    ['Conductor', conductorDe(e)],
  ];
  const div = document.createElement('div');
  div.style.cssText = "font-family:'IBM Plex Sans','Segoe UI',sans-serif;min-width:190px;max-width:250px;padding:8px 10px 8px 10px";
  div.innerHTML = `
    <div style="display:flex;align-items:center;gap:6px;margin-bottom:5px">
      ${iconoInfoSvg(e.cat)}
      <span style="flex:1;font-weight:700;font-size:11.5px;line-height:1.3;color:#0F1B2D">${esc(nombreEvento(e))}</span>
      <button type="button" data-cerrar aria-label="Cerrar" title="Cerrar"
        style="flex-shrink:0;display:flex;align-items:center;justify-content:center;width:20px;height:20px;margin:-2px -4px 0 4px;border:0;border-radius:5px;background:transparent;color:#5F6E84;cursor:pointer">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <table style="font-size:11px;line-height:1.45;border-collapse:collapse">
      ${filas
        .map(([k, v]) => `<tr><td style="color:#5F6E84;padding:0 8px 0 0;white-space:nowrap">${esc(k)}</td><td style="color:#0F1B2D;font-weight:600">${esc(v)}</td></tr>`)
        .join('')}
    </table>`;
  const boton = div.querySelector<HTMLButtonElement>('[data-cerrar]');
  if (boton) {
    boton.addEventListener('mouseenter', () => (boton.style.background = '#f1f5f9'));
    boton.addEventListener('mouseleave', () => (boton.style.background = 'transparent'));
    boton.addEventListener('click', onCerrar);
  }
  return div;
}

export default function MapaEventos({
  codusuario,
  filtro,
  seleccion: filtroFila,
  titulo,
  acciones,
  alto = '380px',
}: {
  codusuario: string;
  /** Mismo periodo que la tabla */
  filtro: FiltroPeriodo;
  /** La fila elegida: su placa o su conductor ("ninguno" para la fila sin conductor) */
  seleccion: FiltroEventos;
  /** Qué fila se está viendo (ej. "834-D6Y950 | Ningún conductor") */
  titulo?: React.ReactNode;
  /** Botones a la derecha de la barra (ej. Ver detalle, Cerrar) */
  acciones?: React.ReactNode;
  /** Alto del mapa en pantallas medianas o más grandes */
  alto?: string;
}) {
  const { isLoaded, loadError } = useGoogleMaps();
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const infoRef = useRef<google.maps.InfoWindow | null>(null);
  const marcadoresRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const listaRef = useRef<HTMLDivElement>(null);

  const [eventos, setEventos] = useState<Punto[]>([]);
  const [sinUbicacion, setSinUbicacion] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Categoria | 'todos'>('todos');
  const [activo, setActivo] = useState<string | null>(null);

  // Eventos de la fila elegida
  const clave = JSON.stringify([codusuario, filtro, filtroFila]);
  useEffect(() => setTipo('todos'), [clave]);
  useEffect(() => {
    const [cu, f, s] = JSON.parse(clave) as [string, FiltroPeriodo, FiltroEventos];
    const ctrl = new AbortController();
    setCargando(true);
    setError(null);
    obtenerEventos(cu, f, s, ctrl.signal)
      .then((r) => {
        const puntos: Punto[] = [];
        (r.eventos ?? []).forEach((e, i) => {
          // Sin posición no se dibuja (se avisa con sinUbicacion)
          if (e.latitud === null || e.longitud === null) return;
          puntos.push({ ...e, id: `${i}-${e.horaUnix}`, cat: categoriaDe(e), lat: e.latitud, lng: e.longitud });
        });
        puntos.sort((a, b) => b.horaUnix - a.horaUnix);
        setEventos(puntos);
        setSinUbicacion(r.sinUbicacion ?? 0);
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setEventos([]);
        setError(e instanceof EficienciaApiError ? e.message : 'No se pudieron cargar los eventos.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCargando(false);
      });
    return () => ctrl.abort();
  }, [clave]);

  const conteo = useMemo(() => {
    const c: Partial<Record<Categoria, number>> = {};
    for (const e of eventos) c[e.cat] = (c[e.cat] ?? 0) + 1;
    return c;
  }, [eventos]);

  const visibles = useMemo(() => (tipo === 'todos' ? eventos : eventos.filter((e) => e.cat === tipo)), [eventos, tipo]);

  // El marcador elegido se agranda y queda encima de los demás
  const elegidoRef = useRef<Punto | null>(null);
  const resaltar = useCallback((e: Punto | null) => {
    const anterior = elegidoRef.current;
    if (anterior && anterior.id !== e?.id) {
      const m = marcadoresRef.current.get(anterior.id);
      m?.setIcon(iconoMarcador(anterior.cat));
      m?.setZIndex(CATEGORIA[anterior.cat].grave ? 2 : 1);
    }
    elegidoRef.current = e;
    if (e) {
      const m = marcadoresRef.current.get(e.id);
      m?.setIcon(iconoMarcador(e.cat, true));
      m?.setZIndex(10);
    }
  }, []);

  // Mapa
  useEffect(() => {
    if (!isLoaded || !divRef.current || mapRef.current) return;
    mapRef.current = new google.maps.Map(divRef.current, {
      center: LIMA,
      zoom: 11,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
      clickableIcons: false,
      gestureHandling: 'greedy',
    });
    infoRef.current = new google.maps.InfoWindow({ pixelOffset: new google.maps.Size(0, -4) });
    infoRef.current.addListener('closeclick', () => {
      setActivo(null);
      resaltar(null);
    });
  }, [isLoaded, resaltar]);

  const encuadrar = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!visibles.length) {
      map.setCenter(LIMA);
      map.setZoom(11);
      return;
    }
    const limites = new google.maps.LatLngBounds();
    visibles.forEach((e) => limites.extend({ lat: e.lat, lng: e.lng }));
    if (visibles.length === 1) {
      map.setCenter(limites.getCenter());
      map.setZoom(16);
    } else {
      map.fitBounds(limites, 40);
    }
  }, [visibles]);

  const enfocar = useCallback((e: Punto, desdeMapa = false) => {
    const map = mapRef.current;
    const marcador = marcadoresRef.current.get(e.id);
    setActivo(e.id);
    resaltar(e);
    if (map && marcador && infoRef.current) {
      infoRef.current.setContent(
        contenidoInfo(e, () => {
          infoRef.current?.close();
          setActivo(null);
          resaltar(null);
        }),
      );
      infoRef.current.open({ map, anchor: marcador });
      if (!desdeMapa) {
        map.panTo({ lat: e.lat, lng: e.lng });
        if ((map.getZoom() ?? 11) < 16) map.setZoom(16);
      }
    }
    if (desdeMapa) {
      listaRef.current?.querySelector(`[data-evento="${CSS.escape(e.id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [resaltar]);

  // Marcadores de los eventos visibles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    marcadoresRef.current.forEach((m) => m.setMap(null));
    marcadoresRef.current.clear();
    infoRef.current?.close();
    setActivo(null);
    elegidoRef.current = null;
    // Los más antiguos primero, para que los recientes queden encima; los graves (rojos) siempre arriba
    for (const e of [...visibles].reverse()) {
      const marcador = new google.maps.Marker({
        map,
        position: { lat: e.lat, lng: e.lng },
        title: `${nombreEvento(e)} · ${horaCorta(e.hora)}`,
        zIndex: CATEGORIA[e.cat].grave ? 2 : 1,
        icon: iconoMarcador(e.cat),
      });
      marcador.addListener('click', () => enfocar(e, true));
      marcadoresRef.current.set(e.id, marcador);
    }
    encuadrar();
  }, [visibles, isLoaded, enfocar, encuadrar]);

  useEffect(() => {
    const marcadores = marcadoresRef.current;
    return () => marcadores.forEach((m) => m.setMap(null));
  }, []);

  const tipos = CATEGORIAS.filter((c) => conteo[c.id]);

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--border)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2">
        <label className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-subtle)]">
          Tipos de evento
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as Categoria | 'todos')}
            disabled={!eventos.length}
            className="h-7 cursor-pointer rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12px] font-semibold normal-case tracking-normal text-[var(--ink)] outline-none focus:border-[var(--primary)] disabled:cursor-default disabled:opacity-60"
          >
            <option value="todos">Todos ({eventos.length})</option>
            {tipos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({conteo[c.id] ?? 0})
              </option>
            ))}
          </select>
        </label>
        {titulo && (
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[var(--ink)]">
            <MapPin size={14} className="flex-shrink-0 text-[var(--primary)]" />
            <span className="truncate">{titulo}</span>
          </span>
        )}
        <button
          onClick={encuadrar}
          disabled={!visibles.length}
          className="flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12px] font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)] disabled:opacity-40"
        >
          <LocateFixed size={13} /> Resetear zoom
        </button>
        {acciones && <div className="ml-auto flex items-center gap-1.5">{acciones}</div>}
      </div>

      {sinUbicacion > 0 && (
        <div className="flex items-center gap-1.5 border-b border-[var(--warning-subtle)] bg-[var(--warning-subtle)] px-3 py-1 text-[12px] text-[var(--warning)]">
          <CircleAlert size={13} /> {sinUbicacion} {sinUbicacion === 1 ? 'evento no tiene' : 'eventos no tienen'} posición y no se muestran en el mapa.
        </div>
      )}

      <div className="flex flex-col md:h-[var(--alto-mapa)] md:flex-row" style={{ ['--alto-mapa' as string]: alto }}>
        <div className="relative h-[300px] min-w-0 flex-1 bg-[var(--bg-subtle)] md:h-auto">
          <div ref={divRef} className="absolute inset-0" />
          {isLoaded && eventos.length > 0 && (
            <div className="pointer-events-none absolute bottom-6 left-2 flex flex-col gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--ink-muted)] shadow">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: AZUL.relleno }} /> Evento a baja velocidad
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: ROJO.relleno }} /> A alta velocidad, exceso o alarma
              </span>
            </div>
          )}
          {!isLoaded && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] text-[var(--ink-muted)]">
              {loadError ? 'No se pudo cargar el mapa.' : 'Cargando mapa…'}
            </div>
          )}
          {isLoaded && (cargando || error || !eventos.length) && (
            <div className="pointer-events-none absolute inset-x-0 top-3 mx-auto flex w-fit items-center gap-2 rounded-md bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] text-[var(--ink-muted)] shadow">
              {cargando ? (
                <>
                  <Loader2 size={14} className="animate-spin text-[var(--primary)]" /> Cargando eventos…
                </>
              ) : error ? (
                <span className="text-[var(--danger)]">{error}</span>
              ) : (
                'Sin eventos en este periodo'
              )}
            </div>
          )}
        </div>

        <div ref={listaRef} className="max-h-[260px] overflow-y-auto border-t border-[var(--border)] md:max-h-none md:w-[300px] md:border-l md:border-t-0">
          {visibles.map((e) => (
            <button
              key={e.id}
              data-evento={e.id}
              onClick={() => enfocar(e)}
              className={`flex w-full items-start gap-2 border-b border-[var(--border)] px-3 py-2 text-left transition-colors ${
                activo === e.id ? 'bg-[var(--primary-subtle)]' : 'hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span className="mt-0.5">
                <IconoEvento cat={e.cat} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold text-[var(--ink)]">{nombreEvento(e)}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[12px] text-[var(--ink-muted)]">
                  <span className="tv-num">{horaCorta(e.hora)}</span>
                  {e.velocidadKmh !== null && (
                    <span className="flex items-center gap-0.5 tv-num">
                      <Gauge size={11} /> {e.velocidadKmh} km/h
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-[var(--ink-subtle)]">
                  {e.placa.toUpperCase()} · {conductorDe(e)}
                </span>
              </span>
            </button>
          ))}
          {!cargando && !visibles.length && (
            <p className="px-3 py-6 text-center text-[12px] text-[var(--ink-muted)]">{eventos.length ? 'No hay eventos de este tipo.' : 'Sin eventos en este periodo.'}</p>
          )}
        </div>
      </div>
    </div>
  );
}
