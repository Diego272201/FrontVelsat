'use client';
/*
 * Plan de mantenimiento por kilometraje u horas de motor (API telemetria/mantenimientos).
 * El backend calcula el avance y el estado con el odómetro y las horas que reporta cada equipo.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { CircleAlert, CircleCheck, Info, Loader2, Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import { useApi } from '@/context/ApiContext';
import ConfirmDialog from '../../geocercas/ConfirmDialog';
import { nf } from '../ui';
import {
  Cuenta,
  EstadoMantenimiento,
  Mantenimiento as Plan,
  MantenimientoInput,
  aNumero,
  crearMantenimiento,
  editarMantenimiento,
  eliminarMantenimiento,
  listarMantenimientos,
  mensajeError,
  textoRestante,
  useConsulta,
  useCuenta,
} from '../resumenApi';
import { Mensaje, Tarjeta } from '../resumen/paneles';
import { UnidadEnVivo, useUnidadesEnVivo } from '../unidades/enVivo';
import { Modal } from './ConduccionEficiente';
import { Campo, inputCls } from './GestionConductores';

const ESTADO: Record<EstadoMantenimiento, { texto: string; badge: string; barra: string }> = {
  vencido: { texto: 'Vencido', badge: 'tv-badge--offline', barra: 'bg-[var(--danger)]' },
  proximo: { texto: 'Próximo', badge: 'tv-badge--idle', barra: 'bg-[var(--warning)]' },
  ok: { texto: 'Al día', badge: 'tv-badge--moving', barra: 'bg-[var(--success)]' },
  sin_dato: { texto: 'Sin dato', badge: 'tv-badge--stopped', barra: 'bg-[var(--ink-subtle)]' },
};

/** "2026-11-20" → "20/11/2026" */
const fechaCorta = (f: string | null) => (f ? f.slice(0, 10).split('-').reverse().join('/') : '—');

type Edicion = { modo: 'nuevo' } | { modo: 'editar' | 'servicio'; plan: Plan };

