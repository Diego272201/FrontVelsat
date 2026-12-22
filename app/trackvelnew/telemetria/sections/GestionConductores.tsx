'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  CircleAlert,
  Copy,
  IdCard,
  Info,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useUsername } from '@/hooks/useUsername';
import ConfirmDialog from '../../geocercas/ConfirmDialog';
import { KpiCard, Panel } from '../ui';
import {
  ConductorApiError,
  ConductorTelemetria,
  ConductorTelemetriaInput,
  RespuestaGuardado,
  aInput,
  crearConductor,
  editarConductor,
  eliminarConductor,
  formatearIbutton,
  ibuttonValido,
  listarConductores,
  normalizarIbutton,
} from '../conductoresApi';

type Filtro = 'todos' | 'con-llave' | 'sin-llave';

const nombreCompleto = (c: Pick<ConductorTelemetria, 'nombres' | 'apellidos'>) =>
  `${c.nombres ?? ''} ${c.apellidos ?? ''}`.trim();

/** Muestra el resultado del guardado: mensaje del backend y, si Traccar falló, el aviso */
function avisarResultado(r: RespuestaGuardado, fallback: string) {
  if (r?.errorTraccar) {
    toast.warning(r.mensaje || fallback, {
      description: `Se guardó en la base de datos, pero Traccar no se actualizó: ${r.errorTraccar}`,
      duration: 9000,
    });
  } else {
    toast.success(r?.mensaje || fallback);
  }
}

const errorMsg = (e: unknown) =>
  e instanceof ConductorApiError ? e.message : 'Ocurrió un error inesperado.';

