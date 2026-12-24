'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Battery, ChevronDown, ChevronUp, Fuel, Gauge, Satellite, Thermometer, User, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  CLAVES_EN_TARJETAS,
  Nivel,
  TEMP_CRITICA,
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
import { VEL_MOVIMIENTO } from '@/app/trackvelnew/telemetria/unidades/enVivo';
import '@/app/trackvelnew/telemetria/estilos.css';
import './telemetriaPanel.css';

export interface TelemetriaPanelDevice {
  deviceId: string;
  attributes: TelAttrs;
  ignition?: boolean | null;
  lastValidSpeed: number;
}

/** Bloque de motor (lucide no trae uno); mismo trazo que los íconos de lucide */
function IconoMotor({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="lucide" aria-hidden="true">
      <path d="M3 10v6" />
      <path d="M12 5v3" />
      <path d="M10 5h4" />
      <path d="M5 13H3" />
      <path d="M6 10h2l2-2h3.382a1 1 0 0 1 .894.553l1.448 2.894a1 1 0 0 0 .894.553H18v-2h2a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2v-2h-3v2a1 1 0 0 1-1 1h-3.465a1 1 0 0 1-.832-.445L8.997 16H7v-6z" />
    </svg>
  );
}

/** Extremos de la escala de temperatura (°C) */
const TEMP_MIN = 40;
const TEMP_MAX = 130;
const posTemp = (t: number) => `${Math.max(0, Math.min(100, ((t - TEMP_MIN) / (TEMP_MAX - TEMP_MIN)) * 100))}%`;

const clase = (n: Nivel) => (n === 'neutro' ? '' : `is-${n}`);
/** Un valor normal va en el color del texto: solo se pinta si hay un problema */
const siProblema = (n: Nivel): Nivel => (n === 'ok' ? 'neutro' : n);