export default function Mantenimiento() {
  const { baseUrl } = useApi();
  const cuenta = useCuenta();
  const usuario = cuenta?.codusuario ?? null;
  const [recarga, setRecarga] = useState(0);
  const planes = useConsulta(usuario && `m|${usuario}`, (s) => listarMantenimientos(cuenta!, s), recarga);
  const { unidades } = useUnidadesEnVivo(baseUrl, usuario);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [aEliminar, setAEliminar] = useState<Plan | null>(null);

  const lista = planes.data ?? [];
  const cuantos = (e: EstadoMantenimiento) => (planes.data ? nf(lista.filter((p) => p.estado === e).length) : '—');

  const eliminar = async () => {
    const p = aEliminar;
    setAEliminar(null);
    if (!p || !cuenta) return;
    try {
      const r = await eliminarMantenimiento(cuenta, p.id);
      toast.success(r?.mensaje || 'Mantenimiento eliminado');
      setRecarga((n) => n + 1);
    } catch (e) {
      toast.error(mensajeError(e));
    }
  };

  return (
    <div className="tv flex flex-col gap-4">
      <section className="tv-card">
        <div className="tv-stats !border-b-0">
          {(['vencido', 'proximo', 'ok', 'sin_dato'] as const).map((e) => (
            <div key={e} className="tv-stat">
              <div className="tv-stat__label">{ESTADO[e].texto}</div>
              <div className="tv-stat__value">{cuantos(e)}</div>
            </div>
          ))}
        </div>
      </section>

      <Tarjeta
        title="Plan de mantenimiento"
        subtitle="Según el odómetro del tablero y las horas de motor de cada unidad"
        bodyClassName=""
        right={
          <button type="button" onClick={() => setEdicion({ modo: 'nuevo' })} disabled={!cuenta} className="tv-btn tv-btn--primary disabled:opacity-60">
            <Plus className="tv-icon" /> Nuevo mantenimiento
          </button>
        }
      >
        {lista.length === 0 ? (
          <Mensaje cargando={planes.cargando && !planes.data} error={planes.error} alto={220}>
            <Wrench size={28} strokeWidth={1.5} className="text-[var(--ink-subtle)]" />
            Aún no hay mantenimientos registrados. Al agregarlos, el Resumen avisará cuando se acerquen o venzan.
          </Mensaje>
        ) : (
          <>
            {planes.error && (
              <p role="alert" className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2 text-[13px] text-[var(--danger)]">
                <CircleAlert className="tv-icon" /> {planes.error}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-[13px]">
                <thead className="border-b border-[var(--border)] text-[12px] text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-2 font-medium">Unidad</th>
                    <th className="px-2 py-2 font-medium">Servicio</th>
                    <th className="px-2 py-2 font-medium">Estado</th>
                    <th className="px-2 py-2 font-medium">Avance</th>
                    <th className="px-2 py-2 font-medium">Último servicio</th>
                    <th className="px-4 py-2 text-right font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {lista.map((p) => {
                    const e = ESTADO[p.estado] ?? ESTADO.sin_dato;
                    return (
                      <tr key={p.id} className="hover:bg-[var(--bg-subtle)]">
                        <td className="tv-num whitespace-nowrap px-4 py-2.5 font-semibold">{p.placa.toUpperCase()}</td>
                        <td className="max-w-[260px] px-2 py-2.5">
                          <p className="truncate" title={p.servicio}>
                            {p.servicio}
                          </p>
                          {p.observacion && (
                            <p className="truncate text-[12px] text-[var(--ink-muted)]" title={p.observacion}>
                              {p.observacion}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-2.5">
                          <span className={`tv-badge ${e.badge}`}>{e.texto}</span>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-24 flex-shrink-0 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div className={`h-full rounded-full ${e.barra}`} style={{ width: `${Math.max(0, Math.min(100, p.avancePct ?? 0))}%` }} />
                            </div>
                            <span className="tv-num text-[12px]">{p.avancePct === null ? '—' : `${nf(p.avancePct)}%`}</span>
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--ink-muted)]">{textoRestante(p)}</p>
                        </td>
                        <td className="tv-num whitespace-nowrap px-2 py-2.5 text-[12px]">
                          {fechaCorta(p.ultimaFecha)}
                          <p className="text-[var(--ink-muted)]">
                            {[p.ultimoKm !== null && `${nf(p.ultimoKm)} km`, p.ultimoHoras !== null && `${nf(p.ultimoHoras)} h`].filter(Boolean).join(' · ')}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <button type="button" onClick={() => setEdicion({ modo: 'servicio', plan: p })} className="tv-btn tv-btn--secondary tv-btn--sm">
                            <CircleCheck className="tv-icon" /> Servicio hecho
                          </button>
                          <button
                            type="button"
                            onClick={() => setEdicion({ modo: 'editar', plan: p })}
                            title="Editar"
                            aria-label={`Editar ${p.servicio} de ${p.placa}`}
                            className="tv-btn tv-btn--ghost tv-btn--sm ml-1 !px-2"
                          >
                            <Pencil className="tv-icon" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setAEliminar(p)}
                            title="Eliminar"
                            aria-label={`Eliminar ${p.servicio} de ${p.placa}`}
                            className="tv-btn tv-btn--ghost tv-btn--sm !px-2 hover:!text-[var(--danger)]"
                          >
                            <Trash2 className="tv-icon" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Tarjeta>

      <Tarjeta title="Fallas del motor (DTC)" subtitle="Códigos que reporta la computadora del vehículo">
        <p className="flex items-start gap-2 text-[13px] text-[var(--ink-muted)]">
          <Info className="tv-icon mt-0.5" /> Los equipos instalados aún no envían códigos de falla. Se mostrarán aquí cuando se confirme que pueden leerlos.
        </p>
      </Tarjeta>

      {edicion && cuenta && (
        <FormMantenimiento
          cuenta={cuenta}
          edicion={edicion}
          unidades={unidades}
          onClose={() => setEdicion(null)}
          onGuardado={() => {
            setEdicion(null);
            setRecarga((n) => n + 1);
          }}
        />
      )}

      <ConfirmDialog
        open={!!aEliminar}
        title="Eliminar mantenimiento"
        message={aEliminar ? `Se eliminará "${aEliminar.servicio}" de ${aEliminar.placa.toUpperCase()}. Esta acción no se puede deshacer.` : ''}
        onConfirm={eliminar}
        onCancel={() => setAEliminar(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Formulario                                                          */
/* ------------------------------------------------------------------ */

const SUGERIDOS = ['Cambio de aceite y filtros', 'Revisión de frenos', 'Cambio de filtro de aire', 'Cambio de filtro de combustible', 'Rotación de llantas', 'Mantenimiento preventivo general'];

const texto = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(Math.round(n * 10) / 10));

/** Fecha de hoy en Perú (UTC−5) */
const hoyPeru = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);

/** Lecturas actuales de la unidad: km del tablero y horas del contador del equipo (las mismas que usa el backend) */
function lecturas(u: UnidadEnVivo | undefined) {
  const t = u?.tel;
  return {
    km: t?.odometroFuente === 'tablero' ? t.odometroKm : undefined,
    horas: t?.horasMotorFuente === 'calculadas por ignición' ? undefined : t?.horasMotor,
  };
}

function FormMantenimiento({
  cuenta,
  edicion,
  unidades,
  onClose,
  onGuardado,
}: {
  cuenta: Cuenta;
  edicion: Edicion;
  unidades: UnidadEnVivo[];
  onClose: () => void;
  onGuardado: () => void;
}) {
  const plan = edicion.modo === 'nuevo' ? null : edicion.plan;
  const servicioHecho = edicion.modo === 'servicio';

  const [form, setForm] = useState(() => {
    const inicial = plan ? null : lecturas(unidades[0]);
    return {
      placa: plan?.placa ?? unidades[0]?.id ?? '',
      servicio: plan?.servicio ?? '',
      porKm: plan ? plan.cadaKm !== null : true,
      cadaKm: texto(plan?.cadaKm),
      ultimoKm: texto(servicioHecho ? plan!.kmActual ?? plan!.ultimoKm : plan ? plan.ultimoKm : inicial?.km),
      porHoras: plan ? plan.cadaHoras !== null : false,
      cadaHoras: texto(plan?.cadaHoras),
      ultimoHoras: texto(servicioHecho ? plan!.horasActual ?? plan!.ultimoHoras : plan ? plan.ultimoHoras : inicial?.horas),
      ultimaFecha: servicioHecho || !plan ? hoyPeru() : plan.ultimaFecha?.slice(0, 10) ?? '',
      observacion: plan?.observacion ?? '',
    };
  });
  const [tocado, setTocado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambiar = (c: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...c }));
    setError(null);
  };

  const elegirUnidad = (placa: string) => {
    const l = lecturas(unidades.find((u) => u.id === placa));
    cambiar({ placa, ultimoKm: texto(l.km), ultimoHoras: texto(l.horas) });
  };

  const actual = plan ? { km: plan.kmActual ?? undefined, horas: plan.horasActual ?? undefined } : lecturas(unidades.find((u) => u.id === form.placa));

  const numero = (v: string, desdeCero: boolean) => {
    const n = aNumero(v);
    if (n === null) return 'Obligatorio';
    if (!Number.isFinite(n)) return 'Escribe un número';
    return desdeCero ? (n < 0 ? 'No puede ser negativo' : '') : n <= 0 ? 'Más de 0' : '';
  };
  const errores = {
    placa: form.placa ? '' : 'Elige una unidad',
    servicio: form.servicio.trim() ? '' : 'Obligatorio',
    tipo: form.porKm || form.porHoras ? '' : 'Elige al menos uno: kilómetros u horas',
    cadaKm: form.porKm ? numero(form.cadaKm, false) : '',
    ultimoKm: form.porKm ? numero(form.ultimoKm, true) : '',
    cadaHoras: form.porHoras ? numero(form.cadaHoras, false) : '',
    ultimoHoras: form.porHoras ? numero(form.ultimoHoras, true) : '',
  };
  const valido = Object.values(errores).every((e) => !e);
  const ver = (e: string) => (tocado ? e : '');

  const guardar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTocado(true);
    if (!valido || guardando) return;
    setGuardando(true);
    setError(null);
    const body: MantenimientoInput = {
      placa: form.placa,
      servicio: form.servicio.trim(),
      cadaKm: form.porKm ? aNumero(form.cadaKm) : null,
      ultimoKm: form.porKm ? aNumero(form.ultimoKm) : null,
      cadaHoras: form.porHoras ? aNumero(form.cadaHoras) : null,
      ultimoHoras: form.porHoras ? aNumero(form.ultimoHoras) : null,
      ultimaFecha: form.ultimaFecha || null,
      observacion: form.observacion.trim() || null,
    };
    try {
      if (plan) await editarMantenimiento(cuenta, plan.id, body); // PUT: siempre todos los campos
      else await crearMantenimiento(cuenta, body);
      toast.success(servicioHecho ? 'Servicio registrado' : plan ? 'Mantenimiento actualizado' : 'Mantenimiento creado');
      onGuardado();
    } catch (e) {
      setError(mensajeError(e));
      setGuardando(false);
    }
  };

  return (
    <Modal
      titulo={servicioHecho ? 'Registrar servicio hecho' : plan ? 'Editar mantenimiento' : 'Nuevo mantenimiento'}
      subtitulo={servicioHecho ? `${plan!.servicio} · ${plan!.placa.toUpperCase()}. El conteo vuelve a empezar desde estas lecturas.` : 'Avisa cuando se acerque o venza por kilómetros, por horas de motor o por ambos'}
      ancho="max-w-[560px]"
      onClose={() => !guardando && onClose()}
      pie={
        <>
          <button type="button" onClick={onClose} disabled={guardando} className="tv-btn tv-btn--secondary">
            Cancelar
          </button>
          <button type="submit" form="form-mantenimiento" disabled={guardando || (tocado && !valido)} className="tv-btn tv-btn--primary disabled:opacity-50">
            {guardando && <Loader2 className="tv-icon animate-spin" />} {servicioHecho ? 'Registrar servicio' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="form-mantenimiento" onSubmit={guardar} noValidate className="flex flex-col gap-4">
        {!servicioHecho && (
          <>
            <Campo label="Unidad" requerido error={ver(errores.placa)}>
              <select value={form.placa} onChange={(e) => elegirUnidad(e.target.value)} disabled={!!plan} className={`${inputCls(!!ver(errores.placa))} uppercase disabled:bg-slate-50`}>
                {!form.placa && <option value="">Elige una unidad</option>}
                {plan && !unidades.some((u) => u.id === plan.placa) && <option value={plan.placa}>{plan.placa.toUpperCase()}</option>}
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.placa}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Servicio" requerido error={ver(errores.servicio)}>
              <input
                value={form.servicio}
                onChange={(e) => cambiar({ servicio: e.target.value })}
                maxLength={100}
                list="servicios-sugeridos"
                placeholder="Cambio de aceite y filtros"
                className={inputCls(!!ver(errores.servicio))}
              />
              <datalist id="servicios-sugeridos">
                {SUGERIDOS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Campo>
          </>
        )}

        <Medida
          titulo="Por kilómetros"
          activo={form.porKm}
          onActivo={(porKm) => cambiar({ porKm })}
          fijo={servicioHecho}
          unidad="km"
          cada={form.cadaKm}
          ultimo={form.ultimoKm}
          onCada={(cadaKm) => cambiar({ cadaKm })}
          onUltimo={(ultimoKm) => cambiar({ ultimoKm })}
          errorCada={ver(errores.cadaKm)}
          errorUltimo={ver(errores.ultimoKm)}
          ayuda={actual.km !== undefined ? `Odómetro actual: ${nf(actual.km)} km` : undefined}
        />
        <Medida
          titulo="Por horas de motor"
          activo={form.porHoras}
          onActivo={(porHoras) => cambiar({ porHoras })}
          fijo={servicioHecho}
          unidad="h"
          cada={form.cadaHoras}
          ultimo={form.ultimoHoras}
          onCada={(cadaHoras) => cambiar({ cadaHoras })}
          onUltimo={(ultimoHoras) => cambiar({ ultimoHoras })}
          errorCada={ver(errores.cadaHoras)}
          errorUltimo={ver(errores.ultimoHoras)}
          ayuda={`${actual.horas !== undefined ? `Horas actuales: ${nf(actual.horas)} h. ` : ''}Son las del equipo, no las del tablero.`}
        />
        {tocado && errores.tipo && <p className="text-[12px] font-medium text-[var(--danger)]">{errores.tipo}</p>}

        <div className="grid gap-4 sm:grid-cols-[170px_1fr]">
          <Campo label="Fecha del último servicio">
            <input type="date" value={form.ultimaFecha} max={hoyPeru()} onChange={(e) => cambiar({ ultimaFecha: e.target.value })} className={inputCls(false)} />
          </Campo>
          <Campo label="Observación">
            <input value={form.observacion} onChange={(e) => cambiar({ observacion: e.target.value })} maxLength={250} placeholder="Opcional" className={inputCls(false)} />
          </Campo>
        </div>

        {error && (
          <p role="alert" className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <CircleAlert className="tv-icon" /> {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/** Cada cuánto toca y desde qué lectura se cuenta; se activa con la casilla */
function Medida({
  titulo,
  activo,
  onActivo,
  fijo,
  unidad,
  cada,
  ultimo,
  onCada,
  onUltimo,
  errorCada,
  errorUltimo,
  ayuda,
}: {
  titulo: string;
  activo: boolean;
  onActivo: (v: boolean) => void;
  /** Al registrar un servicio solo se cambian las lecturas */
  fijo: boolean;
  unidad: string;
  cada: string;
  ultimo: string;
  onCada: (v: string) => void;
  onUltimo: (v: string) => void;
  errorCada: string;
  errorUltimo: string;
  ayuda?: string;
}) {
  if (fijo && !activo) return null;
  return (
    <div className="rounded-md border border-[var(--border)] p-3">
      {fijo ? (
        <p className="text-[13px] font-semibold">
          {titulo} <span className="font-normal text-[var(--ink-muted)]">· cada {nf(aNumero(cada) ?? 0)} {unidad}</span>
        </p>
      ) : (
        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold">
          <input type="checkbox" checked={activo} onChange={(e) => onActivo(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
          {titulo}
        </label>
      )}
      {activo && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {!fijo && (
            <Campo label={`Cada (${unidad})`} requerido error={errorCada}>
              <input inputMode="decimal" value={cada} onChange={(e) => onCada(e.target.value)} className={inputCls(!!errorCada)} />
            </Campo>
          )}
          <Campo label={fijo ? `Lectura al hacer el servicio (${unidad})` : `Último servicio (${unidad})`} requerido error={errorUltimo} ayuda={ayuda} className={fijo ? 'sm:col-span-2' : ''}>
            <input inputMode="decimal" value={ultimo} onChange={(e) => onUltimo(e.target.value)} className={inputCls(!!errorUltimo)} />
          </Campo>
        </div>
      )}
    </div>
  );
}