export default function GestionConductores() {
  const { username, isReady } = useUsername();
  const [conductores, setConductores] = useState<ConductorTelemetria[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [modal, setModal] = useState<{ modo: 'crear' } | { modo: 'editar'; conductor: ConductorTelemetria } | null>(null);
  const [aEliminar, setAEliminar] = useState<ConductorTelemetria | null>(null);

  const cargar = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listarConductores(username);
      setConductores(data.sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b))));
    } catch (e) {
      setError(errorMsg(e));
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    if (!isReady) return;
    if (!username) {
      setLoading(false);
      setError('No se encontró la cuenta del usuario. Vuelve a iniciar sesión.');
      return;
    }
    cargar();
  }, [isReady, username, cargar]);

  const conLlave = conductores.filter((c) => c.codigoIbutton).length;

  const lista = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qHex = normalizarIbutton(query);
    return conductores.filter((c) => {
      if (filtro === 'con-llave' && !c.codigoIbutton) return false;
      if (filtro === 'sin-llave' && c.codigoIbutton) return false;
      if (!q) return true;
      return (
        nombreCompleto(c).toLowerCase().includes(q) ||
        (c.dni ?? '').includes(q) ||
        (c.brevete ?? '').toLowerCase().includes(q) ||
        (c.telefono ?? '').includes(q) ||
        (!!qHex && (c.codigoIbutton ?? '').includes(qHex))
      );
    });
  }, [conductores, query, filtro]);

  const confirmarEliminar = async () => {
    const c = aEliminar;
    if (!c) return;
    setAEliminar(null);
    try {
      const r = await eliminarConductor(c.codtaxi);
      avisarResultado(r, 'Conductor eliminado correctamente.');
      setConductores((prev) => prev.filter((x) => x.codtaxi !== c.codtaxi));
    } catch (e) {
      toast.error(errorMsg(e));
      if (e instanceof ConductorApiError && e.status === 404) cargar();
    }
  };

  const copiar = (codigo: string) => {
    navigator.clipboard?.writeText(codigo).then(
      () => toast.success('Código iButton copiado'),
      () => toast.error('No se pudo copiar'),
    );
  };

  const FILTROS: { id: Filtro; label: string; n: number }[] = [
    { id: 'todos', label: 'Todos', n: conductores.length },
    { id: 'con-llave', label: 'Con llave', n: conLlave },
    { id: 'sin-llave', label: 'Sin llave', n: conductores.length - conLlave },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard icon={Users} label="Conductores" value={loading ? '—' : conductores.length} hint="de telemetría en la cuenta" />
        <KpiCard icon={KeyRound} label="Con llave iButton" value={loading ? '—' : conLlave} hint={`${loading ? '—' : conductores.length - conLlave} sin llave asignada`} />
      </div>

      <Panel
        bodyClassName="p-0"
        title="Conductores con llave iButton"
        subtitle={username ? `Cuenta: ${username}` : undefined}
        right={
          <>
            <button
              onClick={cargar}
              disabled={loading || !username}
              title="Actualizar"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)] disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={() => setModal({ modo: 'crear' })}
              disabled={!username}
              className="tv-btn tv-btn--primary disabled:pointer-events-none disabled:opacity-50"
            >
              <Plus size={15} /> Nuevo conductor
            </button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
          <div className="flex h-8 min-w-[220px] flex-1 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 focus-within:border-[var(--primary)] focus-within:bg-[var(--bg-surface)] sm:max-w-[340px]">
            <Search size={14} className="text-[var(--ink-subtle)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nombre, DNI, brevete, teléfono o iButton"
              className="h-full w-full bg-transparent text-[13px] outline-none placeholder:text-[var(--ink-subtle)]"
            />
            {query && (
              <button onClick={() => setQuery('')} className="text-[var(--ink-subtle)] hover:text-[var(--ink)]" title="Limpiar">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="tv-seg" role="group" aria-label="Filtrar conductores">
            {FILTROS.map((f) => (
              <button key={f.id} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
                {f.label} <span className="tv-num">{f.n}</span>
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <CircleAlert size={30} className="text-[var(--danger)]" />
            <p className="text-[13px] font-semibold text-[var(--ink)]">{error}</p>
            {username && (
              <button onClick={cargar} className="text-[13px] font-semibold text-[var(--primary)] hover:underline">
                Reintentar
              </button>
            )}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-14 text-[13px] text-[var(--ink-muted)]">
            <Loader2 size={16} className="animate-spin" /> Cargando conductores…
          </div>
        ) : conductores.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-subtle)] text-[var(--accent)]">
              <KeyRound size={22} />
            </div>
            <p className="text-[14px] font-semibold text-[var(--ink)]">Aún no hay conductores de telemetría</p>
            <p className="max-w-sm text-[13px] text-[var(--ink-muted)]">
              Registra a tus conductores y asígnales su llave iButton para identificar quién maneja cada unidad.
            </p>
            <button
              onClick={() => setModal({ modo: 'crear' })}
              className="tv-btn tv-btn--primary mt-1"
            >
              <Plus size={15} /> Nuevo conductor
            </button>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-2 font-medium">Conductor</th>
                  <th className="px-2 py-2 font-medium">DNI</th>
                  <th className="px-2 py-2 font-medium">Teléfono</th>
                  <th className="px-2 py-2 font-medium">Brevete</th>
                  <th className="px-2 py-2 font-medium">Llave iButton</th>
                  <th className="px-4 py-2 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {lista.map((c) => (
                  <tr key={c.codtaxi} className="hover:bg-[var(--bg-subtle)]">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary-subtle)] text-[12px] font-semibold uppercase text-[var(--primary)]">
                          {(c.nombres?.[0] ?? '') + (c.apellidos?.[0] ?? '')}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--ink)]">{nombreCompleto(c)}</p>
                          <p className="text-[12px] text-[var(--ink-subtle)]">Cód. {c.codtaxi}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2 tv-num text-[var(--ink)]">{c.dni || <Vacio />}</td>
                    <td className="px-2 py-2 tv-num text-[var(--ink)]">{c.telefono || <Vacio />}</td>
                    <td className="px-2 py-2 text-[var(--ink)]">{c.brevete || <Vacio />}</td>
                    <td className="px-2 py-2">
                      {c.codigoIbutton ? (
                        <span className="inline-flex items-center gap-1.5">
                          <KeyRound size={14} className="text-[var(--ink-subtle)]" />
                          <span className="tv-num text-[12px] font-semibold tracking-wide text-[var(--ink)]">{formatearIbutton(c.codigoIbutton)}</span>
                          <button onClick={() => copiar(c.codigoIbutton!)} title="Copiar código" className="text-[var(--ink-subtle)] hover:text-[var(--ink-muted)]">
                            <Copy size={12} />
                          </button>
                        </span>
                      ) : (
                        <span className="text-[12px] italic text-[var(--ink-subtle)]">Sin llave</span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setModal({ modo: 'editar', conductor: c })}
                          title="Editar"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--primary-subtle)] hover:text-[var(--primary)]"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => setAEliminar(c)}
                          title="Eliminar"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--danger-subtle)] hover:text-[var(--danger)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {lista.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[var(--ink-subtle)]">
                      Ningún conductor coincide con la búsqueda o el filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="flex gap-2.5 rounded-lg border border-[var(--primary-subtle)] bg-[var(--primary-subtle)] p-3 text-[12px] leading-relaxed text-[var(--ink)]">
        <Info size={16} className="mt-0.5 flex-shrink-0 text-[var(--primary)]" />
        <div>
          <p className="mb-1 font-semibold">Cómo funciona la llave iButton</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>Un conductor <b>sin llave</b> se guarda, pero no se registra en Traccar.</li>
            <li>Al <b>asignar o cambiar la llave</b> (o el nombre), el conductor se crea o actualiza en Traccar.</li>
            <li>Al <b>quitar la llave</b>, se elimina de Traccar pero se conserva aquí.</li>
            <li>Administra los conductores solo desde este módulo: no los crees ni edites a mano en Traccar.</li>
          </ul>
        </div>
      </div>

      {modal && username && (
        <ConductorModal
          modo={modal.modo}
          conductor={modal.modo === 'editar' ? modal.conductor : undefined}
          codusuario={username}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            cargar();
          }}
        />
      )}

      <ConfirmDialog
        open={!!aEliminar}
        title="Eliminar conductor"
        message={
          aEliminar
            ? `Se eliminará a ${nombreCompleto(aEliminar)} de forma definitiva, de la base de datos y de Traccar. Esta acción no se puede deshacer.`
            : ''
        }
        onConfirm={confirmarEliminar}
        onCancel={() => setAEliminar(null)}
      />
    </div>
  );
}

