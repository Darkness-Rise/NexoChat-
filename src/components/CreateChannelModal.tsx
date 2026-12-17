import { useState, type FormEvent } from 'react';
import { Hash, Loader2, X } from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { createChannel } from '../services/nexoService';
import type { ChannelRow, UserProfileRow } from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';

interface CreateChannelModalProps {
  profile: UserProfileRow;
  existingChannels: ChannelRow[];
  onCreated: (channel: ChannelRow) => void;
  onClose: () => void;
}

export function CreateChannelModal({
  profile,
  existingChannels,
  onCreated,
  onClose,
}: CreateChannelModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  const cleanName = name.trim();
  const isDuplicate = Boolean(
    cleanName.length >= 2 &&
      existingChannels.some(
        (ch) => ch.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (cleanName.length < 2) {
      setError({
        title: 'Nombre de canal demasiado corto',
        message: 'Escribe al menos 2 caracteres para identificar el canal.',
      });
      return;
    }

    if (isDuplicate) {
      setError({
        title: 'Ya existe un canal con ese nombre',
        message: `El canal "${cleanName}" ya está creado. Elige otro nombre o entra al existente.`,
      });
      return;
    }

    setSaving(true);
    try {
      const created = await createChannel({
        name: cleanName,
        description,
        ownerId: profile.uid,
        ownerUsername: profile.username,
      });
      onCreated(created);
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo crear el canal'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crear canal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Crear tu propio canal
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Se guardará en tu tabla Canales como{' '}
              <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                @{profile.username}
              </span>{' '}
              para que otros usuarios puedan entrar y conversar.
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
            <div className="flex items-center justify-between">
              <label
                htmlFor="channel-name-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Nombre del canal
              </label>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {name.length}/64
              </span>
            </div>
            <div className="relative mt-1.5 flex items-center">
              <Hash className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <input
                id="channel-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Videojuegos, Música, Emprendedores"
                maxLength={64}
                required
                autoFocus
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
              />
            </div>
            {isDuplicate && (
              <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                Ya existe un canal llamado &ldquo;{cleanName}&rdquo;.
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="channel-desc-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Descripción (opcional)
              </label>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {description.length}/200
              </span>
            </div>
            <textarea
              id="channel-desc-input"
              rows={2}
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej. Espacio abierto para compartir hobbies, ideas o charlar."
              className="mt-1.5 w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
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
              disabled={saving || cleanName.length < 2 || isDuplicate}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saving ? 'Creando...' : 'Publicar canal'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
