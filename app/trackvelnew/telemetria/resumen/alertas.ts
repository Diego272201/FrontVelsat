/** Avisos de "Requiere atención": reúne lo que está mal en las unidades, el manejo, el combustible y el mantenimiento */
import { Battery, Fuel, Gauge, Hourglass, Thermometer, TriangleAlert, Trophy, WifiOff, Wrench } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { nivelCombustible, nivelTemp, nivelVoltaje } from '@/app/request/telemetriaTeltonika';
import { nf } from '../ui';
import { VehiculoEficiencia, duracionCorta } from '../eficienciaApi';
import { ConfigUnidades, Mantenimiento, RespuestaCombustible, textoRestante } from '../resumenApi';
import { UnidadEnVivo, estadoDe, haceTexto } from '../unidades/enVivo';
import { PUNTAJE_ATENCION } from '../sections/ConduccionEficiente';
import type { Seccion } from '../TelemetriaView';

export interface Alerta {
  id: string;
  critica: boolean;
  icono: LucideIcon;
  placa: string;
  titulo: string;
  detalle: string;
  /** Sección que se abre al pulsarla */
  ir: Seccion;
}

/** Nota del backend (1 a 10) desde la que el ralentí excesivo sale en rojo en Conducción eficiente */
const NOTA_MALA = 4;

/** "19/12/2026 13:13:25" → "19/12 13:13" */
export const horaCorta = (h: string) => h.replace(/^(\d{2}\/\d{2})\/\d{4} (\d{2}:\d{2}).*$/, '$1 $2');

export function calcularAlertas({
  unidades,
  ahora,
  rpmMax,
  vehiculos,
  combustible,
  mantenimientos,
  config,
}: {
  unidades: UnidadEnVivo[];
  ahora: number;
  /** Máximo de RPM de la cuenta (Configuración) */
  rpmMax: number;
  vehiculos: VehiculoEficiencia[] | null;
  combustible: RespuestaCombustible | null;
  mantenimientos: Mantenimiento[] | null;
  config: ConfigUnidades | null;
}): Alerta[] {
  const out: Alerta[] = [];

  for (const u of unidades) {
    const base = { placa: u.placa, ir: 'unidades' as const };
    const estado = estadoDe(u, ahora);
    const sinSenal = estado === 'Sin señal';
    if (sinSenal) {
      out.push({ ...base, id: `senal|${u.id}`, critica: false, icono: WifiOff, titulo: 'Sin señal', detalle: `Último reporte ${haceTexto(u.t, ahora)}` });
    }
    const pct = u.tel.combustiblePct;
    const nivel = nivelCombustible(pct);
    if (nivel === 'critico' || nivel === 'alerta') {
      out.push({ ...base, id: `comb|${u.id}`, critica: nivel === 'critico', icono: Fuel, titulo: 'Combustible bajo', detalle: `Queda ${Math.round(pct!)} % del tanque` });
    }
    // Voltaje y temperatura cambian rápido: sin señal ya no valen
    if (sinSenal) continue;
    const volt = nivelVoltaje(u.tel.voltaje, u.tel.sistemaVolt, estado !== 'Apagado');
    if (volt.nivel === 'critico' || volt.nivel === 'alerta') {
      out.push({ ...base, id: `volt|${u.id}`, critica: volt.nivel === 'critico', icono: Battery, titulo: volt.texto, detalle: `${nf(u.tel.voltaje!, 1)} V` });
    }
    const temp = nivelTemp(u.tel.tempMotor);
    if (temp === 'critico' || temp === 'alerta') {
      out.push({ ...base, id: `temp|${u.id}`, critica: temp === 'critico', icono: Thermometer, titulo: 'Motor caliente', detalle: `${Math.round(u.tel.tempMotor!)} °C` });
    }
    if ((u.tel.rpm ?? 0) > rpmMax) {
      out.push({ ...base, id: `rpm|${u.id}`, critica: false, icono: Gauge, titulo: 'RPM sobre el máximo', detalle: `${nf(u.tel.rpm!)} de ${nf(rpmMax)} rpm` });
    }
  }

  for (const e of combustible?.eventos ?? []) {
    if (e.tipo !== 'caida') continue;
    out.push({
      id: `caida|${e.placa}|${e.horaUnix}`,
      critica: true,
      icono: TriangleAlert,
      placa: e.placa.toUpperCase(),
      titulo: 'Caída de combustible',
      detalle: `${e.nivelAntesPct} % → ${e.nivelDespuesPct} %${e.galones !== null ? ` (${nf(e.galones, 1)} gal)` : ''} · ${horaCorta(e.hora)}`,
      ir: 'graficos',
    });
  }

  const metas = new Map((config?.unidades ?? []).map((u) => [u.placa.toLowerCase(), u.metaKmGal]));
  for (const v of vehiculos ?? []) {
    const base = { placa: v.placa.toUpperCase(), critica: false, ir: 'eficiencia' as const };
    if (v.puntos !== null && v.puntos < PUNTAJE_ATENCION) {
      out.push({ ...base, id: `pts|${v.placa}`, icono: Trophy, titulo: 'Manejo por mejorar', detalle: `Puntaje ${nf(v.puntos, 1)} de 10` });
    }
    const nota = v.notas?.ralentiExcesivo;
    if (nota !== null && nota !== undefined && nota <= NOTA_MALA) {
      out.push({
        ...base,
        id: `ral|${v.placa}`,
        icono: Hourglass,
        titulo: 'Ralentí excesivo',
        detalle: `${duracionCorta(v.ralentiExcesivoSeg)}${v.ralentiExcesivoSeg >= 3600 ? ' h' : ''} en paradas de más de 5 min`,
      });
    }
    // puntos null = menos de los km mínimos: con tan poco recorrido el rendimiento tampoco dice nada
    const meta = metas.get(v.placa.toLowerCase());
    if (meta && v.consumoMedioKmGal !== null && v.puntos !== null && v.consumoMedioKmGal < meta) {
      out.push({ ...base, id: `meta|${v.placa}`, icono: Gauge, titulo: 'Rendimiento bajo la meta', detalle: `${nf(v.consumoMedioKmGal, 2)} de ${nf(meta, 2)} km/gal` });
    }
  }

  for (const m of mantenimientos ?? []) {
    if (m.estado !== 'vencido' && m.estado !== 'proximo') continue;
    out.push({
      id: `mant|${m.id}`,
      critica: m.estado === 'vencido',
      icono: Wrench,
      placa: m.placa.toUpperCase(),
      titulo: m.estado === 'vencido' ? 'Mantenimiento vencido' : 'Mantenimiento próximo',
      detalle: `${m.servicio} · ${textoRestante(m)}`,
      ir: 'mantenimiento',
    });
  }

  return out.sort((a, b) => Number(b.critica) - Number(a.critica));
}
