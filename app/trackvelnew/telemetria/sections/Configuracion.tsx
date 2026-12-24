'use client';
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CircleAlert, Info, Loader2, Minus, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { useUsername } from '@/hooks/useUsername';
import { nf } from '../ui';
import {
  CAMPOS_CONFIG,
  CAMPOS_PUNTOS,
  CAMPOS_UMBRALES,
  CONFIG_POR_DEFECTO,
  CampoConfig,
  ConfigPuntaje,
  EficienciaApiError,
  calcularPuntos,
  guardarConfiguracion,
  obtenerConfiguracion,
} from '../eficienciaApi';
import ConfigCombustible from './ConfigCombustible';

/* ------------------------------------------------------------------ */
/* Formulario: los valores se editan como texto                        */
/* ------------------------------------------------------------------ */

type Form = Record<keyof ConfigPuntaje, string>;

const aForm = (c: ConfigPuntaje) => Object.fromEntries(CAMPOS_CONFIG.map(({ campo }) => [campo, String(c[campo])])) as Form;

/** Acepta coma o punto decimal; NaN si no es un número */
const aNumero = (texto: string) => (texto.trim() === '' ? NaN : Number(texto.trim().replace(',', '.')));

const redondear = (n: number, decimales: number) => Number(n.toFixed(decimales));

/** Mismos rangos que valida el backend */
function errorDe(c: CampoConfig, texto: string): string | null {
  if (texto.trim() === '') return 'Obligatorio';
  const v = aNumero(texto);
  if (!Number.isFinite(v)) return 'Escribe un número';
  if (v < c.min || v > c.max) return `Entre ${nf(c.min)} y ${nf(c.max)}`;
  if (redondear(v, c.decimales) !== v) return c.decimales ? `Máximo ${c.decimales} decimales` : 'Sin decimales';
  return null;
}

/** null si algún campo no es válido */
function aConfig(form: Form): ConfigPuntaje | null {
  if (CAMPOS_CONFIG.some((c) => errorDe(c, form[c.campo]))) return null;
  return Object.fromEntries(CAMPOS_CONFIG.map(({ campo }) => [campo, aNumero(form[campo])])) as unknown as ConfigPuntaje;
}

const mensajeDe = (e: unknown, porDefecto: string) => (e instanceof EficienciaApiError ? e.message : porDefecto);

/* ------------------------------------------------------------------ */
/* Componente principal                                                */
/* ------------------------------------------------------------------ */

export default function Configuracion() {
  return (
    <div className="tv flex flex-col gap-2.5">
      <ConfigCombustible />
      <Puntaje />
    </div>
  );
}

