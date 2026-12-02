'use client';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Antenna,
  ChevronDown,
  ChevronUp,
  Fuel,
  Gauge,
  ListPlus,
  MoveHorizontal,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type Icono = LucideIcon | typeof IconoMotor;

/** Bloque de motor (lucide no trae uno); mismo trazo que los íconos de lucide */
function IconoMotor({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 10v6" />
      <path d="M12 5v3" />
      <path d="M10 5h4" />
      <path d="M5 13H3" />
      <path d="M6 10h2l2-2h3.382a1 1 0 0 1 .894.553l1.448 2.894a1 1 0 0 0 .894.553H18v-2h2a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2v-2h-3v2a1 1 0 0 1-1 1h-3.465a1 1 0 0 1-.832-.445L8.997 16H7v-6z" />
    </svg>
  );
}
import {
  CLAVES_EN_TARJETAS,
  Nivel,
  TelAttrs,
  calidadGps,
  fmt,
  fmtHoras,
  leerTelemetria,
  listarAtributos,
  nivelCombustible,
  nivelTemp,
  nivelVoltaje,
} from './telemetriaTeltonika';
import { listarConductores, ConductorTelemetria } from '@/app/trackvelnew/telemetria/conductoresApi';

export interface TelemetriaPanelDevice {
  deviceId: string;
  attributes: TelAttrs;
  ignition?: boolean | null;
  lastGPSTimestamp: number;
  lastValidSpeed: number;
  direccion: string;
}

