import { useEffect, useState } from 'react';
import { Clock, MessageCircle, Sparkles, User, X } from 'lucide-react';
import type { SocialRow, UserProfileRow } from '../types/nexochat';
import { UserAvatar } from './BrandMark';

interface FriendNoteViewerModalProps {
  user: UserProfileRow;
  note: SocialRow;
  onOpenDm: (user: UserProfileRow) => void;
  onOpenProfile: (user: UserProfileRow) => void;
  onClose: () => void;
}

function formatNoteTimeLeft(expiresAtIso?: string): string {
  if (!expiresAtIso) return 'Válida por 24h';
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (diffMs <= 0) return 'Expirada';
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMin = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (diffHours > 0) {
    return `Expira en ${diffHours} h ${diffMin > 0 ? `${diffMin} m` : ''}`;
  }
  return `Expira en ${Math.max(1, diffMin)} min`;
}

export function FriendNoteViewerModal({
  user,
  note,
  onOpenDm,
  onOpenProfile,
  onClose,
}: FriendNoteViewerModalProps) {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const label = user.displayName || user.username;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Nota de ${label}`}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs transition-opacity duration-150 ${
        entered ? 'opacity-100' : 'opacity-0'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`theme-panel-surface theme-border w-full max-w-sm rounded-2xl border p-5 shadow-2xl text-slate-900 dark:text-slate-100 space-y-4 transition-transform duration-150 ${
          entered ? 'scale-100' : 'scale-95'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Friend Avatar, Names and Close */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-11 w-11 shrink-0">
              <UserAvatar
                name={label}
                avatarUrl={user.avatarUrl}
                size="fill"
                rounded="full"
              />
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-display text-sm font-bold text-white">
                {label}
              </h3>
              <p className="truncate font-mono text-xs text-slate-400">
                @{user.username}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar nota"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-white transition-colors focus:outline-none"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Note Content Bubble */}
        <div className="nexo-accent-tint-border theme-accent-soft rounded-xl border p-4 space-y-2.5">
          <div className="theme-accent-text flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-xs uppercase tracking-wider">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Nota (24h)</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] opacity-85">
              <Clock className="h-3 w-3" />
              <span>{formatNoteTimeLeft(note.expiresAt)}</span>
            </div>
          </div>

          <p className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100 break-words whitespace-pre-wrap">
            {note.content}
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDm(user);
            }}
            className="theme-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold shadow-xs transition-opacity active:scale-[0.98] focus:outline-none"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>Enviar mensaje</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenProfile(user);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 hover:text-white active:scale-[0.98] focus:outline-none"
          >
            <User className="h-3.5 w-3.5" />
            <span>Ver perfil</span>
          </button>
        </div>
      </div>
    </div>
  );
}