/** Puntos que descuenta cada evento y umbrales de Conducción eficiente */
function Puntaje() {
  const { username, isReady } = useUsername();
  const codusuario = username || '';

  /** Lo que está guardado en el servidor; null mientras no se haya podido leer */
  const [guardada, setGuardada] = useState<ConfigPuntaje | null>(null);
  const [form, setForm] = useState<Form>(() => aForm(CONFIG_POR_DEFECTO));
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady) return;
    setGuardada(null);
    setErrorCarga(null);
    setErrorGuardar(null);
    if (!codusuario) {
      setErrorCarga('No se encontró la cuenta del usuario. Vuelve a iniciar sesión.');
      return;
    }
    let vivo = true;
    obtenerConfiguracion(codusuario)
      .then((c) => {
        if (!vivo) return;
        setGuardada(c);
        setForm(aForm(c));
      })
      .catch((e) => vivo && setErrorCarga(mensajeDe(e, 'No se pudo cargar la configuración.')));
    return () => {
      vivo = false;
    };
  }, [codusuario, isReady, intento]);

  // Sin la configuración real no se muestra el formulario: guardar reemplaza los siete valores
  if (errorCarga) {
    return (
      <div className="tv tv-card flex max-w-[560px] flex-col items-start gap-3 p-4" role="alert">
        <p className="flex items-center gap-2 font-medium text-[var(--danger)]">
          <CircleAlert className="tv-icon" /> {errorCarga}
        </p>
        {codusuario && (
          <button type="button" onClick={() => setIntento((n) => n + 1)} className="tv-btn tv-btn--secondary">
            <RefreshCw className="tv-icon" /> Reintentar
          </button>
        )}
      </div>
    );
  }
  if (!guardada) {
    return (
      <div className="tv flex items-center gap-2 py-10 text-[var(--ink-muted)]" role="status">
        <Loader2 className="tv-icon animate-spin" /> Cargando configuración…
      </div>
    );
  }

  const nueva = aConfig(form);
  const cambio = (c: CampoConfig) => aNumero(form[c.campo]) !== guardada[c.campo];
  const cambios = CAMPOS_CONFIG.filter(cambio).length;
  const esPorDefecto = CAMPOS_CONFIG.every(({ campo }) => aNumero(form[campo]) === CONFIG_POR_DEFECTO[campo]);

  const editar = (campo: keyof ConfigPuntaje, valor: string) => {
    setForm((f) => ({ ...f, [campo]: valor }));
    setErrorGuardar(null);
  };
  const reemplazar = (c: ConfigPuntaje) => {
    setForm(aForm(c));
    setErrorGuardar(null);
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nueva || !cambios || guardando) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      const r = (await guardarConfiguracion(codusuario, nueva)) ?? nueva;
      setGuardada(r);
      setForm(aForm(r));
      toast.success('Configuración guardada', { description: 'Conducción eficiente ya usa los nuevos valores.' });
    } catch (err) {
      setErrorGuardar(mensajeDe(err, 'No se pudo guardar la configuración.'));
    } finally {
      setGuardando(false);
    }
  };

  const filas = (campos: CampoConfig[]) =>
    campos.map((c) => (
      <FilaCampo key={c.campo} c={c} valor={form[c.campo]} modificado={cambio(c)} deshabilitado={guardando} onChange={(v) => editar(c.campo, v)} />
    ));

  return (
    <div className="tv grid items-start gap-2.5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={guardar} noValidate className="grid min-w-0 grid-cols-1 items-start gap-2.5 2xl:grid-cols-2">
        <section className="tv-card">
          <header className="tv-card__head">
            <div>
              <h3 className="tv-card__title">Puntos por evento</h3>
              <p className="tv-card__sub">Cuánto descuenta cada evento del puntaje, por cada 100 km. Con 0 el evento no descuenta.</p>
            </div>
          </header>
          <div className="px-3">{filas(CAMPOS_PUNTOS)}</div>
        </section>

        <section className="tv-card">
          <header className="tv-card__head">
            <div>
              <h3 className="tv-card__title">Umbrales</h3>
              <p className="tv-card__sub">Límites que se usan para clasificar los eventos y calcular el puntaje.</p>
            </div>
          </header>
          <div className="px-3">{filas(CAMPOS_UMBRALES)}</div>
        </section>

        <p className="flex items-start gap-2 text-[12px] leading-4 text-[var(--ink-muted)] 2xl:col-span-2">
          <Info className="tv-icon mt-px" />
          <span>
            Los cambios se aplican a toda la cuenta y también a las fechas pasadas, porque el puntaje se calcula al consultar. No cambian la
            sensibilidad del equipo GPS: solo cómo se puntúan los eventos que ya envió.
          </span>
        </p>

        {/* Acciones: siempre a la vista mientras se edita */}
        <div className="tv-card sticky -bottom-3 z-10 flex flex-wrap items-center gap-2 px-3 py-1.5 2xl:col-span-2">
          <div className="mr-auto min-w-0 text-[13px]" aria-live="polite">
            {errorGuardar ? (
              <span className="flex items-center gap-1.5 font-medium text-[var(--danger)]">
                <CircleAlert className="tv-icon" /> {errorGuardar}
              </span>
            ) : !nueva ? (
              <span className="text-[var(--danger)]">Revisa los valores marcados</span>
            ) : cambios ? (
              <span className="text-[var(--ink)]">{cambios === 1 ? '1 cambio sin guardar' : `${cambios} cambios sin guardar`}</span>
            ) : (
              <span className="text-[var(--ink-subtle)]">Sin cambios</span>
            )}
          </div>
          <button type="button" onClick={() => reemplazar(CONFIG_POR_DEFECTO)} disabled={guardando || esPorDefecto} className="tv-btn tv-btn--ghost disabled:pointer-events-none disabled:opacity-50">
            <RotateCcw className="tv-icon" /> Valores por defecto
          </button>
          <button type="button" onClick={() => reemplazar(guardada)} disabled={guardando || !cambios} className="tv-btn tv-btn--secondary disabled:pointer-events-none disabled:opacity-50">
            Descartar
          </button>
          <button type="submit" disabled={guardando || !cambios || !nueva} className="tv-btn tv-btn--primary disabled:pointer-events-none disabled:opacity-50">
            {guardando && <Loader2 className="tv-icon animate-spin" />} {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>

      <Simulador guardada={guardada} nueva={nueva} hayCambios={cambios > 0} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fila de un valor                                                    */
/* ------------------------------------------------------------------ */

function FilaCampo({
  c,
  valor,
  modificado,
  deshabilitado,
  onChange,
}: {
  c: CampoConfig;
  valor: string;
  modificado: boolean;
  deshabilitado: boolean;
  onChange: (v: string) => void;
}) {
  const id = `config-${c.campo}`;
  const error = errorDe(c, valor);
  const numero = aNumero(valor);

  const sumar = (delta: number) => {
    const base = Number.isFinite(numero) ? numero : CONFIG_POR_DEFECTO[c.campo];
    onChange(String(redondear(Math.min(c.max, Math.max(c.min, base + delta)), c.decimales)));
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--border)] py-1.5 last:border-b-0">
      <div className="min-w-[200px] flex-1">
        <label htmlFor={id} className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink)]">
          {c.etiqueta}
          {modificado && <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" title="Cambio sin guardar" />}
        </label>
        <p className="text-[12px] leading-4 text-[var(--ink-muted)]">{c.ayuda}</p>
      </div>
      <div className="flex w-full flex-col sm:w-[236px] gap-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => sumar(-c.paso)}
            disabled={deshabilitado || numero <= c.min}
            aria-label={`Bajar ${c.etiqueta.toLowerCase()}`}
            className="tv-btn tv-btn--secondary !h-[28px] !w-[28px] !px-0 disabled:pointer-events-none disabled:opacity-40"
          >
            <Minus className="tv-icon" />
          </button>
          <div className={`tv-input min-w-0 flex-1 ${error ? '!border-[var(--danger)]' : ''}`}>
            <input
              id={id}
              type="text"
              inputMode={c.decimales ? 'decimal' : 'numeric'}
              autoComplete="off"
              value={valor}
              disabled={deshabilitado}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                sumar(e.key === 'ArrowUp' ? c.paso : -c.paso);
              }}
              aria-invalid={!!error}
              aria-describedby={`${id}-nota`}
              className="tv-num text-right"
            />
            <span className="flex-none text-[12px]">{c.unidad}</span>
          </div>
          <button
            type="button"
            onClick={() => sumar(c.paso)}
            disabled={deshabilitado || numero >= c.max}
            aria-label={`Subir ${c.etiqueta.toLowerCase()}`}
            className="tv-btn tv-btn--secondary !h-[28px] !w-[28px] !px-0 disabled:pointer-events-none disabled:opacity-40"
          >
            <Plus className="tv-icon" />
          </button>
        </div>
        <p id={`${id}-nota`} className={`text-center text-[12px] leading-4 ${error ? 'text-[var(--danger)]' : 'text-[var(--ink-subtle)]'}`}>
          {error ?? `Por defecto ${CONFIG_POR_DEFECTO[c.campo]} · de ${nf(c.min)} a ${nf(c.max)}`}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Simulador: qué puntaje saldría con lo que se está editando          */
