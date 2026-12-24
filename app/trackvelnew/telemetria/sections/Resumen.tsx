'use client';
/*
 * Resumen de la flota con telemetría. Todo sale de las APIs:
 *  - En vivo: DeviceList cada 8 s (mismo hook que "Unidades en vivo").
 *  - Del periodo: conducción eficiente, serie diaria y eventos de combustible; se refresca cada 5 min.
 *  - Sin periodo: plan de mantenimiento y configuración de unidades (tanque, meta y precio).
 *  - Precio diario del diésel en Lima (microservicio): costo cuando la cuenta no tiene precio manual.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, Loader2, RefreshCw } from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import { nf } from '../ui';
import { CONFIG_POR_DEFECTO, hhmm, obtenerConductores, obtenerConfiguracion, obtenerVehiculos } from '../eficienciaApi';
import {
  DiaSerie,
  PeriodoResumen,
  listarMantenimientos,
  obtenerConfigUnidades,
  obtenerEventosCombustible,
  obtenerSerieDiaria,
  periodoAnterior,
  useConsulta,
  useCuenta,
} from '../resumenApi';
import { estadoDe, useAhora, useUnidadesEnVivo } from '../unidades/enVivo';
import { calcularAlertas } from '../resumen/alertas';
import { Atencion, Combustible, Conduccion, EnVivo, GoTo, Opciones, Ranking, Tendencia } from '../resumen/paneles';
import { sumar } from './ConduccionEficiente';
import { diaPeru, obtenerPreciosRango, precioEn } from '../combustibleLima';
import { useConductores } from './Unidades';

const PERIODOS: { id: PeriodoResumen; label: string; texto: string; contra: string }[] = [
  { id: 'hoy', label: 'Hoy', texto: 'Hoy', contra: 'que ayer a esta hora' },
  { id: 'ayer', label: 'Ayer', texto: 'Ayer', contra: 'que anteayer' },
  { id: 'ultimos_7_dias', label: '7 días', texto: 'Últimos 7 días', contra: 'que los 7 previos' },
  { id: 'ultimos_30_dias', label: '30 días', texto: 'Últimos 30 días', contra: 'que los 30 previos' },
];
const OPCIONES_PERIODO = PERIODOS.map((p) => [p.id, p.label] as const);

/** Primer y último día de cada periodo, como los resuelve el backend (hora de Perú) */
const RANGO_PERIODO: Record<PeriodoResumen, () => [string, string]> = {
  hoy: () => [diaPeru(), diaPeru()],
  ayer: () => [diaPeru(1), diaPeru(1)],
  ultimos_7_dias: () => [diaPeru(6), diaPeru()],
  ultimos_30_dias: () => [diaPeru(29), diaPeru()],
};

const REFRESCO_MS = 5 * 60000;
const AVISO_RALENTI = 'Detenido con el motor girando. Puede haber diferencias mientras la ignición no esté conectada en los equipos.';

/** Variación en %, con un decimal; undefined si no hay con qué comparar */
const variacion = (a?: number | null, b?: number | null) => (a === null || a === undefined || !b ? undefined : Math.round(((a - b) / b) * 1000) / 10);