const Vacio = () => <span className="text-[var(--ink-subtle)]">—</span>;

/* ------------------------------------------------------------------ */
/* Modal crear / editar                                                */
/* ------------------------------------------------------------------ */

function ConductorModal({
  modo,
  conductor,
  codusuario,
  onClose,
  onSaved,
}: {
  modo: 'crear' | 'editar';
  conductor?: ConductorTelemetria;
  codusuario: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ConductorTelemetriaInput>(
    conductor
      ? aInput(conductor)
      : { nombres: '', apellidos: '', dni: '', telefono: '', brevete: '', codusuario, codigoIbutton: '' },
  );
  const [tocado, setTocado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<{ campo?: 'codigoIbutton'; msg: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !guardando) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, guardando]);

  const set = (k: keyof ConductorTelemetriaInput) => (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value;
    if (k === 'codigoIbutton') v = normalizarIbutton(v).replace(/[^0-9A-F]/g, '').slice(0, 16);
    if (k === 'dni' || k === 'telefono') v = v.replace(/\D/g, '');
    setForm((f) => ({ ...f, [k]: v }));
    if (errorServidor?.campo === k || (!errorServidor?.campo && errorServidor)) setErrorServidor(null);
  };

  const errores = {
    nombres: !form.nombres.trim() ? 'Obligatorio' : '',
    apellidos: !form.apellidos.trim() ? 'Obligatorio' : '',
    codigoIbutton: !ibuttonValido(form.codigoIbutton)
      ? `Debe tener 16 caracteres hexadecimales (${form.codigoIbutton.length}/16)`
      : '',
  };
  const valido = !errores.nombres && !errores.apellidos && !errores.codigoIbutton;

  const teniaLlave = !!conductor?.codigoIbutton;
  const quitaLlave = modo === 'editar' && teniaLlave && form.codigoIbutton === '';
  const asignaLlave = modo === 'editar' && !teniaLlave && form.codigoIbutton !== '';
  const cambiaLlave = modo === 'editar' && teniaLlave && form.codigoIbutton !== '' && form.codigoIbutton !== conductor?.codigoIbutton;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setTocado(true);
    if (!valido || guardando) return;
    setGuardando(true);
    setErrorServidor(null);
    try {
      const r =
        modo === 'crear'
          ? await crearConductor(form)
          : await editarConductor(conductor!.codtaxi, form); // PUT: siempre el registro completo
      avisarResultado(r, modo === 'crear' ? 'Conductor creado correctamente.' : 'Conductor actualizado correctamente.');
      onSaved();
    } catch (err) {
      const status = err instanceof ConductorApiError ? err.status : 0;
      setErrorServidor({ campo: status === 409 ? 'codigoIbutton' : undefined, msg: errorMsg(err) });
    } finally {
      setGuardando(false);
    }
  };

  const errIbutton = (tocado || form.codigoIbutton.length > 0) && errores.codigoIbutton;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={() => !guardando && onClose()} aria-hidden />
      <form
        onSubmit={guardar}
        className="relative flex max-h-[92vh] w-full max-w-[520px] flex-col overflow-hidden rounded-lg bg-[var(--bg-surface)] shadow-lg"
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <div>
            <h3 className="tv-card__title">{modo === 'crear' ? 'Nuevo conductor' : 'Editar conductor'}</h3>
            <p className="tv-card__sub">
              {modo === 'crear' ? 'Conductor de telemetría con llave iButton' : `Cód. ${conductor?.codtaxi} · ${nombreCompleto(conductor!)}`}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={guardando} className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]">
            <X size={18} />
          </button>
        </header>

        <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4">
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-muted)]">
              <IdCard size={13} /> Datos personales
            </legend>
            <Campo label="Nombres" requerido error={tocado ? errores.nombres : ''}>
              <input value={form.nombres} onChange={set('nombres')} maxLength={80} autoFocus className={inputCls(tocado && !!errores.nombres)} placeholder="Luis Alexander" />
            </Campo>
            <Campo label="Apellidos" requerido error={tocado ? errores.apellidos : ''}>
              <input value={form.apellidos} onChange={set('apellidos')} maxLength={80} className={inputCls(tocado && !!errores.apellidos)} placeholder="Castrejón" />
            </Campo>
            <Campo label="DNI">
              <input value={form.dni} onChange={set('dni')} inputMode="numeric" maxLength={12} className={inputCls(false)} placeholder="12345678" />
            </Campo>
            <Campo label="Teléfono">
              <input value={form.telefono} onChange={set('telefono')} inputMode="tel" maxLength={15} className={inputCls(false)} placeholder="999999999" />
            </Campo>
            <Campo label="Brevete" className="sm:col-span-2">
              <input value={form.brevete} onChange={(e) => setForm((f) => ({ ...f, brevete: e.target.value.toUpperCase() }))} maxLength={20} className={inputCls(false)} placeholder="Q12345678" />
            </Campo>
          </fieldset>

          <fieldset className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-3">
            <legend className="flex items-center gap-1.5 px-1 text-[12px] font-medium text-[var(--ink-muted)]">
              <KeyRound size={13} /> Llave iButton
            </legend>
            <Campo
              label="Código iButton"
              error={errIbutton ? errores.codigoIbutton : errorServidor?.campo === 'codigoIbutton' ? errorServidor.msg : ''}
              ayuda="Opcional. 16 caracteres hexadecimales (0-9, A-F). Se ignoran los espacios."
            >
              <div className="flex gap-2">
                <input
                  value={formatearIbutton(form.codigoIbutton)}
                  onChange={set('codigoIbutton')}
                  spellCheck={false}
                  autoComplete="off"
                  className={`${inputCls(!!errIbutton || errorServidor?.campo === 'codigoIbutton')} tv-num`}
                  placeholder="012B C5FB 0000 0089"
                />
                {form.codigoIbutton && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, codigoIbutton: '' }))}
                    className="flex-shrink-0 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
                  >
                    Quitar llave
                  </button>
                )}
              </div>
            </Campo>
            <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-snug text-[var(--ink-muted)]">
              <Info size={13} className="mt-0.5 flex-shrink-0 text-[var(--ink-subtle)]" />
              {quitaLlave
                ? 'Al quitar la llave, el conductor se eliminará de Traccar, pero seguirá registrado aquí.'
                : asignaLlave
                  ? 'Al asignar la llave, el conductor se creará en Traccar.'
                  : cambiaLlave
                    ? 'La llave nueva se actualizará en Traccar.'
                    : form.codigoIbutton
                      ? 'Con llave, el conductor se registra en Traccar para identificarlo en las unidades.'
                      : 'Sin llave, el conductor se guarda pero no se registra en Traccar.'}
            </p>
          </fieldset>

          {errorServidor && !errorServidor.campo && (
            <div className="flex items-start gap-2 rounded-md border border-[var(--danger-subtle)] bg-[var(--danger-subtle)] px-3 py-2 text-[13px] text-[var(--danger)]">
              <CircleAlert size={15} className="mt-0.5 flex-shrink-0" />
              {errorServidor.msg}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--bg-subtle)] px-5 py-3">
          <button type="button" onClick={onClose} disabled={guardando} className="tv-btn tv-btn--ghost">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando || (tocado && !valido)}
            className="tv-btn tv-btn--primary disabled:pointer-events-none disabled:opacity-50"
          >
            {guardando && <Loader2 size={15} className="animate-spin" />}
            {modo === 'crear' ? 'Crear conductor' : 'Guardar cambios'}
          </button>
        </footer>
      </form>
    </div>
  );
}

export const inputCls = (err: boolean) =>
  `h-9 w-full rounded-md border bg-[var(--bg-surface)] px-3 text-[13px] text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--ink-subtle)] focus:ring-2 ${
    err ? 'border-[var(--danger)] focus:border-[var(--danger)] focus:ring-[var(--danger-subtle)]' : 'border-[var(--border)] focus:border-[var(--primary)] focus:ring-[var(--primary-subtle)]'
  }`;

export function Campo({
  label,
  requerido,
  error,
  ayuda,
  className = '',
  children,
}: {
  label: string;
  requerido?: boolean;
  error?: string;
  ayuda?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="text-[12px] font-semibold text-[var(--ink)]">
        {label} {requerido && <span className="text-[var(--danger)]">*</span>}
      </span>
      {children}
      {error ? (
        <span className="text-[12px] font-medium text-[var(--danger)]">{error}</span>
      ) : ayuda ? (
        <span className="text-[12px] text-[var(--ink-subtle)]">{ayuda}</span>
      ) : null}
    </label>
  );
}
