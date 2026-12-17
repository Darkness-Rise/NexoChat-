import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import {
  checkInviteCodeAvailability,
  deleteServer,
  generateRandomInviteCode,
  normalizeInviteCode,
  updateServerSettings,
  validateInviteCodeFormat,
} from '../services/nexoService';
import type { ServerRow } from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';

interface ServerSettingsModalProps {
  server: ServerRow;
  onUpdated: (updated: ServerRow) => void;
  onDeleted: (serverId: string) => void;
  onClose: () => void;
}

type CodeAvailabilityState =
  | 'unchanged'
  | 'invalid'
  | 'checking'
  | 'available'
  | 'taken'
  | 'error';

export function ServerSettingsModal({
  server,
  onUpdated,
  onDeleted,
  onClose,
}: ServerSettingsModalProps) {
  const [name, setName] = useState(server.name);
  const [inviteCode, setInviteCode] = useState(server.inviteCode);
  const [codeStatus, setCodeStatus] = useState<CodeAvailabilityState>('unchanged');
  const [codeFormatError, setCodeFormatError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  const originalCode = normalizeInviteCode(server.inviteCode || '');

  useEffect(() => {
    const clean = normalizeInviteCode(inviteCode);
    if (clean === originalCode) {
      setCodeStatus('unchanged');
      setCodeFormatError(null);
      return;
    }

    const validation = validateInviteCodeFormat(clean);
    if (!validation.valid) {
      setCodeStatus('invalid');
      setCodeFormatError(validation.error || 'Código no válido.');
      return;
    }

    setCodeFormatError(null);
    setCodeStatus('checking');

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkInviteCodeAvailability(clean, server.$id);
        if (cancelled) return;
        setCodeStatus(res.available ? 'available' : 'taken');
      } catch {
        if (!cancelled) {
          setCodeStatus('error');
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inviteCode, originalCode, server.$id]);

  const handleGenerateCode = () => {
    setInviteCode(generateRandomInviteCode());
    setError(null);
  };

  const hasChanges =
    name.trim() !== server.name.trim() ||
    normalizeInviteCode(inviteCode) !== originalCode;

  const canSave =
    !saving &&
    !deleting &&
    hasChanges &&
    name.trim().length >= 2 &&
    codeStatus !== 'invalid' &&
    codeStatus !== 'checking' &&
    codeStatus !== 'taken';

  const handleSaveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError(null);
    try {
      const updated = await updateServerSettings({
        serverId: server.$id,
        name,
        inviteCode,
      });
      onUpdated(updated);
    } catch (err) {
      setError(
        formatAppwriteError(err, 'No se pudieron guardar los ajustes del servidor')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleting || saving) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteServer(server.$id);
      onDeleted(server.$id);
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo borrar el servidor'));
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes del servidor"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-bold text-slate-900 dark:text-white">
              Ajustes del servidor
            </h2>
            <p className="mt-1 truncate text-sm text-slate-600 dark:text-slate-400">
              Administra el nombre, código de invitación o elimina{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {server.name}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving || deleting}
            aria-label="Cerrar modal"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ErrorBanner error={error} onDismiss={() => setError(null)} className="mt-4" />

        <form onSubmit={handleSaveSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="edit-server-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Nombre del servidor
              </label>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {name.length}/64
              </span>
            </div>
            <div className="relative mt-1.5 flex items-center">
              <Server className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <input
                id="edit-server-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={64}
                required
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="edit-server-invite"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Código de invitación
              </label>
              <button
                type="button"
                onClick={handleGenerateCode}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Generar nuevo</span>
              </button>
            </div>
            <div className="relative mt-1.5 flex items-center">
              <KeyRound className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <input
                id="edit-server-invite"
                type="text"
                value={inviteCode}
                onChange={(e) =>
                  setInviteCode(e.target.value.toUpperCase().replace(/\s+/g, ''))
                }
                maxLength={24}
                required
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
              />
            </div>

            <div className="mt-1.5 min-h-[18px] text-xs">
              {codeStatus === 'unchanged' && (
                <span className="text-slate-500 dark:text-slate-400">
                  Código actual del servidor. Puedes personalizarlo con letras o números.
                </span>
              )}
              {codeStatus === 'invalid' && (
                <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{codeFormatError}</span>
                </span>
              )}
              {codeStatus === 'checking' && (
                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>Comprobando disponibilidad...</span>
                </span>
              )}
              {codeStatus === 'available' && (
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Código disponible</span>
                </span>
              )}
              {codeStatus === 'taken' && (
                <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Este código ya está siendo usado por otro servidor.</span>
                </span>
              )}
              {codeStatus === 'error' && (
                <span className="text-amber-600 dark:text-amber-400">
                  No se pudo validar en tiempo real; se verificará al guardar.
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving || deleting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
            </button>
          </div>
        </form>

        {/* Delete Server Section */}
        <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/50 dark:bg-red-950/30">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-red-900 dark:text-red-200">
                  Borrar servidor
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-red-700 dark:text-red-300/90">
                  Se eliminará permanentemente el servidor junto con sus canales y miembros.
                </p>
              </div>
            </div>

            {!confirmingDelete ? (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={saving || deleting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Borrar servidor</span>
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 border-t border-red-200/80 pt-3 dark:border-red-900/50">
                <p className="text-xs font-medium text-red-900 dark:text-red-200">
                  ¿Seguro que quieres borrar &ldquo;{server.name}&rdquo;? Esta acción no se puede deshacer.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleting}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    No, conservar
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteConfirm}
                    disabled={deleting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {deleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>{deleting ? 'Borrando...' : 'Sí, borrar servidor'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
