import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';

interface ProfileAvatarViewerModalProps {
  imageUrl?: string | null;
  displayName: string;
  username?: string;
  subtitle?: string;
  fallbackInitials?: string;
  emptyNotice?: string;
  onClose: () => void;
}

export function ProfileAvatarViewerModal({
  imageUrl,
  displayName,
  username,
  subtitle,
  fallbackInitials,
  emptyNotice,
  onClose,
}: ProfileAvatarViewerModalProps) {
  const [entered, setEntered] = useState(false);
  const cleanUrl = imageUrl?.trim() || null;
  const { src: resolvedSrc, failed, markFailed } = useResolvedMediaUrl(cleanUrl);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setEntered(true);
    });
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

  const cleanTitle = displayName.trim() || (username ? `@${username}` : 'Visor de imagen');
  const cleanSubtitle = subtitle || (username ? `@${username}` : null);
  const showInitialsFallback = (!cleanUrl || failed) && Boolean(fallbackInitials);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Imagen de ${cleanTitle}`}
      className={`fixed inset-0 z-[100] flex flex-col bg-black/95 text-white transition-opacity duration-200 select-none ${
        entered ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Dark Bar */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black/60 px-3 py-3 backdrop-blur-xs sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Volver"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 hover:text-white focus:outline-none"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-bold text-white sm:text-base">
              {cleanTitle}
            </h2>
            {cleanSubtitle && (
              <p className="truncate font-mono text-[11px] text-slate-400">
                {cleanSubtitle}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar imagen"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus:outline-none"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {/* Centered Image / Initials Stage (tap outside to close) */}
      <div
        className="flex flex-1 min-h-0 items-center justify-center p-4 sm:p-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        {resolvedSrc && !failed ? (
          <img
            src={resolvedSrc}
            alt={`Imagen de ${cleanTitle}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            onError={markFailed}
            className={`max-w-full max-h-[80dvh] w-auto h-auto rounded-xl object-contain shadow-2xl transition-transform duration-200 ${
              entered ? 'scale-100' : 'scale-95'
            }`}
          />
        ) : showInitialsFallback ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center justify-center gap-4 text-center px-4"
          >
            <div className="theme-accent-solid flex h-36 w-36 sm:h-44 sm:w-44 items-center justify-center rounded-3xl font-display text-4xl sm:text-5xl font-bold text-white shadow-2xl select-none">
              {fallbackInitials}
            </div>
            <div className="max-w-xs space-y-1">
              <p className="text-sm font-semibold text-slate-200">
                {emptyNotice || 'Sin icono personalizado subido'}
              </p>
              <p className="text-xs text-slate-400">
                Se muestran las iniciales automáticas en NexoChat.
              </p>
            </div>
          </div>
        ) : failed ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="rounded-2xl border border-white/10 bg-slate-900/90 px-5 py-4 text-center text-sm text-slate-300"
          >
            No se pudo cargar la imagen.
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-28 w-28 items-center justify-center rounded-full bg-white/5"
          >
            <Loader2 className="theme-accent-text h-7 w-7 animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}