/* ------------------------------------------------------------------ */

type CampoEjemplo = 'km' | 'frenadas' | 'aceleraciones' | 'giros' | 'excesos';

const EJEMPLO: { id: CampoEjemplo; etiqueta: string; inicial: string; pts?: keyof ConfigPuntaje }[] = [
  { id: 'km', etiqueta: 'Kilómetros', inicial: '200' },
  { id: 'frenadas', etiqueta: 'Frenadas', inicial: '2', pts: 'ptsFrenada' },
  { id: 'aceleraciones', etiqueta: 'Aceleraciones', inicial: '2', pts: 'ptsAceleracion' },
  { id: 'giros', etiqueta: 'Giros', inicial: '4', pts: 'ptsGiro' },
  { id: 'excesos', etiqueta: 'Excesos', inicial: '1', pts: 'ptsExceso' },
];

const textoPuntos = (p: number | null) => (p === null ? '--' : nf(p, 1));

function Simulador({ guardada, nueva, hayCambios }: { guardada: ConfigPuntaje; nueva: ConfigPuntaje | null; hayCambios: boolean }) {
  const [ejemplo, setEjemplo] = useState(() => Object.fromEntries(EJEMPLO.map((e) => [e.id, e.inicial])) as Record<CampoEjemplo, string>);

  const datos = Object.fromEntries(EJEMPLO.map(({ id }) => [id, Number(ejemplo[id]) || 0])) as Record<CampoEjemplo, number>;
  const antes = calcularPuntos(datos, guardada);
  const despues = nueva && calcularPuntos(datos, nueva);
  const sinPuntaje = !!nueva && despues === null;

  return (
    <section className="tv-card xl:sticky xl:top-0">
      <header className="tv-card__head">
        <div>
          <h3 className="tv-card__title">Prueba el puntaje</h3>
          <p className="tv-card__sub">Escribe un recorrido de ejemplo para ver qué puntaje saldría. No se guarda.</p>
        </div>
      </header>

      <div className="grid grid-cols-2 border-b border-[var(--border)]" aria-live="polite">
        <div className="border-r border-[var(--border)] px-4 py-3">
          <p className="text-[12px] leading-4 text-[var(--ink-muted)]">Con lo guardado</p>
          <p className="tv-num text-[24px] font-semibold leading-8 text-[var(--ink)]">{textoPuntos(antes)}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[12px] leading-4 text-[var(--ink-muted)]">Con tus cambios</p>
          <p className={`tv-num text-[24px] font-semibold leading-8 ${hayCambios && nueva ? 'text-[var(--primary)]' : 'text-[var(--ink-subtle)]'}`}>
            {nueva ? textoPuntos(despues) : '--'}
          </p>
        </div>
      </div>

      <div className="px-4 py-1">
        {EJEMPLO.map(({ id, etiqueta, pts }) => {
          const resta = pts && nueva && datos.km > 0 ? (datos[id] * nueva[pts] * 100) / datos.km : null;
          return (
            <label key={id} className="flex min-h-[36px] items-center gap-3 border-b border-[var(--border)] text-[13px] text-[var(--ink-muted)] last:border-b-0">
              <span className="flex-1">{etiqueta}</span>
              <span className="tv-input w-[84px]">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={5}
                  value={ejemplo[id]}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '');
                    setEjemplo((x) => ({ ...x, [id]: v }));
                  }}
                  className="tv-num text-right"
                />
              </span>
              <span className="tv-num w-[60px] text-right text-[var(--ink)]">{pts ? (resta === null ? '--' : resta > 0 ? `−${nf(resta, 2)}` : nf(0, 2)) : ''}</span>
            </label>
          );
        })}
      </div>

      <p className="border-t border-[var(--border)] px-4 py-3 text-[12px] leading-[18px] text-[var(--ink-muted)]">
        {sinPuntaje
          ? datos.km > 0
            ? `Con menos de ${nf(nueva.kmMinimo, Number.isInteger(nueva.kmMinimo) ? 0 : 2)} km no se calcula el puntaje.`
            : 'Escribe los kilómetros del recorrido.'
          : 'Se parte de 10 puntos y se resta: eventos × puntos × 100 ÷ km. El resultado va de 0 a 10.'}
      </p>
    </section>
  );
}