// El detalle empieza contraído; se recuerda la última elección en este navegador
const CLAVE_DETALLE = 'trackvel:telemetria-detalle';
const leerDetalle = () => {
  try {
    return localStorage.getItem(CLAVE_DETALLE) === '1';
  } catch {
    return false;
  }
};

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
  /** Visor de cámara de esta misma unidad */
  camara?: React.ReactNode;
  onClose: () => void;
}) {
  const t = useMemo(() => leerTelemetria(device.attributes, device.ignition), [device.attributes, device.ignition]);
  // Cualquier clave sin lugar propio en el panel (p. ej. un ioXX nuevo) se muestra igual, con su valor
  const otros = useMemo(
    () => listarAtributos(device.attributes).filter((a) => !CLAVES_EN_TARJETAS.has(a.clave)),
    [device.attributes],
  );
  const [detalle, setDetalle] = useState(leerDetalle);
  const [sidebarAbierto, setSidebarAbierto] = useState(true);
  const [conductor, setConductor] = useState<string | null>(null);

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

  const alternarDetalle = () => {
    const abrir = !detalle;
    setDetalle(abrir);
    try {
      localStorage.setItem(CLAVE_DETALLE, abrir ? '1' : '0');
    } catch {
      /* sin almacenamiento: solo dura mientras el panel esté abierto */
    }
  };

  const velocidad = Math.round(device.lastValidSpeed);
  const volt = nivelVoltaje(t.voltaje, t.sistemaVolt, t.estadoMotor === 'marcha');
  const nComb = nivelCombustible(t.combustiblePct);
  const nTemp = nivelTemp(t.tempMotor);
  const nRpm: Nivel = t.rpm !== undefined && t.rpm > 2300 ? 'alerta' : 'neutro';
  const nGps: Nivel = t.hdop === undefined ? 'neutro' : t.hdop <= 2 ? 'ok' : t.hdop <= 5 ? 'alerta' : 'critico';
  const barrasGps = t.hdop === undefined ? 0 : t.hdop <= 1 ? 4 : t.hdop <= 2 ? 3 : t.hdop <= 5 ? 2 : 1;
  const llave = t.conductorIbutton?.replace(/(.{4})(?=.)/g, '$1 ');

  // Solo lo crítico llega a la franja roja; la primera es la que manda y las demás se nombran al lado
  const alertas: { titulo: string; detalle: string }[] = [];
  if (t.prioridad === 'Pánico') alertas.push({ titulo: 'Alerta de pánico', detalle: 'La unidad envió un reporte con prioridad de pánico' });
  if (nTemp === 'critico') alertas.push({ titulo: `Motor muy caliente · ${fmt(t.tempMotor, 1)} °C`, detalle: `Superó los ${TEMP_CRITICA} °C` });
  if (volt.nivel === 'critico') alertas.push({ titulo: `Batería baja · ${fmt(t.voltaje, 1)} V`, detalle: 'El voltaje del vehículo está por debajo del mínimo' });
  if (nComb === 'critico') alertas.push({ titulo: `Combustible bajo · ${fmt(t.combustiblePct)} %`, detalle: 'Queda menos del 15 % del tanque' });

  return (
    <div className="tv-app tv tp max-md:!left-2 max-md:!right-2" style={{ left: sidebarAbierto ? 316 : 16, right: rightOffset }}>
      {alertas.length > 0 && (
        <div className="tp-alerta" role="status">
          <AlertTriangle size={14} />
          <div>
            <strong>{alertas[0].titulo}</strong>
            <span>{alertas.length > 1 ? `También: ${alertas.slice(1).map((a) => a.titulo).join(', ')}` : alertas[0].detalle}</span>
          </div>
          <a href="/trackvelnew/telemetria?seccion=eventos" target="_blank" rel="noreferrer">
            Ver evento ›
          </a>
        </div>
      )}

      <div className="tp-main">
        <div className="tp-id">
          <b className="tp-placa">{device.deviceId}</b>
          <div className="tp-meta" title={llave ? `Llave iButton: ${llave}` : undefined}>
            <User size={12} />
            <span>{t.conductorIbutton ? conductor ?? 'Llave iButton sin registrar' : 'Sin conductor identificado (iButton)'}</span>
          </div>
        </div>

        <div className="tp-mets">
          <Metrica
            icon={Gauge}
            etiqueta="Velocidad"
            valor={fmt(velocidad)}
            unidad="km/h"
            titulo={t.velocidadCan !== undefined ? 'Velocidad del vehículo (CAN)' : 'Velocidad del GPS: el equipo no envía la del CAN'}
          >
            {velocidad >= VEL_MOVIMIENTO ? 'En movimiento' : 'Sin movimiento'}
          </Metrica>
          <Metrica icon={IconoMotor} etiqueta="Motor" valor={fmt(t.rpm)} unidad="rpm" nivel={nRpm} titulo="Revoluciones del motor (CAN)">
            {t.contacto === undefined ? 'Ignición sin dato' : t.contacto ? 'Ignición encendida' : 'Ignición apagada'}
          </Metrica>
          <Metrica icon={Fuel} etiqueta="Combustible" valor={fmt(t.combustiblePct)} unidad="%" nivel={siProblema(nComb)} titulo="Nivel del tanque (CAN)">
            {t.combustiblePct === undefined ? (
              'Sin dato'
            ) : (
              <span className="tp-barra">
                <span style={{ width: `${Math.max(0, Math.min(100, t.combustiblePct))}%` }} />
              </span>
            )}
          </Metrica>
          <Metrica icon={Thermometer} etiqueta="Temperatura" valor={fmt(t.tempMotor, 1)} unidad="°C" nivel={siProblema(nTemp)} titulo={`Temperatura del motor · alerta desde ${TEMP_CRITICA} °C`}>
            {t.tempMotor === undefined ? (
              'Sin dato'
            ) : (
              <span className="tp-escala">
                <i style={{ left: posTemp(TEMP_CRITICA) }} />
                <b className={clase(nTemp)} style={{ left: posTemp(t.tempMotor) }} />
              </span>
            )}
          </Metrica>
          <Metrica
            icon={Battery}
            etiqueta="Batería"
            valor={fmt(t.voltaje, 1)}
            unidad="V"
            nivel={siProblema(volt.nivel)}
            titulo={t.sistemaVolt ? `Batería del vehículo · sistema de ${t.sistemaVolt} V` : 'Batería del vehículo'}
          >
            <span className={clase(siProblema(volt.nivel))}>{volt.nivel === 'critico' ? 'Bajo el mínimo' : volt.texto || 'Sin dato'}</span>
          </Metrica>
          <Metrica icon={Satellite} etiqueta="GPS" valor={fmt(t.satelites)} unidad="satélites" titulo="Satélites en uso y precisión de la posición">
            <span className={`tp-senal ${clase(nGps)}`} aria-hidden="true">
              {[3, 5, 7, 9].map((alto, i) => (
                <i key={alto} className={i < barrasGps ? '' : 'is-off'} style={{ height: alto }} />
              ))}
            </span>
            {calidadGps(t.hdop) || 'Sin dato'}
          </Metrica>
        </div>

        {otros.length > 0 && (
          <div className="tp-tec">
            <h4>Diagnóstico técnico</h4>
            <div className="tp-ios">
              {otros.map((o) => (
                <span key={o.clave} className="tp-io" title={`${o.nombre} · ${o.clave} = ${o.crudo}`}>
                  {o.clave}
                  <b>{o.valor}</b>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="tp-btns">
          <button type="button" className="tp-btn" onClick={onClose} title="Cerrar" aria-label="Cerrar">
            <X size={14} />
          </button>
          <button
            type="button"
            className="tp-btn"
            onClick={alternarDetalle}
            aria-expanded={detalle}
            title={detalle ? 'Ocultar detalle' : 'Ver detalle y vista de calle'}
            aria-label={detalle ? 'Ocultar detalle' : 'Ver detalle y vista de calle'}
          >
            {detalle ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {detalle && (
        <div className="tp-det">
          <Grupo titulo="Motor">
            <Fila
              etiqueta="Estado"
              valor={t.estadoMotor === 'desconocido' ? undefined : t.estadoMotor === 'marcha' ? 'En marcha' : 'Detenido'}
              nivel={t.estadoMotor === 'marcha' ? 'ok' : 'neutro'}
              titulo="Según las RPM: en marcha = el motor está girando"
            />
            <Fila num etiqueta="Horas de motor" valor={t.horasMotor !== undefined ? fmtHoras(t.horasMotor) : undefined} titulo={t.horasMotorFuente} />
            <Fila num etiqueta="Con contacto" valor={t.horasIgnicion !== undefined ? fmtHoras(t.horasIgnicion) : undefined} titulo="Horas con ignición encendida, calculadas por Traccar" />
            <Fila num etiqueta="Acelerador" valor={t.acelerador !== undefined ? `${fmt(t.acelerador)} %` : undefined} />
            <Fila
              etiqueta="Puertas"
              valor={t.puertasAbiertas === undefined ? undefined : t.puertasAbiertas === 0 ? 'Cerradas' : `${t.puertasAbiertas} abierta(s)`}
              nivel={t.puertasAbiertas ? 'alerta' : 'neutro'}
            />
          </Grupo>

          <Grupo titulo="Combustible y recorrido">
            {/* Odómetro: el real del vehículo (io87) si el equipo lo envía */}
            <Fila
              num
              etiqueta="Odómetro"
              valor={t.odometroKm !== undefined ? `${fmt(t.odometroKm)} km` : undefined}
              titulo={t.odometroFuente === 'tablero' ? 'Kilometraje real del vehículo, leído del tablero' : `Según ${t.odometroFuente ?? '—'}`}
            />
            {t.combustibleL !== undefined && <Fila num etiqueta="En el tanque" valor={`${fmt(t.combustibleL)} L`} />}
            <Fila num etiqueta="Consumido total" valor={t.consumidoL !== undefined ? `${fmt(t.consumidoL)} L` : undefined} titulo="Acumulado desde que el vehículo es nuevo" />
            <Fila num etiqueta="Rendimiento" valor={t.rendimientoKmL !== undefined ? `${fmt(t.rendimientoKmL, 2)} km/L` : undefined} titulo="Histórico: odómetro del tablero ÷ combustible consumido total" />
            {t.consumoLh !== undefined && <Fila num etiqueta="Consumo actual" valor={`${fmt(t.consumoLh, 1)} L/h`} />}
            <Fila etiqueta="En movimiento" valor={t.movimiento === undefined ? undefined : t.movimiento ? 'Sí' : 'No'} titulo="Según el sensor de movimiento del equipo" />
          </Grupo>

          <Grupo titulo="Eléctrico">
            <Fila
              num
              etiqueta="Batería vehículo"
              valor={t.voltaje !== undefined ? `${fmt(t.voltaje, 1)} V${volt.nivel === 'critico' ? ' · Baja' : ''}` : undefined}
              nivel={siProblema(volt.nivel)}
              titulo={volt.texto || undefined}
            />
            <Fila num etiqueta="Batería GPS" valor={t.bateriaInterna !== undefined ? `${fmt(t.bateriaInterna, 2)} V` : undefined} titulo="Batería interna: respaldo del equipo si se corta la corriente del vehículo" />
            <Fila num etiqueta="Corriente batería" valor={t.corrienteBateriaMa !== undefined ? `${fmt(t.corrienteBateriaMa)} mA` : undefined} titulo="Batería interna: 0 mA = no se está usando ni cargando" />
          </Grupo>

          <Grupo titulo="Conectividad">
            <Fila etiqueta="GNSS" valor={t.gnss} nivel={t.gnss === 'Con señal' ? 'ok' : t.gnss === 'Sin señal' ? 'critico' : 'neutro'} />
            <Fila etiqueta="Operadora" valor={t.operador} />
            <Fila num etiqueta="Señal celular" valor={t.senal !== undefined ? `${t.senal} de 5` : undefined} />
            <Fila
              etiqueta="Modo · Reporte"
              valor={t.modoReposo || t.tipoReporte ? `${t.modoReposo ?? '—'} · ${t.tipoReporte ?? '—'}` : undefined}
              titulo="Modo del equipo · Tipo de reporte"
            />
          </Grupo>

          {/* Al ampliarse flota sobre el panel; el hueco se conserva */}
          {camara && <div className="tp-cam">{camara}</div>}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Metrica({
  icon: Icon,
  etiqueta,
  valor,
  unidad,
  titulo,
  nivel = 'neutro',
  children,
}: {
  icon: LucideIcon | typeof IconoMotor;
  etiqueta: string;
  valor: string;
  unidad: string;
  titulo?: string;
  nivel?: Nivel;
  /** Línea bajo el valor: texto, barra o escala */
  children: React.ReactNode;
}) {
  return (
    <div className="tp-met" title={titulo}>
      <div className="tp-met__et">
        <Icon size={12} />
        {etiqueta}
      </div>
      <div className="tp-met__val">
        <span className={clase(nivel)}>{valor}</span>
        <small>{unidad}</small>
      </div>
      <div className="tp-met__est">{children}</div>
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="tp-grupo">
      <h4>{titulo}</h4>
      {children}
    </div>
  );
}

function Fila({ etiqueta, valor, titulo, nivel = 'neutro', num }: { etiqueta: string; valor?: string; titulo?: string; nivel?: Nivel; num?: boolean }) {
  return (
    <div className="tp-fila" title={titulo}>
      <span>{etiqueta}</span>
      <b className={`${num ? 'is-num' : ''} ${valor === undefined ? 'is-vacio' : clase(nivel)}`}>{valor ?? '—'}</b>
    </div>
  );
}
