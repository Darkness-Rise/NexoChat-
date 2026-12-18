import { useState, type FormEvent } from 'react';
import { KeyRound, Loader2, Plus, Server, X } from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import { createServer, joinServerByInviteCode } from '../services/nexoService';
import type {
  ServerChannelRow,
  ServerMembership,
  UserProfileRow,
} from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';

interface ServerModalProps {
  profile: UserProfileRow;
  onServerCreated: (
    membership: ServerMembership,
    defaultChannel: ServerChannelRow
  ) => void;
  onServerJoined: (membership: ServerMembership) => void;
  onClose: () => void;
}

type ModalTab = 'create' | 'join';

function getServerInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'SV';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function ServerModal({
  profile,
  onServerCreated,
  onServerJoined,
  onClose,
}: ServerModalProps) {
  const [tab, setTab] = useState<ModalTab>('create');

  // Create form
  const [name, setName] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [iconFailed, setIconFailed] = useState(false);

  // Join form
  const [inviteCode, setInviteCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  const handleTabSwitch = (next: ModalTab) => {
    setTab(next);
    setError(null);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError({
        title: 'Nombre demasiado corto',
        message: 'El nombre del servidor debe tener al menos 2 caracteres.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const result = await createServer({
        name,
        iconUrl,
        ownerId: profile.uid,
      });
      onServerCreated(result.membership, result.defaultChannel);
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo crear el servidor'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!inviteCode.trim()) {
      setError({
        title: 'Código requerido',
        message: 'Escribe el código de invitación del servidor al que te quieres unir.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const membership = await joinServerByInviteCode({
        inviteCode,
        userId: profile.uid,
      });
      onServerJoined(membership);
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo unir al servidor'));
    } finally {
      setSubmitting(false);
    }
  };

  const cleanIcon = iconUrl.trim();
  const { src: resolvedIconSrc, markFailed: markResolvedIconFailed } =
    useResolvedMediaUrl(cleanIcon);
  const showPreviewImage = Boolean(resolvedIconSrc && !iconFailed);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Servidores"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Servidores de NexoChat
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Crea un nuevo servidor o únete usando un código de invitación.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Two-option segmented switch */}
        <div className="mt-4 flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => handleTabSwitch('create')}
            className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'create'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Crear servidor
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('join')}
            className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'join'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Unirse con invitación
          </button>
        </div>

        <ErrorBanner error={error} onDismiss={() => setError(null)} className="mt-4" />

        {tab === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
            <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              {showPreviewImage ? (
                <img
                  src={resolvedIconSrc!}
                  alt="Vista previa del icono"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    markResolvedIconFailed();
                    setIconFailed(true);
                  }}
                  className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600 font-display text-sm font-bold text-white">
                  {getServerInitials(name)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {name.trim() || 'Tu nuevo servidor'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Se creará automáticamente el canal #general y un código de invitación.
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="server-name-input"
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
                  id="server-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Estudio Nexo, Amigos, Squad"
                  maxLength={64}
                  required
                  autoFocus
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="server-icon-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                URL del icono (opcional)
              </label>
              <input
                id="server-icon-input"
                type="url"
                value={iconUrl}
                onChange={(e) => {
                  setIconUrl(e.target.value);
                  setIconFailed(false);
                }}
                placeholder="https://ejemplo.com/icono.png"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || name.trim().length < 2}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>{submitting ? 'Creando...' : 'Crear servidor'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="invite-code-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Código de invitación
              </label>
              <div className="relative mt-1.5 flex items-center">
                <KeyRound className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
                <input
                  id="invite-code-input"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Ej. NX4K9M2P"
                  maxLength={24}
                  required
                  autoFocus
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Pide el código de invitación al dueño o miembro del servidor.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || !inviteCode.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Uniéndose...' : 'Unirse al servidor'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
