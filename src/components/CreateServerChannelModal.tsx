import { useState, type FormEvent } from 'react';
import { Hash, Loader2, X } from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { createServerChannel } from '../services/nexoService';
import type { ServerChannelRow, ServerRow } from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';

interface CreateServerChannelModalProps {
  server: ServerRow;
  existingChannels: ServerChannelRow[];
  onCreated: (channel: ServerChannelRow) => void;
  onClose: () => void;
}

export function CreateServerChannelModal({
  server,
  existingChannels,
  onCreated,
  onClose,
}: CreateServerChannelModalProps) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  const previewName = name.trim().toLowerCase().replace(/\s+/g, '-');
  const isDuplicate = Boolean(
    previewName.length >= 2 &&
      existingChannels.some((ch) => ch.name.toLowerCase() === previewName)
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (previewName.length < 2) {
      setError({
        title: 'Nombre demasiado corto',
        message: 'El nombre del canal debe tener al menos 2 caracteres.',
      });
      return;
    }

    if (isDuplicate) {
      setError({
        title: 'Canal duplicado',
        message: `Ya existe #${previewName} en ${server.name}.`,
      });
      return;
    }

    setSaving(true);
    try {
      const created = await createServerChannel({
        serverId: server.$id,
        name: previewName,
        type: 'text',
      });
      onCreated(created);
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo crear el canal del servidor'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crear canal en servidor"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Crear canal de texto
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Se agregará dentro de{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {server.name}
              </span>
              .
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

        <ErrorBanner error={error} onDismiss={() => setError(null)} className="mt-4" />

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="srv-channel-name"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre del canal
            </label>
            <div className="relative mt-1.5 flex items-center">
              <Hash className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <input
                id="srv-channel-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ej. anuncios, off-topic, memes"
                maxLength={48}
                required
                autoFocus
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
              />
            </div>
            <p
              className={`mt-1.5 text-xs ${
                isDuplicate
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {previewName
                ? isDuplicate
                  ? `Ya existe #${previewName}`
                  : `Se creará como #${previewName} (texto)`
                : 'Los espacios se convierten automáticamente en guiones.'}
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
              disabled={saving || previewName.length < 2 || isDuplicate}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saving ? 'Creando...' : 'Crear canal'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
