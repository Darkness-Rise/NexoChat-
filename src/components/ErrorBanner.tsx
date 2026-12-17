import { AlertCircle, RefreshCw, X } from 'lucide-react';
import type { FormattedAppwriteError } from '../lib/appwrite';

interface ErrorBannerProps {
  error: FormattedAppwriteError | null;
  onRetry?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({ error, onRetry, onDismiss, className = '' }: ErrorBannerProps) {
  if (!error) return null;

  return (
    <div
      role="alert"
      className={`rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100 ${className}`}
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <p className="text-sm font-semibold text-red-900 dark:text-red-100">
              {error.title}
            </p>
            {(error.code || error.type) && (
              <span className="font-mono text-xs text-red-700/80 dark:text-red-300/80">
                {error.code ? `HTTP ${error.code}` : ''}
                {error.code && error.type ? ' · ' : ''}
                {error.type || ''}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-red-800 dark:text-red-200/90">
            {error.message}
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100 dark:hover:bg-red-900/60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso de error"
            className="rounded-lg p-1 text-red-700 transition-colors hover:bg-red-200/60 dark:text-red-300 dark:hover:bg-red-900/50"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
