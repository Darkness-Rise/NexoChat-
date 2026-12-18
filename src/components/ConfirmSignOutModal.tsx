import { useEffect } from 'react';
import { Loader2, LogOut, X } from 'lucide-react';

interface ConfirmSignOutModalProps {
  open: boolean;
  signingOut: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmSignOutModal({
  open,
  signingOut,
  onCancel,
  onConfirm,
}: ConfirmSignOutModalProps) {
  useEffect(() => {
    if (!open || signingOut) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, signingOut, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-signout-title"
      onClick={() => {
        if (!signingOut) onCancel();
      }}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="theme-panel-surface theme-border relative w-full max-w-sm rounded-2xl border p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onCancel}
          disabled={signingOut}
          aria-label="Cerrar ventana"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <LogOut className="h-5 w-5" />
        </div>

        <h2
          id="confirm-signout-title"
          className="mt-4 text-center font-display text-lg font-bold text-slate-900 dark:text-white"
        >
          ¿Cerrar sesión?
        </h2>
        <p className="mt-1.5 text-center text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          ¿Estás seguro de que quieres cerrar tu sesión en NexoChat? Tendrás que
          volver a iniciar sesión para ver tus chats y servidores.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={signingOut}
            className="theme-btn-soft theme-focus-ring flex-1 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors disabled:opacity-50 dark:text-slate-200 sm:flex-none"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={signingOut}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/40 disabled:opacity-60 sm:flex-none"
          >
            {signingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogOut className="h-4 w-4" />
            )}
            <span>{signingOut ? 'Cerrando...' : 'Sí, cerrar sesión'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
