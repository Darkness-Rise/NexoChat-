import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notificaciones"
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-w-xs flex-col gap-2 sm:bottom-5 sm:right-5 sm:max-w-sm"
    >
      {toasts.map((toast) => {
        const icon =
          toast.tone === 'success' ? (
            <CheckCircle2 className="theme-accent-text h-4 w-4 shrink-0" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" />
          ) : (
            <Info className="theme-accent-text h-4 w-4 shrink-0" />
          );

        const toneClasses =
          toast.tone === 'error'
            ? 'border-red-300/80 bg-red-50/95 text-red-900 dark:border-red-800/70 dark:bg-red-950/90 dark:text-red-100'
            : 'theme-panel-surface nexo-accent-tint-border text-slate-900 dark:text-slate-100';

        return (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md ${toneClasses}`}
          >
            <div className="mt-0.5">{icon}</div>
            <p className="min-w-0 flex-1 leading-relaxed">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Cerrar aviso"
              className="rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
