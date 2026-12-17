import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import {
  findUserByExactUsername,
  normalizeUsername,
  sendFriendRequest,
  validateUsernameFormat,
} from '../services/nexoService';
import type { FriendshipEntry, UserProfileRow } from '../types/nexochat';
import { UserAvatar } from './BrandMark';
import { ErrorBanner } from './ErrorBanner';

interface AddContactModalProps {
  myProfile: UserProfileRow;
  existingFriendships: FriendshipEntry[];
  onRequestSent: (entry: FriendshipEntry) => void;
  onGoToPending?: () => void;
  onOpenDm?: (peer: UserProfileRow) => void;
  onClose: () => void;
}

export function AddContactModal({
  myProfile,
  existingFriendships,
  onRequestSent,
  onGoToPending,
  onOpenDm,
  onClose,
}: AddContactModalProps) {
  const [usernameInput, setUsernameInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [sending, setSending] = useState(false);
  const [foundUser, setFoundUser] = useState<UserProfileRow | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotFoundMsg(null);
    setSentNotice(null);
    setFoundUser(null);

    const validation = validateUsernameFormat(usernameInput);
    if (!validation.valid) {
      setNotFoundMsg(validation.error || 'Ingresa un @usuario válido.');
      return;
    }

    if (validation.clean === normalizeUsername(myProfile.username)) {
      setNotFoundMsg(
        'Ese es tu propio @usuario. Ingresa el de la persona a la que quieres enviar solicitud.'
      );
      return;
    }

    setSearching(true);
    try {
      const match = await findUserByExactUsername(validation.clean);
      if (!match) {
        setNotFoundMsg(
          `No existe ninguna cuenta con el usuario exacto @${validation.clean}. Verifica cómo se escribe.`
        );
      } else {
        setFoundUser(match);
      }
    } catch (err) {
      setError(
        formatAppwriteError(err, 'No se pudo buscar el @usuario en @Usuarios')
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async () => {
    if (!foundUser || sending) return;
    setSending(true);
    setError(null);
    setSentNotice(null);
    try {
      const createdEntry = await sendFriendRequest(myProfile.uid, foundUser);
      onRequestSent(createdEntry);
      setSentNotice(
        `Solicitud enviada a @${foundUser.username}. Podrán chatear en privado cuando la acepte.`
      );
    } catch (err) {
      setError(
        formatAppwriteError(err, 'No se pudo enviar la solicitud de amistad')
      );
    } finally {
      setSending(false);
    }
  };

  const existingRelation = foundUser
    ? existingFriendships.find((f) => f.peer.uid === foundUser.uid) ?? null
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Añadir amigo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Añadir amigo
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Busca a alguien por su <span className="font-mono">@usuario</span>{' '}
              exacto para enviarle una solicitud de amistad.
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

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Solo podrás abrir un chat privado cuando la otra persona acepte tu
            solicitud en Amistades.
          </span>
        </div>

        <ErrorBanner
          error={error}
          onDismiss={() => setError(null)}
          className="mt-4"
        />

        <form onSubmit={handleSearch} className="mt-5">
          <label
            htmlFor="exact-username-input"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            @usuario exacto
          </label>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="relative flex flex-1 items-center">
              <span className="pointer-events-none absolute left-3.5 font-mono text-sm font-medium text-slate-500 dark:text-slate-400">
                @
              </span>
              <input
                id="exact-username-input"
                type="text"
                value={usernameInput}
                onChange={(e) => {
                  setUsernameInput(e.target.value.replace(/^@+/, ''));
                  setNotFoundMsg(null);
                  setSentNotice(null);
                }}
                placeholder="ejemplo.usuario"
                autoFocus
                required
                className="w-full appearance-none rounded-lg border border-slate-300 bg-slate-100 py-2.5 pl-8 pr-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
              />
            </div>

            <button
              type="submit"
              disabled={searching || !usernameInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-800 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              {searching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span>Buscar</span>
            </button>
          </div>
        </form>

        {notFoundMsg && (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
            {notFoundMsg}
          </p>
        )}

        {sentNotice && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{sentNotice}</span>
          </div>
        )}

        {foundUser && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-3">
              <UserAvatar
                name={foundUser.displayName || foundUser.username}
                avatarUrl={foundUser.avatarUrl}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                  {foundUser.displayName || foundUser.username}
                </p>
                <p className="truncate font-mono text-xs text-blue-600 dark:text-blue-400">
                  @{foundUser.username}
                </p>
                {foundUser.bio?.trim() && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {foundUser.bio}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {existingRelation?.friendship.status === 'accepted' ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Ya son amigos</span>
                  </span>
                  {onOpenDm && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenDm(foundUser);
                        onClose();
                      }}
                      className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Abrir chat privado
                    </button>
                  )}
                </>
              ) : existingRelation?.friendship.status === 'pending' ? (
                existingRelation.direction === 'outgoing' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Solicitud enviada (pendiente)</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onGoToPending?.();
                      onClose();
                    }}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Ver en Pendientes para aceptar
                  </button>
                )
              ) : existingRelation?.friendship.status === 'blocked' ? (
                <span className="text-xs font-medium text-red-600 dark:text-red-400">
                  No disponible para solicitudes.
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleSendRequest}
                  disabled={sending}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  {sending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  <span>{sending ? 'Enviando...' : 'Agregar amigo'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
