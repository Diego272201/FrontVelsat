'use client';
/*
 * Configuración → Combustible y costos: precio del galón de la cuenta, y capacidad del tanque y meta de
 * rendimiento de cada unidad (API telemetria/unidades/configuracion). El equipo no envía estos datos.
 * Al lado, el precio del día en Lima (microservicio): se usa cuando la cuenta no tiene precio manual.
 */
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CircleAlert, Loader2, RefreshCw } from 'lucide-react';
import { COMBUSTIBLE_POR_DEFECTO, NOMBRE_COMBUSTIBLE, diaPeru, obtenerPreciosDelDia } from '../combustibleLima';
import { ConfigUnidades, Cuenta, LIMITES_CONFIG, aNumero, guardarConfigUnidades, mensajeError, obtenerConfigUnidades, useConsulta, useCuenta } from '../resumenApi';

interface Form {
  precio: string;
  unidades: { placa: string; tanque: string; meta: string }[];
}

const aTexto = (n: number | null) => (n === null ? '' : String(n));

const aForm = (c: ConfigUnidades): Form => ({
  precio: aTexto(c.precioGalon),
  unidades: c.unidades.map((u) => ({ placa: u.placa, tanque: aTexto(u.capacidadTanqueGal), meta: aTexto(u.metaKmGal) })),
});

const aConfig = (f: Form): ConfigUnidades => ({
  precioGalon: aNumero(f.precio),
  unidades: f.unidades.map((u) => ({ placa: u.placa, capacidadTanqueGal: aNumero(u.tanque), metaKmGal: aNumero(u.meta) })),
});

/** '' = válido. Mismos rangos que valida el backend: más de 0 y hasta el máximo */
function errorDe(texto: string, max: number) {
  const n = aNumero(texto);
  return n === null || (Number.isFinite(n) && n > 0 && n <= max) ? '' : `Más de 0, hasta ${max.toLocaleString('es-PE')}`;
}

export default function ConfigCombustible() {
  const cuenta = useCuenta();
  const [intento, setIntento] = useState(0);
  const consulta = useConsulta(cuenta && `u|${cuenta.codusuario}`, (s) => obtenerConfigUnidades(cuenta!, s), intento);

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="tv-card min-w-0">
        <header className="tv-card__head">
          <div>
            <h3 className="tv-card__title">Combustible y costos</h3>
            <p className="tv-card__sub">Datos que el equipo no envía. El tanque convierte en galones las recargas y caídas, y la meta avisa si una unidad rinde menos de lo esperado.</p>
          </div>
        </header>
        {cuenta && consulta.data ? (
          <Formulario cuenta={cuenta} inicial={consulta.data} />
        ) : consulta.error ? (
          <div className="flex flex-col items-start gap-3 p-4" role="alert">
            <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
              <CircleAlert className="tv-icon" /> {consulta.error}
            </p>
            <button type="button" onClick={() => setIntento((n) => n + 1)} className="tv-btn tv-btn--secondary">
              <RefreshCw className="tv-icon" /> Reintentar
            </button>
          </div>
        ) : (
          <p className="flex items-center gap-2 p-4 text-[13px] text-[var(--ink-muted)]" role="status">
            <Loader2 className="tv-icon animate-spin" /> Cargando…
          </p>
        )}
      </section>

      <div className="flex flex-col gap-4">
      <PrecioLima />
      </div>
    </div>
  );
}