const NIVEL_TXT: Record<Nivel, string> = {
  ok: 'text-[#1d4ed8]',
  alerta: 'text-amber-600',
  critico: 'text-red-600',
  neutro: 'text-slate-800',
};
function haceTexto(tsSeg: number, ahora: number) {
  const s = Math.max(0, Math.round(ahora / 1000 - tsSeg));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

// Lista de conductores (iButton) por cuenta, compartida entre aperturas del panel
const cacheConductores: Record<string, Promise<ConductorTelemetria[]>> = {};

export default function TelemetriaPanel({
  device,
  username,
  rightOffset,
  camara,
  onClose,
}: {
  device: TelemetriaPanelDevice;
  username: string;
  rightOffset: number;
  /** Visor de cámara de esta misma unidad, como una tarjeta más del panel */
  camara?: React.ReactNode;
  onClose: () => void;
}) {
  const t = useMemo(() => leerTelemetria(device.attributes, device.ignition), [device.attributes, device.ignition]);
  // Cualquier clave que no tenga lugar en las tarjetas (p. ej. un ioXX nuevo) se muestra igual
  const otros = useMemo(
    () => listarAtributos(device.attributes).filter((a) => !CLAVES_EN_TARJETAS.has(a.clave)),
    [device.attributes],
  );
  const [minimizado, setMinimizado] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [sidebarAbierto, setSidebarAbierto] = useState(true);
  const [conductor, setConductor] = useState<string | null>(null);

  // Reloj para "hace X s"
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  // La lista de unidades (izquierda) se abre/cierra con los radios #muestra / #oculta
  useEffect(() => {
    const muestra = document.getElementById('muestra') as HTMLInputElement | null;
    const oculta = document.getElementById('oculta') as HTMLInputElement | null;
    const leer = () => setSidebarAbierto(!!muestra?.checked);
    leer();
    muestra?.addEventListener('change', leer);
    oculta?.addEventListener('change', leer);
    return () => {
      muestra?.removeEventListener('change', leer);
      oculta?.removeEventListener('change', leer);
    };
  }, []);

  // Nombre del conductor por su llave iButton (módulo Telemetría → Conductores)
  useEffect(() => {
    setConductor(null);
    const llave = t.conductorIbutton;
    if (!llave || !username) return;
    let vivo = true;
    cacheConductores[username] ??= listarConductores(username).catch(() => {
      delete cacheConductores[username];
      return [];
    });
    cacheConductores[username].then((lista) => {
      if (!vivo) return;
      const c = lista.find((x) => (x.codigoIbutton ?? '').toUpperCase() === llave);
      setConductor(c ? `${c.nombres} ${c.apellidos}`.trim() : null);
    });
    return () => {
      vivo = false;
    };
  }, [t.conductorIbutton, username]);

  const enMarcha = t.estadoMotor === 'marcha';
  const volt = nivelVoltaje(t.voltaje, t.sistemaVolt, enMarcha);
  const nComb = nivelCombustible(t.combustiblePct);
  const nTemp = nivelTemp(t.tempMotor);
  const left = sidebarAbierto ? 312 : 62;
  const llave = t.conductorIbutton?.replace(/(.{4})(?=.)/g, '$1 ');

  const botones = (
    <>
      <button
        onClick={() => setMinimizado((m) => !m)}
        title={minimizado ? 'Expandir' : 'Minimizar'}
        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
      >
        {minimizado ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      <button
        onClick={onClose}
        title="Cerrar"
        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600"
      >
        <X size={15} />
      </button>
    </>
  );

  return (
    <div
      className={`fixed bottom-3 z-[980] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_2px_6px_rgba(15,23,42,0.12),0_12px_28px_rgba(15,23,42,0.18)] transition-[left,right] duration-300 max-md:!left-2 ${minimizado ? '' : 'max-md:!right-2'}`}
      style={{ left, right: minimizado ? undefined : rightOffset, fontFamily: "'IBM Plex Sans', 'Segoe UI', sans-serif" }}
    >
      {minimizado ? (
        <div className="flex items-center gap-1.5 py-1 pl-2.5 pr-1.5">
          <Gauge size={14} className="text-[#113EB9]" />
          <span className="mr-1 text-[12.5px] font-bold uppercase text-slate-900">{device.deviceId}</span>
          {botones}
        </div>
      ) : (
        <div className="flex">
          <div className="flex min-w-0 flex-1 divide-x divide-slate-200 overflow-x-auto">
            {/* Motor */}
            <Tarjeta
              icon={IconoMotor}
              titulo="Motor"
              ancho="min-w-[340px] flex-[2.1]"
              dobleColumna
              valor={<Destacado valor={fmt(t.rpm)} unidad="rpm" titulo="Revoluciones del motor (CAN)" nivel={t.rpm !== undefined && t.rpm > 2300 ? 'alerta' : 'neutro'} />}
            >
              <Fila
                etiqueta="Motor"
                valor={t.estadoMotor === 'desconocido' ? undefined : t.estadoMotor === 'marcha' ? 'En marcha' : 'Detenido'}
                nivel={t.estadoMotor === 'marcha' ? 'ok' : 'neutro'}
                titulo="Según las RPM: en marcha = el motor está girando"
              />
              <Fila etiqueta="Ignición" titulo="Contacto de la llave" valor={t.contacto === undefined ? undefined : t.contacto ? 'Encendida' : 'Apagada'} nivel={t.contacto ? 'ok' : 'neutro'} />
              <Fila etiqueta="Velocidad" valor={`${Math.round(device.lastValidSpeed)} km/h`} titulo={t.velocidadCan !== undefined ? 'Velocidad del vehículo (CAN)' : 'Velocidad del GPS: el equipo no envía la del CAN'} />
              <Fila etiqueta="Horas de motor" valor={t.horasMotor !== undefined ? fmtHoras(t.horasMotor) : undefined} titulo={t.horasMotorFuente} />
              <Fila etiqueta="Con contacto" valor={t.horasIgnicion !== undefined ? fmtHoras(t.horasIgnicion) : undefined} titulo="Horas con ignición encendida, calculadas por Traccar" />
              <Fila etiqueta="Acelerador" valor={t.acelerador !== undefined ? `${fmt(t.acelerador)} %` : undefined} />
              {t.puertasAbiertas !== undefined && (
                <Fila etiqueta="Puertas" valor={t.puertasAbiertas === 0 ? 'Cerradas' : `${t.puertasAbiertas} abierta(s)`} nivel={t.puertasAbiertas === 0 ? 'neutro' : 'alerta'} />
              )}
              {t.tempMotor !== undefined && <Fila etiqueta="Temperatura" valor={`${fmt(t.tempMotor, 1)} °C`} nivel={nTemp} />}
            </Tarjeta>

            {/* Combustible */}
            <Tarjeta
              icon={Fuel}
              titulo="Combustible"
              ancho="min-w-[180px] flex-[1]"
              valor={<Destacado valor={fmt(t.combustiblePct)} unidad="%" titulo="Nivel del tanque (CAN)" nivel={nComb === 'ok' ? 'neutro' : nComb} />}
            >
              {t.combustibleL !== undefined && <Fila etiqueta="En el tanque" valor={`${fmt(t.combustibleL)} L`} />}
              <Fila etiqueta="Consumido total" valor={t.consumidoL !== undefined ? `${fmt(t.consumidoL)} L` : undefined} titulo="Acumulado desde que el vehículo es nuevo" />
              <Fila etiqueta="Rendimiento" valor={t.rendimientoKmL !== undefined ? `${fmt(t.rendimientoKmL, 2)} km/L` : undefined} titulo="Histórico: odómetro del tablero ÷ combustible consumido total" />
              {t.consumoLh !== undefined && <Fila etiqueta="Consumo actual" valor={`${fmt(t.consumoLh, 1)} L/h`} />}
            </Tarjeta>

            {/* Odómetro: solo el real del vehículo (io87); los del GPS/Traccar no se muestran */}
            <Tarjeta
              icon={MoveHorizontal}
              titulo="Odómetro"
              ancho="min-w-[200px] flex-[1.1]"
              valor={
                <Destacado
                  valor={fmt(t.odometroKm)}
                  unidad="km"
                  titulo={t.odometroFuente === 'tablero' ? 'Kilometraje real del vehículo, leído del tablero' : `Según ${t.odometroFuente ?? '—'}`}
                />
              }
            >
              <Fila etiqueta="Unidad" valor={device.deviceId.toUpperCase()} />
              <Fila
                etiqueta="Conductor"
                valor={t.conductorIbutton ? conductor ?? 'Llave sin registrar' : 'Sin llave iButton'}
                nivel={t.conductorIbutton ? (conductor ? 'ok' : 'alerta') : 'neutro'}
              />
              {llave && <Fila etiqueta="Llave" valor={llave} titulo="Llave iButton" />}
              <Fila etiqueta="Último dato" valor={haceTexto(device.lastGPSTimestamp, ahora)} />
            </Tarjeta>

            {/* Eléctrico */}
            <Tarjeta
              icon={Zap}
              titulo="Eléctrico"
              ancho="min-w-[210px] flex-[1.1]"
              valor={
                <Destacado
                  valor={fmt(t.voltaje, 1)}
                  unidad="V"
                  titulo={t.sistemaVolt ? `Batería del vehículo · sistema de ${t.sistemaVolt} V` : 'Batería del vehículo'}
                  nivel={volt.nivel === 'ok' ? 'neutro' : volt.nivel}
                />
              }
            >
              <Fila etiqueta="Estado" valor={volt.texto || undefined} nivel={volt.nivel} titulo="Estado de la batería del vehículo según su voltaje" />
              <Fila etiqueta="En movimiento" valor={t.movimiento === undefined ? undefined : t.movimiento ? 'Sí' : 'No'} />
              <Fila etiqueta="Batería GPS" valor={t.bateriaInterna !== undefined ? `${fmt(t.bateriaInterna, 2)} V` : undefined} titulo="Batería interna: respaldo del equipo si se corta la corriente del vehículo" />
              <Fila etiqueta="Corriente bat." valor={t.corrienteBateriaMa !== undefined ? `${fmt(t.corrienteBateriaMa)} mA` : undefined} titulo="Batería interna: 0 mA = no se está usando ni cargando" />
            </Tarjeta>

            {/* Señal y GPS */}
            <Tarjeta
              icon={Antenna}
              titulo="Señal y GPS"
              ancho="min-w-[340px] flex-[2.1]"
              dobleColumna
              valor={<Destacado valor={fmt(t.satelites)} unidad="satélites" titulo={t.senal !== undefined ? `Señal GSM: ${t.senal} de 5` : undefined} />}
            >
              <Fila etiqueta="Operadora" valor={t.operador} />
              <Fila etiqueta="Precisión" valor={calidadGps(t.hdop) || undefined} titulo="Precisión del GPS" nivel={t.hdop === undefined ? 'neutro' : t.hdop <= 2 ? 'ok' : t.hdop <= 5 ? 'alerta' : 'critico'} />
              <Fila etiqueta="HDOP · PDOP" valor={t.hdop !== undefined || t.pdop !== undefined ? `${t.hdop ?? '—'} · ${t.pdop ?? '—'}` : undefined} titulo="Cuanto más bajo, más precisa la posición" />
              <Fila etiqueta="GNSS" valor={t.gnss} nivel={t.gnss === 'Con señal' ? 'ok' : t.gnss === 'Sin señal' ? 'alerta' : 'neutro'} />
              <Fila etiqueta="Modo" valor={t.modoReposo} titulo="Modo del equipo" />
              <Fila etiqueta="Reporte" valor={t.tipoReporte} titulo="Tipo de reporte" />
              <Fila etiqueta="Prioridad" valor={t.prioridad} nivel={t.prioridad === 'Pánico' ? 'critico' : 'neutro'} />
            </Tarjeta>

            {/* Otros datos: solo si el equipo envía algo que aún no tiene tarjeta */}
            {otros.length > 0 && (
              <Tarjeta icon={ListPlus} titulo="Otros datos" ancho="min-w-[200px] flex-[1.1]">
                {otros.map((o) => (
                  <Fila key={o.clave} etiqueta={o.conocido ? o.nombre : o.clave} valor={o.valor} titulo={`${o.clave} = ${o.crudo}`} />
                ))}
              </Tarjeta>
            )}
          </div>
          {/* Fuera del desplazamiento horizontal: siempre visible aunque las tarjetas no quepan */}
          {camara && <div className="flex flex-shrink-0 py-2.5 pl-2">{camara}</div>}
          <div className="flex flex-shrink-0 flex-col items-center gap-1 px-1.5 py-2">{botones}</div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Tarjeta({
  icon: Icon,
  titulo,
  ancho,
  valor,
  dobleColumna,
  children,
}: {
  icon: Icono;
  titulo: string;
  /** Clases de ancho: mínimo y proporción respecto a las demás secciones */
  ancho: string;
  valor?: React.ReactNode;
  dobleColumna?: boolean;
  children: React.ReactNode;
}) {
  // Secciones sin borde propio: las separa la línea vertical del contenedor (divide-x)
  // y la línea bajo el encabezado queda continua de una sección a otra
  return (
    <section className={`flex flex-col ${ancho}`}>
      <header className="flex h-[38px] items-center justify-between gap-3 border-b border-slate-200 px-4">
        <span className="flex min-w-0 items-center gap-2 truncate whitespace-nowrap text-[13px] font-bold text-slate-900">
          <Icon size={15} className="flex-shrink-0 text-[#113EB9]" />
          {titulo}
        </span>
        {valor}
      </header>
      <div className={`px-4 pb-2 pt-1.5 ${dobleColumna ? 'grid grid-cols-2 content-start gap-x-6' : ''}`}>{children}</div>
    </section>
  );
}

function Destacado({ valor, unidad, titulo, nivel = 'neutro' }: { valor: string; unidad: string; titulo?: string; nivel?: Nivel }) {
  return (
    <span className="flex flex-shrink-0 items-baseline gap-1 whitespace-nowrap" title={titulo}>
      <span className={`text-[16px] font-bold leading-none tabular-nums ${NIVEL_TXT[nivel] === NIVEL_TXT.neutro ? 'text-slate-900' : NIVEL_TXT[nivel]}`}>{valor}</span>
      <span className="text-[11.5px] text-slate-500">{unidad}</span>
    </span>
  );
}

function Fila({ etiqueta, valor, titulo, nivel = 'neutro' }: { etiqueta: string; valor?: string; titulo?: string; nivel?: Nivel }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2 leading-[22px]" title={titulo}>
      <span className="truncate text-[12px] text-slate-500">{etiqueta}</span>
      <span className={`whitespace-nowrap text-[12px] font-medium tabular-nums ${valor === undefined ? 'text-slate-300' : NIVEL_TXT[nivel]}`}>{valor ?? '—'}</span>
    </div>
  );
}