export default function Resumen({ goTo }: { goTo: GoTo }) {
  const { baseUrl } = useApi();
  const cuenta = useCuenta();
  const usuario = cuenta?.codusuario ?? null;
  const [periodo, setPeriodo] = useState<PeriodoResumen>('hoy');
  const [recarga, setRecarga] = useState(0);
  const recargar = useCallback(() => setRecarga((n) => n + 1), []);

  // Refresco automático, solo con la pestaña a la vista
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && recargar(), REFRESCO_MS);
    return () => clearInterval(id);
  }, [recargar]);

  const { unidades, cargado, error: errorVivo, desfase } = useUnidadesEnVivo(baseUrl, usuario);
  const ahora = useAhora(desfase);
  const conductorDe = useConductores(usuario);

  const clave = (nombre: string) => (usuario ? `${nombre}|${usuario}` : null);
  const f = { periodo };
  const periodoTendencia = periodo === 'ultimos_30_dias' ? 'ultimos_30_dias' : 'ultimos_7_dias';

  const vehiculos = useConsulta(clave(`v|${periodo}`), (s) => obtenerVehiculos(usuario!, f, s).then((r) => r.vehiculos ?? []), recarga);
  const anteriores = useConsulta(clave(`va|${periodo}`), (s) => obtenerVehiculos(usuario!, periodoAnterior(periodo), s).then((r) => r.vehiculos ?? []), recarga);
  const conductores = useConsulta(clave(`c|${periodo}`), (s) => obtenerConductores(usuario!, f, s).then((r) => r.conductores ?? []), recarga);
  const combustible = useConsulta(clave(`g|${periodo}`), (s) => obtenerEventosCombustible(cuenta!, f, s), recarga);
  const serie = useConsulta(clave(`s|${periodoTendencia}`), (s) => obtenerSerieDiaria(cuenta!, { periodo: periodoTendencia }, s).then((r) => r.dias ?? []), recarga);
  const mantenimientos = useConsulta(clave('m'), (s) => listarMantenimientos(cuenta!, s), recarga);
  const configUnidades = useConsulta(clave('u'), (s) => obtenerConfigUnidades(cuenta!, s), recarga);
  const configPuntaje = useConsulta(clave('p'), () => obtenerConfiguracion(usuario!));
  // Precios de Lima de los últimos 30 días (alcanza para cualquier periodo del Resumen)
  const preciosLima = useConsulta(clave('pl'), (s) => obtenerPreciosRango(diaPeru(31), diaPeru(), s), recarga);
  const cfg = configPuntaje.data ?? CONFIG_POR_DEFECTO;

  const total = useMemo(() => (vehiculos.data ? sumar(vehiculos.data, cfg) : null), [vehiculos.data, cfg]);
  // Con muy pocos km antes, la variación no dice nada
  const previo = useMemo(() => {
    const t = anteriores.data ? sumar(anteriores.data, cfg) : null;
    return t && t.km >= Math.max(1, cfg.kmMinimo) ? t : null;
  }, [anteriores.data, cfg]);

  const info = PERIODOS.find((p) => p.id === periodo)!;
  const estados = unidades.map((u) => estadoDe(u, ahora));
  const enLinea = estados.filter((e) => e !== 'Sin señal').length;
  const enMarcha = estados.filter((e) => e === 'En marcha').length;
  const precio = configUnidades.data?.precioGalon ?? null;

  /** Precio de un día: el manual de la cuenta si lo hay; si no, el del diésel en Lima ese día */
  const precioDe = useMemo(() => {
    if (precio) return () => precio;
    const dias = preciosLima.data;
    return dias?.length ? (fecha: string) => precioEn(dias, fecha) : null;
  }, [precio, preciosLima.data]);

  // Costo del periodo: con precio manual, galones × precio; con el de Lima, día por día
  const costo = useMemo(() => {
    if (!total || total.consumoTotalGal === null || !precioDe) return null;
    if (precio) return total.consumoTotalGal * precio;
    const [desde, hasta] = RANGO_PERIODO[periodo]();
    const dias = (serie.data ?? []).filter((d) => d.fecha >= desde && d.fecha <= hasta && d.consumoTotalGal !== null);
    if (!dias.length) return null;
    return dias.reduce((s, d) => s + d.consumoTotalGal! * (precioDe(d.fecha) ?? NaN), 0);
  }, [total, precio, precioDe, periodo, serie.data]);
  const gasto = costo !== null && costo > 0 ? costo : null;
  const cargandoPeriodo = [vehiculos, anteriores, conductores, combustible, serie].some((c) => c.cargando);

  /** Un valor por día, para el mini gráfico de cada indicador */
  const porDia = (valor: (d: DiaSerie) => number | null) => serie.data?.map(valor);

  const kpi = { cargando: !total && vehiculos.cargando, contra: info.contra };
  const cifra = (n: number | null | undefined, dec = 0) => (n === null || n === undefined ? null : nf(n, dec));

  return (
    <div className="tv tv-1linea flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="tv-page-title">Resumen</h2>
        <Opciones etiqueta="Periodo" valor={periodo} opciones={OPCIONES_PERIODO} onChange={setPeriodo} />
        <button type="button" onClick={recargar} disabled={cargandoPeriodo} title="También se actualiza solo cada 5 minutos" className="tv-btn tv-btn--ghost !h-[26px] !px-2 disabled:opacity-60">
          <RefreshCw className={`tv-icon ${cargandoPeriodo ? 'animate-spin' : ''}`} /> Actualizar
        </button>
      </div>

      {vehiculos.error && (
        <p role="alert" className="tv-card flex items-center gap-2 px-3 py-2 text-[13px] font-medium text-[var(--danger)]">
          <CircleAlert className="tv-icon" /> {vehiculos.error}
        </p>
      )}

      <div className="tv-card tv-kpis">
        <Kpi
          label="Unidades"
          valor={cargado ? nf(unidades.length) : null}
          cargando={!cargado && !errorVivo}
          pie={cargado ? `${enLinea} en línea, ${enMarcha} en marcha` : errorVivo ? 'Sin conexión' : undefined}
        />
        <Kpi {...kpi} label="Recorrido" dias={porDia((d) => d.km)} valor={cifra(total?.km)} unidad="km" cambio={variacion(total?.km, previo?.km)} />
        <Kpi
          {...kpi}
          label="Combustible"
          dias={porDia((d) => d.consumoTotalGal)}
          valor={cifra(total?.consumoTotalGal, 1)}
          unidad="gal"
          cambio={variacion(total?.consumoTotalGal, previo?.consumoTotalGal)}
        />
        <Kpi
          label="Gasto en combustible"
          dias={precioDe ? porDia((d) => (d.consumoTotalGal === null ? null : d.consumoTotalGal * (precioDe(d.fecha) ?? 0))) : undefined}
          valor={gasto === null ? null : nf(gasto)}
          unidad="soles"
          cargando={!total && vehiculos.cargando}
          pie={
            gasto !== null
              ? `${precio ? 'Precio manual' : 'Diésel en Lima'}: S/ ${nf(gasto / total!.consumoTotalGal!, 2)}/gal`
              : precioDe || preciosLima.cargando || configUnidades.cargando
                ? 'Sin consumo en este periodo'
                : 'Falta el precio del galón'
          }
          titulo={`Costo estimado: galones consumidos × ${precio ? 'el precio de Configuración' : 'el precio de cada día en Lima (Osinergmin)'}. No es lo pagado en el grifo.`}
        />
        <Kpi {...kpi} label="Rendimiento" dias={porDia((d) => d.consumoMedioKmGal)} valor={cifra(total?.consumoMedioKmGal, 2)} unidad="km/gal" cambio={variacion(total?.consumoMedioKmGal, previo?.consumoMedioKmGal)} mejor="sube" />
        <Kpi
          {...kpi}
          label="Ralentí"
          dias={porDia((d) => d.ralentiSeg)}
          valor={total ? hhmm(total.ralentiSeg) : null}
          unidad="h"
          cambio={variacion(total?.ralentiSeg, previo?.ralentiSeg)}
          mejor="baja"
          titulo={`${AVISO_RALENTI}${total ? ` En paradas de más de 5 minutos: ${hhmm(total.ralentiExcesivoSeg)} h.` : ''}`}
        />
        <Kpi
          {...kpi}
          label="Puntaje de manejo"
          dias={porDia((d) => d.puntos)}
          valor={cifra(total?.puntos, 1)}
          unidad="de 10"
          cambio={total && previo && total.puntos !== null && previo.puntos !== null ? Math.round((total.puntos - previo.puntos) * 10) / 10 : undefined}
          unidadCambio=" pts"
          mejor="sube"
          pie={total && total.puntos === null ? `Menos de ${nf(cfg.kmMinimo)} km recorridos` : undefined}
        />
      </div>

      {/* Una sola rejilla: en pantallas grandes, cuatro paneles arriba y las dos tablas abajo; en laptop, tres filas */}
      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-12">
        <Tendencia serie={serie} config={configUnidades.data} className="xl:col-span-6 2xl:col-span-5" />
        <Atencion
          className="xl:col-span-3"
          goTo={goTo}
          alertas={calcularAlertas({
            unidades,
            ahora,
            rpmMax: cfg.rpmMax,
            vehiculos: vehiculos.data,
            combustible: combustible.data,
            mantenimientos: mantenimientos.data,
            config: configUnidades.data,
          })}
          cargando={(!cargado && !errorVivo) || [vehiculos, combustible, mantenimientos].some((c) => c.cargando && !c.data)}
          sinRevisar={[errorVivo && 'unidades en vivo', vehiculos.error && 'manejo', combustible.error && 'combustible', mantenimientos.error && 'mantenimiento'].filter(
            (x): x is string => !!x,
          )}
        />
        <Conduccion total={total} cargando={vehiculos.cargando} goTo={goTo} className="xl:col-span-3 2xl:col-span-2" />
        <Ranking vehiculos={vehiculos} conductores={conductores} kmMinimo={cfg.kmMinimo} goTo={goTo} className="xl:order-2 xl:col-span-4 2xl:order-none 2xl:col-span-2" />
        <EnVivo className="xl:order-1 xl:col-span-8 2xl:order-none 2xl:col-span-7" unidades={unidades} cargado={cargado} error={errorVivo} ahora={ahora} conductorDe={conductorDe} goTo={goTo} />
        <Combustible consulta={combustible} precioDe={precioDe} goTo={goTo} className="xl:order-3 xl:col-span-12 2xl:order-none 2xl:col-span-5" />
      </div>
    </div>
  );
}

