import { useEffect, useState, type FormEvent } from 'react';
import type { Models } from 'appwrite';
import { Check, Loader2, LogOut, X } from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import {
  checkUsernameAvailability,
  normalizeUsername,
  saveUserProfile,
  validateUsernameFormat,
} from '../services/nexoService';
import type { UserProfileRow } from '../types/nexochat';
import { BrandMark, UserAvatar } from './BrandMark';
import { ErrorBanner } from './ErrorBanner';

interface ProfileSetupViewProps {
  accountUser: Models.User<Models.Preferences>;
  existingProfile: UserProfileRow | null;
  isModal?: boolean;
  onSaved: (profile: UserProfileRow) => void;
  onCancel?: () => void;
  onSignOut?: () => void;
}

type UsernameCheckState =
  | { status: 'idle'; message?: string }
  | { status: 'checking'; message: string }
  | { status: 'available'; message: string }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string };

export function ProfileSetupView({
  accountUser,
  existingProfile,
  isModal = false,
  onSaved,
  onCancel,
  onSignOut,
}: ProfileSetupViewProps) {
  const [username, setUsername] = useState(existingProfile?.username || '');
  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName || accountUser.name || ''
  );
  const [bio, setBio] = useState(existingProfile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(existingProfile?.avatarUrl || '');
  const [checkState, setCheckState] = useState<UsernameCheckState>({ status: 'idle' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  useEffect(() => {
    const clean = normalizeUsername(username);
    if (!clean) {
      setCheckState({ status: 'idle' });
      return;
    }

    const format = validateUsernameFormat(clean);
    if (!format.valid) {
      setCheckState({
        status: 'unavailable',
        message: format.error || 'Formato inválido.',
      });
      return;
    }

    if (existingProfile && normalizeUsername(existingProfile.username) === clean) {
      setCheckState({
        status: 'available',
        message: `@${clean} es tu usuario actual.`,
      });
      return;
    }

    let cancelled = false;
    setCheckState({ status: 'checking', message: 'Comprobando disponibilidad...' });

    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(clean, accountUser.$id);
        if (cancelled) return;
        if (res.available) {
          setCheckState({
            status: 'available',
            message: `@${res.clean} está disponible.`,
          });
        } else {
          setCheckState({
            status: 'unavailable',
            message: `@${res.clean} ya está en uso por otra persona.`,
          });
        }
      } catch (err) {
        if (cancelled) return;
        const formatted = formatAppwriteError(err, 'No se pudo validar @usuario');
        setCheckState({
          status: 'error',
          message: formatted.message,
        });
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, accountUser.$id, existingProfile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const format = validateUsernameFormat(username);
    if (!format.valid) {
      setError({
        title: 'Formato de @usuario inválido',
        message: format.error || 'Revisa el nombre de usuario.',
      });
      return;
    }

    setSaving(true);
    try {
      const saved = await saveUserProfile({
        uid: accountUser.$id,
        existingRowId: existingProfile?.$id,
        username: format.clean,
        displayName,
        bio,
        avatarUrl,
      });
      onSaved(saved);
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo guardar tu perfil en @Usuarios'));
    } finally {
      setSaving(false);
    }
  };

  const previewHandle = normalizeUsername(username) || 'tu_usuario';
  const previewName = displayName.trim() || accountUser.name || 'Tu nombre';

  const formCard = (
    <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {existingProfile?.profileCompleted ? 'Editar tu perfil' : 'Configura tu @usuario'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {existingProfile?.profileCompleted
              ? 'Actualiza tu identidad pública en la tabla @Usuarios.'
              : 'Elige un @usuario único antes de entrar a las salas de NexoChat.'}
          </p>
        </div>
        {isModal && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar editor de perfil"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Live message preview */}
      <div className="mt-6 flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-950">
        <UserAvatar
          name={previewName}
          avatarUrl={avatarUrl}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
              {previewName}
            </span>
            <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
              @{previewHandle}
            </span>
          </div>
          <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400">
            {bio.trim() || 'Tu biografía aparecerá aquí para otros miembros.'}
          </p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} className="mt-5" />

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="profile-username"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Identificador único (@usuario)
          </label>
          <div className="relative mt-1.5 flex items-center">
            <span className="pointer-events-none absolute left-3.5 font-mono text-sm font-medium text-slate-500 dark:text-slate-400">
              @
            </span>
            <input
              id="profile-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/^@+/, ''))}
              placeholder="sofia.mendoza"
              required
              maxLength={24}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-8 pr-10 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
            />
            <div className="pointer-events-none absolute right-3">
              {checkState.status === 'checking' && (
                <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
              )}
              {checkState.status === 'available' && (
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              )}
              {(checkState.status === 'unavailable' || checkState.status === 'error') && (
                <X className="h-4 w-4 text-red-600 dark:text-red-400" />
              )}
            </div>
          </div>
          <p
            className={`mt-1.5 text-xs ${
              checkState.status === 'available'
                ? 'text-emerald-700 dark:text-emerald-400'
                : checkState.status === 'unavailable' || checkState.status === 'error'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {checkState.message ||
              'Entre 3 y 24 caracteres: minúsculas, números, punto (.) o guion bajo (_).'}
          </p>
        </div>

        <div>
          <label
            htmlFor="profile-display-name"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Nombre visible
          </label>
          <input
            id="profile-display-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Sofía Mendoza"
            required
            maxLength={64}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="profile-bio"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Biografía (opcional)
            </label>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {bio.length}/160
            </span>
          </div>
          <textarea
            id="profile-bio"
            rows={2}
            maxLength={160}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Cuéntale a tu equipo a qué te dedicas..."
            className="mt-1.5 w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
          />
        </div>

        <div>
          <label
            htmlFor="profile-avatar"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            URL de avatar (opcional)
          </label>
          <input
            id="profile-avatar"
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://ejemplo.com/mi-foto.jpg"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500"
          />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Si lo dejas vacío, se generará un avatar con tus iniciales.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          {isModal && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={saving || checkState.status === 'unavailable' || checkState.status === 'checking'}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {saving
                ? 'Guardando perfil...'
                : existingProfile?.profileCompleted
                  ? 'Guardar cambios'
                  : 'Confirmar @usuario y entrar'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );

  if (isModal) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Editar perfil"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      >
        {formCard}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BrandMark className="h-7 w-7" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            NexoChat
          </span>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden text-sm text-slate-600 dark:text-slate-400 sm:inline">
            {accountUser.email}
          </span>
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Cerrar sesión</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        {formCard}
      </main>
    </div>
  );
}
