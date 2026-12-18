import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Loader2,
  MessageCircle,
  Pencil,
  Shield,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import {
  acceptFriendRequest,
  deleteFriendshipRow,
  findExistingFriendshipBetween,
  getActiveUserNote,
  getProfileByUid,
  getServerMemberRole,
  isSocialRowActive,
  sendFriendRequest,
  stripAvatarCacheBust,
} from '../services/nexoService';
import type {
  FriendshipEntry,
  ServerRole,
  SocialRow,
  UserProfileRow,
} from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';
import { ProfileAvatarViewerModal } from './ProfileAvatarViewerModal';
import { NoteEditorModal } from './SocialModals';

export interface UserProfileCardModalProps {
  currentUser: UserProfileRow;
  targetUser: UserProfileRow;
  initialFriendship?: FriendshipEntry | null;
  activeNote?: SocialRow | null;
  onNoteUpdated?: (note: SocialRow | null) => void;
  serverContext?: {
    serverId: string;
    serverName: string;
    ownerId?: string;
    initialRole?: ServerRole | string;
  } | null;
  onOpenDm?: (user: UserProfileRow) => void;
  onEditProfile?: () => void;
  onFriendshipUpdated?: () => void;
  onClose: () => void;
}

function getInitials(label: string): string {
  const clean = label.replace(/^@/, '').trim();
  if (!clean) return 'NX';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getRoleMeta(role: string): { label: string; toneClass: string } {
  switch (role) {
    case 'owner':
      return {
        label: 'Propietario',
        toneClass:
          'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300',
      };
    case 'admin':
      return {
        label: 'Administrador',
        toneClass:
          'border-blue-300/70 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300',
      };
    case 'moderator':
      return {
        label: 'Moderador',
        toneClass:
          'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300',
      };
    default:
      return {
        label: 'Miembro',
        toneClass:
          'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
      };
  }
}

function formatJoinDate(isoString?: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function UserProfileCardModal({
  currentUser,
  targetUser: initialTargetUser,
  initialFriendship,
  activeNote: initialActiveNote,
  onNoteUpdated,
  serverContext,
  onOpenDm,
  onEditProfile,
  onFriendshipUpdated,
  onClose,
}: UserProfileCardModalProps) {
  const isSelf = currentUser.uid === initialTargetUser.uid;

  const [user, setUser] = useState<UserProfileRow>(initialTargetUser);
  const [friendshipRelation, setFriendshipRelation] =
    useState<FriendshipEntry | null>(initialFriendship ?? null);
  const [relationshipLoaded, setRelationshipLoaded] = useState(
    Boolean(initialFriendship !== undefined || isSelf)
  );

  const [serverRole, setServerRole] = useState<ServerRole | string | null>(
    serverContext?.initialRole ??
      (serverContext?.ownerId === initialTargetUser.uid ? 'owner' : null)
  );

  const [userNote, setUserNote] = useState<SocialRow | null>(
    initialActiveNote && isSocialRowActive(initialActiveNote)
      ? initialActiveNote
      : null
  );
  const [editingNote, setEditingNote] = useState(false);
  const [viewingAvatar, setViewingAvatar] = useState(false);

  const [copiedHandle, setCopiedHandle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const {
    src: resolvedAvatarSrc,
    markFailed: markAvatarFailed,
  } = useResolvedMediaUrl(user.avatarUrl);

  // Sync user state immediately when currentUser or initialTargetUser changes
  useEffect(() => {
    setUser(isSelf ? currentUser : initialTargetUser);
  }, [isSelf, currentUser, initialTargetUser]);

  // Sync note prop when provided
  useEffect(() => {
    if (initialActiveNote !== undefined) {
      setUserNote(
        initialActiveNote && isSocialRowActive(initialActiveNote)
          ? initialActiveNote
          : null
      );
    }
  }, [initialActiveNote]);

  // Close on ESC (unless note sub-modal or avatar viewer is open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingNote && !viewingAvatar) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, editingNote, viewingAvatar]);

  // Refresh profile from @Usuarios and active 24h note from social
  useEffect(() => {
    let cancelled = false;
    getProfileByUid(initialTargetUser.uid)
      .then((fresh) => {
        if (!cancelled && fresh) {
          setUser((prev) => {
            const prevAvatar = prev.avatarUrl?.trim() || '';
            const freshAvatar = fresh.avatarUrl?.trim() || '';
            const preserveLocalCacheBust =
              isSelf &&
              Boolean(prevAvatar) &&
              stripAvatarCacheBust(prevAvatar) === stripAvatarCacheBust(freshAvatar);
            return preserveLocalCacheBust
              ? { ...fresh, avatarUrl: prevAvatar }
              : fresh;
          });
        }
      })
      .catch(() => {});

    getActiveUserNote(initialTargetUser.uid)
      .then((note) => {
        if (!cancelled) {
          setUserNote(note && isSocialRowActive(note) ? note : null);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [initialTargetUser.uid, isSelf]);

  // Check relationship if not provided
  useEffect(() => {
    if (isSelf || initialFriendship !== undefined) {
      setRelationshipLoaded(true);
      return;
    }

    let cancelled = false;
    findExistingFriendshipBetween(currentUser.uid, initialTargetUser.uid)
      .then((row) => {
        if (cancelled) return;
        if (!row) {
          setFriendshipRelation(null);
        } else {
          setFriendshipRelation({
            friendship: row,
            peer: initialTargetUser,
            direction: row.senderId === currentUser.uid ? 'outgoing' : 'incoming',
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRelationshipLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser.uid, initialTargetUser, initialFriendship, isSelf]);

  // Query server role if opened in a server context and role is unknown
  useEffect(() => {
    if (!serverContext?.serverId || isSelf) return;
    if (serverContext.ownerId === initialTargetUser.uid) {
      setServerRole('owner');
      return;
    }
    if (serverRole) return;

    let cancelled = false;
    getServerMemberRole(serverContext.serverId, initialTargetUser.uid)
      .then((role) => {
        if (!cancelled && role) {
          setServerRole(role);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [serverContext, initialTargetUser.uid, serverRole, isSelf]);

  const handleCopyUsername = async () => {
    try {
      await navigator.clipboard.writeText(`@${user.username}`);
      setCopiedHandle(true);
      window.setTimeout(() => setCopiedHandle(false), 2000);
    } catch {
      setCopiedHandle(false);
    }
  };

  const handleSendRequest = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const created = await sendFriendRequest(currentUser.uid, user);
      setFriendshipRelation(created);
      setActionNotice(`Solicitud enviada a @${user.username}.`);
      onFriendshipUpdated?.();
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo enviar la solicitud'));
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (busy || !friendshipRelation) return;
    setBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const updated = await acceptFriendRequest(
        friendshipRelation.friendship.$id
      );
      setFriendshipRelation({
        ...friendshipRelation,
        friendship: updated,
      });
      setActionNotice(`¡Ahora eres amigo de @${user.username}!`);
      onFriendshipUpdated?.();
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo aceptar la solicitud'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrCancel = async () => {
    if (busy || !friendshipRelation) return;
    setBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      await deleteFriendshipRow(friendshipRelation.friendship.$id);
      setFriendshipRelation(null);
      setActionNotice('Amistad o solicitud eliminada.');
      onFriendshipUpdated?.();
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo actualizar la relación'));
    } finally {
      setBusy(false);
    }
  };

  const hasPhoto = Boolean(resolvedAvatarSrc);
  const bioText = user.bio?.trim();
  const joinDate = formatJoinDate(user.$createdAt);
  const roleInfo = serverRole ? getRoleMeta(serverRole) : null;
  const visibleNote =
    userNote && isSocialRowActive(userNote) && userNote.content?.trim()
      ? userNote
      : null;

  const { src: resolvedBannerSrc, markFailed: markBannerFailed } = useResolvedMediaUrl(user.bannerUrl);
  const [viewingBanner, setViewingBanner] = useState(false);
  const cleanBannerUrl = user.bannerUrl?.trim() || null;
  const showBannerImage = Boolean(resolvedBannerSrc);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Perfil de ${user.displayName || user.username}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 overflow-y-auto backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-md min-w-0 my-auto rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all dark:border-slate-800 dark:bg-[#111827] max-h-[88dvh] overflow-y-auto [-webkit-overflow-scrolling:touch] nexo-scroll flex flex-col overscroll-contain">
        {/* Discord-style Top Banner */}
        <div
          onClick={() => {
            if (cleanBannerUrl) setViewingBanner(true);
          }}
          title={cleanBannerUrl ? 'Toca para ver el banner en tamaño grande' : undefined}
          className={`relative h-24 sm:h-28 w-full rounded-t-2xl overflow-hidden shrink-0 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 dark:from-blue-700 dark:via-indigo-800 dark:to-slate-900 ${
            cleanBannerUrl ? 'cursor-pointer' : ''
          }`}
        >
          {showBannerImage ? (
            <img
              src={resolvedBannerSrc!}
              alt={`Banner de ${user.displayName || user.username}`}
              referrerPolicy="no-referrer"
              onError={markBannerFailed}
              className="h-full w-full object-cover"
            />
          ) : null}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Cerrar perfil"
            className="absolute right-3.5 top-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-xs transition-colors hover:bg-black/60 focus:outline-none"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="px-4 pb-6 sm:px-6 min-w-0">
          {/* Overlapping Large Circular Avatar */}
          <div className="relative -mt-12 sm:-mt-14 flex items-end justify-between gap-2 min-w-0">
            <div className="relative shrink-0">
              {hasPhoto ? (
                <button
                  type="button"
                  onClick={() => setViewingAvatar(true)}
                  aria-label={`Ver foto de perfil de ${user.displayName || user.username}`}
                  title="Ver foto en grande"
                  className="group relative block rounded-full cursor-pointer focus:outline-none"
                >
                  <img
                    src={resolvedAvatarSrc!}
                    alt={`Avatar de ${user.displayName || user.username}`}
                    referrerPolicy="no-referrer"
                    onError={markAvatarFailed}
                    className="h-20 w-20 sm:h-22 sm:w-22 rounded-full border-4 border-white bg-slate-100 object-cover shadow-md transition-transform duration-150 group-hover:scale-[1.03] dark:border-[#111827] dark:bg-slate-800"
                  />
                </button>
              ) : (
                <div
                  aria-label={`Iniciales de ${user.displayName || user.username}`}
                  className="flex h-20 w-20 sm:h-22 sm:w-22 items-center justify-center rounded-full border-4 border-white bg-blue-600 font-display text-2xl font-bold text-white shadow-md select-none dark:border-[#111827]"
                >
                  {getInitials(user.displayName || user.username)}
                </div>
              )}
            </div>

            {/* Quick Relationship Badge in Header */}
            <div className="shrink-0 flex items-center gap-1.5 min-w-0">
              {friendshipRelation?.friendship.status === 'accepted' && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <UserCheck className="h-3 w-3 shrink-0" />
                  <span className="truncate">Amigos</span>
                </span>
              )}
              {isSelf && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                  <span className="truncate">Tu perfil</span>
                </span>
              )}
            </div>
          </div>

          {/* Name & Handle */}
          <div className="mt-3 min-w-0">
            <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {user.displayName || user.username}
            </h2>

            <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
              <span className="font-mono text-sm text-blue-600 dark:text-blue-400 truncate">
                @{user.username}
              </span>
              <button
                type="button"
                onClick={handleCopyUsername}
                title="Copiar @usuario"
                aria-label="Copiar @usuario"
                className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                {copiedHandle ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Server Role Badge (if opened in server context) */}
          {serverContext && roleInfo && (
            <div className="mt-3 flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold max-w-full min-w-0 ${roleInfo.toneClass}`}
              >
                {serverRole === 'owner' ? (
                  <Crown className="h-3.5 w-3.5 shrink-0" />
                ) : serverRole === 'admin' || serverRole === 'moderator' ? (
                  <Shield className="h-3.5 w-3.5 shrink-0" />
                ) : null}
                <span className="truncate">
                  {roleInfo.label} en {serverContext.serverName}
                </span>
              </span>
            </div>
          )}

          {/* Discord-style 24h Note */}
          {(visibleNote || isSelf) && (
            <div className="mt-3 min-w-0">
              {visibleNote ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B1120] min-w-0">
                  <div className="flex min-w-0 items-start gap-2">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 break-words">
                      {visibleNote.content}
                    </p>
                  </div>
                  {isSelf && (
                    <button
                      type="button"
                      onClick={() => setEditingNote(true)}
                      aria-label="Editar nota"
                      className="shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                    >
                      Editar
                    </button>
                  )}
                </div>
              ) : (
                isSelf && (
                  <button
                    type="button"
                    onClick={() => setEditingNote(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-blue-500 dark:hover:text-blue-400"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                    <span>Agregar nota de 24h</span>
                  </button>
                )
              )}
            </div>
          )}

          {/* Error / Success Feedback */}
          {error && (
            <div className="mt-4 min-w-0">
              <ErrorBanner error={error} onDismiss={() => setError(null)} />
            </div>
          )}

          {actionNotice && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{actionNotice}</span>
            </div>
          )}

          <div className="my-4 h-px bg-slate-200 dark:bg-slate-800" />

          {/* ACERCA DE MÍ / INFO */}
          <div className="min-w-0">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Acerca de mí
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300 break-words whitespace-pre-wrap">
              {bioText || 'Este usuario aún no ha agregado una biografía.'}
            </p>
          </div>

          {/* Additional details: Member since */}
          {joinDate && (
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Miembro desde {joinDate}</span>
            </div>
          )}

          <div className="my-5 h-px bg-slate-200 dark:bg-slate-800" />

          {/* Dynamic Relationship Actions */}
          <div className="space-y-2 min-w-0">
            {!relationshipLoaded ? (
              <div className="flex h-10 items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
              </div>
            ) : isSelf ? (
              /* Case 1: My own profile */
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditProfile?.();
                }}
                className="w-full min-w-0 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 py-2.5 px-4 text-sm font-semibold text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white transition-colors"
              >
                <Pencil className="h-4 w-4 shrink-0" />
                <span className="truncate">Editar perfil</span>
              </button>
            ) : friendshipRelation?.friendship.status === 'accepted' ? (
              /* Case 2: Already friends */
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDm?.(user);
                  }}
                  className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 px-4 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition-colors"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span className="truncate">Enviar mensaje</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeleteOrCancel}
                  disabled={busy}
                  title="Eliminar de amigos"
                  aria-label="Eliminar amigo"
                  className="shrink-0 rounded-xl border border-slate-300 bg-white py-2.5 px-3 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <UserMinus className="h-4 w-4 shrink-0" />
                  )}
                </button>
              </div>
            ) : friendshipRelation?.friendship.status === 'pending' ? (
              friendshipRelation.direction === 'incoming' ? (
                /* Case 3: Incoming friend request */
                <div className="space-y-2 min-w-0">
                  <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 font-medium min-w-0">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Te ha enviado una solicitud de amistad</span>
                  </p>
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={handleAcceptRequest}
                      disabled={busy}
                      className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 px-4 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      ) : (
                        <Check className="h-4 w-4 shrink-0" />
                      )}
                      <span className="truncate">Aceptar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteOrCancel}
                      disabled={busy}
                      className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2.5 px-4 text-sm font-semibold text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors disabled:opacity-50"
                    >
                      <X className="h-4 w-4 shrink-0" />
                      <span className="truncate">Rechazar</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Case 4: Outgoing friend request */
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/40 space-y-2.5 min-w-0">
                  <p className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300 font-medium min-w-0">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Solicitud de amistad enviada (pendiente)</span>
                  </p>
                  <button
                    type="button"
                    onClick={handleDeleteOrCancel}
                    disabled={busy}
                    className="w-full min-w-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white py-1.5 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    ) : (
                      <X className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="truncate">Cancelar solicitud</span>
                  </button>
                </div>
              )
            ) : friendshipRelation?.friendship.status === 'blocked' ? (
              <p className="text-center text-xs text-red-600 dark:text-red-400 font-medium break-words">
                No disponible para solicitudes.
              </p>
            ) : (
              /* Case 5: Not friends yet */
              <button
                type="button"
                onClick={handleSendRequest}
                disabled={busy}
                className="w-full min-w-0 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 px-4 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition-colors disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <UserPlus className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate">Agregar amigo</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {editingNote && isSelf && (
        <NoteEditorModal
          userId={currentUser.uid}
          existingNote={visibleNote}
          onSaved={(saved) => {
            setUserNote(saved);
            onNoteUpdated?.(saved);
          }}
          onClose={() => setEditingNote(false)}
        />
      )}

      {viewingAvatar && hasPhoto && user.avatarUrl?.trim() && (
        <ProfileAvatarViewerModal
          imageUrl={user.avatarUrl}
          displayName={user.displayName || user.username}
          username={user.username}
          onClose={() => setViewingAvatar(false)}
        />
      )}

      {viewingBanner && cleanBannerUrl && (
        <ProfileAvatarViewerModal
          imageUrl={cleanBannerUrl}
          displayName={user.displayName || user.username}
          username={user.username}
          subtitle="Banner del usuario"
          onClose={() => setViewingBanner(false)}
        />
      )}
    </div>
  );
}