function Formulario({ cuenta, inicial }: { cuenta: Cuenta; inicial: ConfigUnidades }) {
  const [guardada, setGuardada] = useState(inicial);
  const [form, setForm] = useState(() => aForm(inicial));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setGuardada(inicial);
    setForm(aForm(inicial));
  }, [inicial]);

  const nueva = aConfig(form);
  // El PUT cambia solo las unidades enviadas; en cada una van siempre los dos valores
  const cambiadas = nueva.unidades.filter((u, i) => {
    const g = guardada.unidades[i];
    return u.capacidadTanqueGal !== g?.capacidadTanqueGal || u.metaKmGal !== g?.metaKmGal;
  });
  const hayCambios = nueva.precioGalon !== guardada.precioGalon || cambiadas.length > 0;
  // Vacío = sin precio manual: el Resumen usa el precio diario de Lima
  const errPrecio = errorDe(form.precio, LIMITES_CONFIG.precioGalon);
  const valido = !errPrecio && form.unidades.every((u) => !errorDe(u.tanque, LIMITES_CONFIG.capacidadTanqueGal) && !errorDe(u.meta, LIMITES_CONFIG.metaKmGal));

  const cambiarUnidad = (i: number, c: { tanque?: string; meta?: string }) => {
    setForm((f) => ({ ...f, unidades: f.unidades.map((u, j) => (j === i ? { ...u, ...c } : u)) }));
    setError(null);
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hayCambios || !valido || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await guardarConfigUnidades(cuenta, { precioGalon: nueva.precioGalon, unidades: cambiadas });
      setGuardada(nueva);
      toast.success('Combustible y costos guardados');
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} noValidate>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="precio-galon" className="text-[14px] font-medium text-[var(--ink)]">
            Precio del galón (opcional)
          </label>
          <p className="text-[12px] leading-4 text-[var(--ink-muted)]">Solo si la empresa paga un precio fijo. Vacío: se usa el precio de Lima de cada día</p>
        </div>
        <Numero
          id="precio-galon"
          valor={form.precio}
          unidad="S/"
          error={errPrecio}
          disabled={guardando}
          onChange={(precio) => {
            setForm((f) => ({ ...f, precio }));
            setError(null);
          }}
        />
      </div>

      {form.unidades.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-[var(--ink-subtle)]">No hay unidades con telemetría en esta cuenta</p>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full min-w-[460px] text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] text-[12px] text-[var(--ink-muted)] shadow-[inset_0_-1px_0_var(--border)]">
              <tr>
                <th className="px-4 py-2 font-medium">Unidad</th>
                <th className="w-[166px] px-2 py-2 font-medium">Capacidad del tanque</th>
                <th className="w-[174px] py-2 pl-2 pr-4 font-medium">Meta de rendimiento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {form.unidades.map((u, i) => (
                <tr key={u.placa}>
                  <td className="tv-num px-4 py-2.5 font-semibold text-[var(--ink)]">{u.placa.toUpperCase()}</td>
                  <td className="px-2 py-2.5 align-top">
                    <Numero
                      etiqueta={`Capacidad del tanque de ${u.placa}`}
                      valor={u.tanque}
                      unidad="gal"
                      error={errorDe(u.tanque, LIMITES_CONFIG.capacidadTanqueGal)}
                      disabled={guardando}
                      onChange={(tanque) => cambiarUnidad(i, { tanque })}
                    />
                  </td>
                  <td className="py-2.5 pl-2 pr-4 align-top">
                    <Numero
                      etiqueta={`Meta de rendimiento de ${u.placa}`}
                      valor={u.meta}
                      unidad="km/gal"
                      error={errorDe(u.meta, LIMITES_CONFIG.metaKmGal)}
                      disabled={guardando}
                      onChange={(meta) => cambiarUnidad(i, { meta })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-4 py-3">
        <div className="mr-auto min-w-0 text-[13px]" aria-live="polite">
          {error ? (
            <span className="flex items-center gap-1.5 font-medium text-[var(--danger)]">
              <CircleAlert className="tv-icon" /> {error}
            </span>
          ) : !valido ? (
            <span className="text-[var(--danger)]">Revisa los valores marcados</span>
          ) : hayCambios ? (
            <span className="text-[var(--ink)]">Cambios sin guardar</span>
          ) : (
            <span className="text-[var(--ink-subtle)]">Sin cambios</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setForm(aForm(guardada));
            setError(null);
          }}
          disabled={guardando || !hayCambios}
          className="tv-btn tv-btn--secondary disabled:pointer-events-none disabled:opacity-50"
        >
          Descartar
        </button>
        <button type="submit" disabled={guardando || !hayCambios || !valido} className="tv-btn tv-btn--primary disabled:pointer-events-none disabled:opacity-50">
          {guardando && <Loader2 className="tv-icon animate-spin" />} {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

function Numero({
  id,
  etiqueta,
  valor,
  unidad,
  error,
  disabled,
  onChange,
}: {
  id?: string;
  etiqueta?: string;
  valor: string;
  unidad: string;
  error: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="w-[150px]">
      <div className={`tv-input ${error ? '!border-[var(--danger)]' : ''}`}>
        <input
          id={id}
          aria-label={etiqueta}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={valor}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error}
          placeholder="—"
          className="tv-num text-right"
        />
        <span className="flex-none text-[12px]">{unidad}</span>
      </div>
      {error && <p className="mt-0.5 text-right text-[12px] leading-4 text-[var(--danger)]">{error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Precio de hoy en Lima                                               */
/* ------------------------------------------------------------------ */

/** "2026-12-21" → "21/12/2026" */
const fechaLarga = (f: string) => f.split('-').reverse().join('/');

function PrecioLima() {
  const [intento, setIntento] = useState(0);
  const consulta = useConsulta(`pl|${intento}`, (s) => obtenerPreciosDelDia(undefined, s));
  const d = consulta.data;
  const hoy = diaPeru();

  return (
    <section className="tv-card">
      <header className="tv-card__head">
        <div>
          <h3 className="tv-card__title">Precio de hoy en Lima</h3>
          <p className="tv-card__sub">Por galón · Osinergmin, mediana de los grifos</p>
        </div>
      </header>
      {consulta.cargando && !d ? (
        <p className="flex items-center gap-2 p-4 text-[13px] text-[var(--ink-muted)]" role="status">
          <Loader2 className="tv-icon animate-spin" /> Cargando…
        </p>
      ) : consulta.error ? (
        <div className="flex flex-col items-start gap-3 p-4" role="alert">
          <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <CircleAlert className="tv-icon" /> {consulta.error}
          </p>
          <button type="button" onClick={() => setIntento((n) => n + 1)} className="tv-btn tv-btn--secondary">
            <RefreshCw className="tv-icon" /> Reintentar
          </button>
        </div>
      ) : !d?.fechaPrecio || !d.precios.length ? (
        <p className="p-4 text-[13px] leading-[18px] text-[var(--ink-muted)]">
          Aún no hay precios guardados. Se actualizan solos todos los días a las 23:00.
        </p>
      ) : (
        <>
          <dl className="tv-dl">
            {d.precios.map((p) => (
              <div key={p.combustible} className="tv-dl__row" title={`De S/ ${p.minimo.toFixed(2)} a S/ ${p.maximo.toFixed(2)} según el grifo · ${p.grifos} grifos`}>
                <dt>
                  {NOMBRE_COMBUSTIBLE[p.combustible] ?? p.combustible}
                  {p.combustible === COMBUSTIBLE_POR_DEFECTO && <span className="tv-badge tv-badge--plain tv-badge--info">Se usa</span>}
                </dt>
                <dd>
                  S/ {p.precioGalon.toFixed(2)}
                  <small>
                    {p.minimo.toFixed(2)} a {p.maximo.toFixed(2)}
                  </small>
                </dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-[var(--border)] px-4 py-3 text-[12px] leading-4 text-[var(--ink-subtle)]">
            {d.fechaPrecio === hoy ? `Precio del ${fechaLarga(d.fechaPrecio)}.` : `Aún no hay precio de hoy: se muestra el del ${fechaLarga(d.fechaPrecio)}.`} Por ahora todas
            las unidades usan el diésel. Si escribes un precio manual, se usa ese.
          </p>
        </>
      )}
    </section>
  );
}