/** Cifra principal con su cambio respecto al periodo anterior */
function Kpi({
  label,
  valor,
  unidad,
  cambio,
  unidadCambio = '%',
  mejor,
  contra,
  pie,
  titulo,
  dias,
  cargando = false,
}: {
  label: string;
  /** null = sin dato */
  valor: string | null;
  unidad?: string;
  cambio?: number;
  unidadCambio?: string;
  /** Hacia dónde mejora. Sin esto el cambio no es bueno ni malo (km, galones) y va en gris */
  mejor?: 'sube' | 'baja';
  contra?: string;
  /** Texto en lugar de la comparación */
  pie?: string;
  titulo?: string;
  /** Un valor por día: mini gráfico a la derecha */
  dias?: (number | null)[];
  cargando?: boolean;
}) {
  const color = !mejor || !cambio ? 'text-[var(--ink)]' : cambio > 0 === (mejor === 'sube') ? 'text-[var(--success)]' : 'text-[var(--danger)]';
  return (
    <section className="relative min-w-0 px-3 py-2" title={titulo}>
      <p className="truncate text-[12px] leading-4 text-[var(--ink-muted)]">{label}</p>
      {dias && dias.length > 1 && <MiniBarras valores={dias} />}
      <p className="flex h-7 items-baseline gap-1.5">
        {cargando ? (
          <Loader2 className="tv-icon animate-spin self-center text-[var(--ink-subtle)]" />
        ) : (
          <>
            <span className="tv-num text-[20px] font-semibold leading-7 text-[var(--ink)]">{valor ?? '—'}</span>
            {valor !== null && unidad && <span className="text-[12px] text-[var(--ink-subtle)]">{unidad}</span>}
          </>
        )}
      </p>
      <p className="min-h-[16px] truncate text-[12px] leading-4 text-[var(--ink-subtle)]">
        {pie ??
          (cambio === undefined ? (
            !cargando && 'Sin periodo para comparar'
          ) : cambio === 0 ? (
            `Igual ${contra}`
          ) : (
            <>
              <span className={`tv-num font-medium ${color}`}>
                {nf(Math.abs(cambio), Number.isInteger(cambio) ? 0 : 1)}
                {unidadCambio} {cambio > 0 ? 'más' : 'menos'}
              </span>{' '}
              {contra}
            </>
          ))}
      </p>
    </section>
  );
}

/** Tendencia de los últimos días en miniatura; hoy va más claro porque aún no termina */
function MiniBarras({ valores }: { valores: (number | null)[] }) {
  const max = Math.max(...valores.map((v) => v ?? 0));
  if (max <= 0) return null;
  const paso = 60 / valores.length;
  return (
    <svg viewBox="0 0 60 26" width={60} height={26} aria-hidden="true" className="tv-mini absolute right-3 top-3 fill-[var(--ink-subtle)]">
      {valores.map((v, i) => {
        const alto = v ? Math.max(1, (v / max) * 26) : 0;
        return <rect key={i} x={i * paso} y={26 - alto} width={paso * 0.7} height={alto} rx={0.5} opacity={i === valores.length - 1 ? 0.3 : 0.6} />;
      })}
    </svg>
  );
}
