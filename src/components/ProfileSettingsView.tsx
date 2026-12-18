import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Models } from 'appwrite';
import {
  ArrowLeft,
  AtSign,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Info,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import {
  checkUsernameAvailability,
  normalizeUsername,
  saveUserProfile,
  stripAvatarCacheBust,
  uploadMedia,
  validateUsernameFormat,
  withAvatarCacheBust,
} from '../services/nexoService';
import type { UserProfileRow } from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';
import { ImageCropEditorModal } from './ImageCropEditorModal';
import { ProfileAvatarViewerModal } from './ProfileAvatarViewerModal';

interface ProfileSettingsViewProps {
  accountUser: Models.User<Models.Preferences>;
  profile: UserProfileRow;
  onProfileUpdated: (updated: UserProfileRow) => void;
  onClose: () => void;
  onSignOut: () => void;
}

type EditingField = 'avatar' | 'displayName' | 'bio' | 'username' | null;

type UsernameCheckState =
  | { status: 'idle'; message?: string }
  | { status: 'checking'; message: string }
  | { status: 'available'; message: string }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string };

const INPUT_CLASS =
  'w-full appearance-none rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]';

const QUICK_INFO_PRESETS = ['Disponible', 'Ocupado', 'En el trabajo', 'Solo mensajes'];

function getInitials(label: string): string {
  const clean = label.replace(/^@/, '').trim();
  if (!clean) return 'NX';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function ProfileSettingsView({
  accountUser,
  profile,
  onProfileUpdated,
  onClose,
  onSignOut,
}: ProfileSettingsViewProps) {
  const [editingField, setEditingField] = useState<EditingField>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // Draft values for inline WhatsApp-style row editing
  const [avatarDraft, setAvatarDraft] = useState(profile.avatarUrl || '');
  const [bannerDraft, setBannerDraft] = useState(profile.bannerUrl || '');
  const [displayNameDraft, setDisplayNameDraft] = useState(profile.displayName || '');
  const [bioDraft, setBioDraft] = useState(profile.bio || '');
  const [usernameDraft, setUsernameDraft] = useState(profile.username || '');

  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [viewingAvatar, setViewingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [pendingBannerFile, setPendingBannerFile] = useState<File | null>(null);
  const [viewingBanner, setViewingBanner] = useState(false);
  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);

  const [copiedUsername, setCopiedUsername] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState<UsernameCheckState>({
    status: 'idle',
  });

  // Sync drafts when profile changes externally
  useEffect(() => {
    setAvatarDraft(profile.avatarUrl || '');
    setBannerDraft(profile.bannerUrl || '');
    setDisplayNameDraft(profile.displayName || '');
    setBioDraft(profile.bio || '');
    setUsernameDraft(profile.username || '');
  }, [profile]);

  const previewAvatarUrl =
    editingField === 'avatar' ? avatarDraft.trim() : (profile.avatarUrl || '').trim();

  const {
    src: resolvedAvatarSrc,
    failed: resolvedAvatarFailed,
    markFailed: markResolvedAvatarFailed,
  } = useResolvedMediaUrl(previewAvatarUrl);

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [previewAvatarUrl]);

  // Close on Escape when not actively typing inside an editor
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingAvatarFile && !viewingAvatar) {
        if (editingField) {
          setEditingField(null);
          setError(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingField, onClose, pendingAvatarFile, viewingAvatar]);

  // Live availability check when editing @usuario
  useEffect(() => {
    if (editingField !== 'username') {
      setUsernameCheck({ status: 'idle' });
      return;
    }

    const clean = normalizeUsername(usernameDraft);
    if (!clean) {
      setUsernameCheck({ status: 'idle' });
      return;
    }

    const format = validateUsernameFormat(clean);
    if (!format.valid) {
      setUsernameCheck({
        status: 'unavailable',
        message: format.error || 'Formato inválido.',
      });
      return;
    }

    if (normalizeUsername(profile.username) === clean) {
      setUsernameCheck({
        status: 'available',
        message: `@${clean} es tu usuario actual.`,
      });
      return;
    }

    let cancelled = false;
    setUsernameCheck({
      status: 'checking',
      message: 'Comprobando disponibilidad...',
    });

    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(clean, accountUser.$id);
        if (cancelled) return;
        if (res.available) {
          setUsernameCheck({
            status: 'available',
            message: `@${res.clean} está disponible.`,
          });
        } else {
          setUsernameCheck({
            status: 'unavailable',
            message: `@${res.clean} ya está en uso por otra persona.`,
          });
        }
      } catch (err) {
        if (cancelled) return;
        const formatted = formatAppwriteError(err, 'No se pudo validar @usuario');
        setUsernameCheck({
          status: 'error',
          message: formatted.message,
        });
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editingField, usernameDraft, profile.username, accountUser.$id]);

  const showSavedFeedback = (msg: string) => {
    setSavedBanner(msg);
    window.setTimeout(() => {
      setSavedBanner((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const openFieldEditor = (field: EditingField) => {
    setError(null);
    setSavedBanner(null);
    setAvatarDraft(profile.avatarUrl || '');
    setDisplayNameDraft(profile.displayName || '');
    setBioDraft(profile.bio || '');
    setUsernameDraft(profile.username || '');
    setEditingField((prev) => (prev === field ? null : field));
  };

  const persistProfilePatch = async (
    patch: {
      username?: string;
      displayName?: string;
      bio?: string;
      avatarUrl?: string;
      bannerUrl?: string;
    },
    successMessage: string
  ) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await saveUserProfile({
        uid: accountUser.$id,
        existingRowId: profile.$id,
        username: patch.username ?? profile.username,
        displayName: patch.displayName ?? profile.displayName,
        bio: patch.bio ?? (profile.bio || ''),
        avatarUrl:
          patch.avatarUrl !== undefined
            ? patch.avatarUrl
            : (profile.avatarUrl || ''),
        bannerUrl:
          patch.bannerUrl !== undefined
            ? patch.bannerUrl
            : (profile.bannerUrl || ''),
      });
      const cleanSavedAvatar = updated.avatarUrl?.trim() || '';
      const hasExplicitAvatarChange = patch.avatarUrl !== undefined;
      const localAvatarUrl = cleanSavedAvatar
        ? hasExplicitAvatarChange
          ? withAvatarCacheBust(cleanSavedAvatar)
          : stripAvatarCacheBust(profile.avatarUrl || '') === cleanSavedAvatar
            ? profile.avatarUrl
            : cleanSavedAvatar
        : updated.avatarUrl;

      const cleanSavedBanner = updated.bannerUrl?.trim() || '';
      const hasExplicitBannerChange = patch.bannerUrl !== undefined;
      const localBannerUrl = cleanSavedBanner
        ? hasExplicitBannerChange
          ? withAvatarCacheBust(cleanSavedBanner)
          : stripAvatarCacheBust(profile.bannerUrl || '') === cleanSavedBanner
            ? profile.bannerUrl
            : cleanSavedBanner
        : updated.bannerUrl;

      const localUpdated: UserProfileRow = {
        ...updated,
        avatarUrl: localAvatarUrl,
        bannerUrl: localBannerUrl,
      };

      if (hasExplicitAvatarChange) {
        setAvatarDraft(localAvatarUrl || '');
      }
      if (hasExplicitBannerChange) {
        setBannerDraft(localBannerUrl || '');
      }
      setAvatarImgFailed(false);
      onProfileUpdated(localUpdated);
      setEditingField(null);
      showSavedFeedback(successMessage);
    } catch (err) {
      setError(
        formatAppwriteError(err, 'No se pudo actualizar tu perfil en @Usuarios')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAvatar = async (e: FormEvent) => {
    e.preventDefault();
    await persistProfilePatch(
      { avatarUrl: avatarDraft.trim() },
      avatarDraft.trim()
        ? 'Foto de perfil actualizada.'
        : 'Foto de perfil eliminada.'
    );
  };

  const handleRemoveAvatar = async () => {
    setAvatarDraft('');
    await persistProfilePatch({ avatarUrl: '' }, 'Foto de perfil eliminada.');
  };

  const handleBannerFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingBanner || saving) return;

    if (!file.type.startsWith('image/')) {
      setError({
        title: 'Archivo no válido',
        message: 'Selecciona una imagen válida (PNG, JPG, WebP o GIF).',
      });
      return;
    }

    setError(null);
    setPendingBannerFile(file);
  };

  const handleConfirmBannerCrop = async (editedFile: File) => {
    setUploadingBanner(true);
    setError(null);
    try {
      const uploadedUrl = await uploadMedia(editedFile);
      setBannerDraft(uploadedUrl);
      await persistProfilePatch(
        { bannerUrl: uploadedUrl },
        'Banner de perfil subido y guardado.'
      );
      setPendingBannerFile(null);
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleRemoveBanner = async () => {
    setBannerDraft('');
    await persistProfilePatch({ bannerUrl: '' }, 'Banner de perfil eliminado.');
  };

  const handleAvatarFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingAvatar || saving) return;

    if (!file.type.startsWith('image/')) {
      setError({
        title: 'Archivo no válido',
        message: 'Selecciona una imagen válida (PNG, JPG, WebP o GIF).',
      });
      return;
    }

    setError(null);
    setPendingAvatarFile(file);
  };

  const handleConfirmAvatarCrop = async (editedFile: File) => {
    setUploadingAvatar(true);
    setError(null);
    try {
      const uploadedUrl = await uploadMedia(editedFile);
      setAvatarDraft(uploadedUrl);
      setAvatarImgFailed(false);
      await persistProfilePatch(
        { avatarUrl: uploadedUrl },
        'Foto de perfil subida desde galería y guardada.'
      );
      setPendingAvatarFile(null);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveDisplayName = async (e: FormEvent) => {
    e.preventDefault();
    await persistProfilePatch(
      { displayName: displayNameDraft },
      'Nombre visible actualizado.'
    );
  };

  const handleSaveBio = async (e: FormEvent) => {
    e.preventDefault();
    await persistProfilePatch(
      { bio: bioDraft },
      'Info de perfil actualizada.'
    );
  };

  const handleSaveUsername = async (e: FormEvent) => {
    e.preventDefault();
    const format = validateUsernameFormat(usernameDraft);
    if (!format.valid) {
      setError({
        title: 'Formato de @usuario inválido',
        message: format.error || 'Revisa el nombre de usuario.',
      });
      return;
    }
    await persistProfilePatch(
      { username: format.clean },
      `Usuario actualizado a @${format.clean}.`
    );
  };

  const handleCopyUsername = async () => {
    try {
      await navigator.clipboard.writeText(`@${profile.username}`);
      setCopiedUsername(true);
      window.setTimeout(() => setCopiedUsername(false), 2000);
    } catch {
      setCopiedUsername(false);
    }
  };

  const effectiveAvatarFailed = avatarImgFailed || resolvedAvatarFailed;
  const showAvatarImage = Boolean(resolvedAvatarSrc && !effectiveAvatarFailed);
  const currentBioText = profile.bio?.trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes de perfil"
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B101B] dark:text-slate-100"
    >
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center border-b border-slate-200 bg-white/95 px-2 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95 sm:px-4">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Volver a NexoChat"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white sm:text-lg">
            Perfil
          </h1>
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="nexo-scroll flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-xl pb-12 sm:px-4 sm:py-6">
          {/* Status / Feedback Banners */}
          {(error || savedBanner) && (
            <div className="px-4 pt-4 sm:px-0 sm:pt-0 sm:mb-4 space-y-3">
              <ErrorBanner error={error} onDismiss={() => setError(null)} />
              {savedBanner && (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{savedBanner}</span>
                </div>
              )}
            </div>
          )}

          {/* 1. WhatsApp-style Centered Circular Avatar Header */}
          <section className="flex flex-col items-center px-4 pt-6 pb-6 sm:pt-4">
            <div className="relative">
              {showAvatarImage ? (
                <button
                  type="button"
                  onClick={() => setViewingAvatar(true)}
                  aria-label="Ver foto de perfil en grande"
                  title="Ver foto en grande"
                  className="group relative block rounded-full cursor-pointer focus:outline-none"
                >
                  <img
                    src={resolvedAvatarSrc!}
                    alt={`Foto de perfil de ${profile.displayName || profile.username}`}
                    referrerPolicy="no-referrer"
                    onError={() => {
                      markResolvedAvatarFailed();
                      setAvatarImgFailed(true);
                    }}
                    className="h-32 w-32 rounded-full border-2 border-slate-200 bg-slate-200 object-cover transition-transform duration-150 group-hover:scale-[1.02] group-hover:ring-2 group-hover:ring-blue-500/60 dark:border-slate-800 dark:bg-slate-800"
                  />
                </button>
              ) : (
                <div
                  aria-label={`Iniciales de ${profile.displayName || profile.username}`}
                  className="flex h-32 w-32 items-center justify-center rounded-full bg-blue-600 font-display text-3xl font-bold text-white select-none"
                >
                  {getInitials(profile.displayName || profile.username)}
                </div>
              )}

              <button
                type="button"
                onClick={() => openFieldEditor('avatar')}
                aria-label="Cambiar foto de perfil"
                title="Cambiar foto de perfil"
                className="absolute bottom-0 right-0 flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-white shadow-md ring-4 ring-slate-50 transition-colors hover:bg-blue-700 active:scale-95 dark:ring-[#0B101B] dark:hover:bg-blue-500"
              >
                <Camera className="h-5 w-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => openFieldEditor('avatar')}
              className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
            >
              <Camera className="h-4 w-4" />
              <span>Cambiar foto</span>
            </button>

            <p className="mt-0.5 text-center font-display text-lg font-bold text-slate-900 dark:text-white">
              {profile.displayName}
            </p>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
              @{profile.username}
            </p>

            {/* Inline Photo Gallery + URL Editor */}
            {editingField === 'avatar' && (
              <form
                onSubmit={handleSaveAvatar}
                className="mt-4 w-full rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <input
                  ref={avatarFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileSelected}
                  className="hidden"
                />

                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subir imagen (máx. 5 MB)
                  </span>
                  <button
                    type="button"
                    onClick={() => avatarFileInputRef.current?.click()}
                    disabled={uploadingAvatar || saving}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {uploadingAvatar ? 'Subiendo...' : 'Subir desde galería'}
                    </span>
                  </button>
                </div>

                <label
                  htmlFor="wa-profile-avatar-url"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  O pega una URL de imagen
                </label>
                <input
                  id="wa-profile-avatar-url"
                  type="url"
                  value={avatarDraft}
                  onChange={(e) => setAvatarDraft(e.target.value)}
                  placeholder="https://ejemplo.com/mi-foto.jpg"
                  className={`mt-2 ${INPUT_CLASS}`}
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {effectiveAvatarFailed && previewAvatarUrl
                    ? 'No se pudo cargar esa imagen. Verifica el enlace o usa tus iniciales.'
                    : 'Sube una foto desde tu galería o usa un enlace http(s)://. Si lo dejas vacío, se mostrarán tus iniciales.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  {profile.avatarUrl ? (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      disabled={saving || uploadingAvatar}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Quitar foto</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(null);
                        setAvatarDraft(profile.avatarUrl || '');
                      }}
                      disabled={saving || uploadingAvatar}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving || uploadingAvatar}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Guardar foto</span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          {/* 2. WhatsApp-style Clean Settings Rows */}
          <section
            aria-label="Datos del perfil"
            className="divide-y divide-slate-200 border-y border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl sm:border"
          >
            {/* ROW 0: Banner del perfil */}
            <div className="px-4 py-4 sm:px-5">
              <div className="flex items-start gap-4">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <ImagePlus className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Banner de perfil
                  </p>
                  <div className="mt-1.5 h-16 w-full max-w-xs rounded-xl overflow-hidden bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 dark:from-blue-700 dark:via-indigo-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs relative">
                    {profile.bannerUrl?.trim() ? (
                      <img
                        src={profile.bannerUrl}
                        alt="Banner de perfil"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Banner panorámico estilo Discord que aparece en la parte superior de tu tarjeta de perfil.
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => bannerFileInputRef.current?.click()}
                    disabled={uploadingBanner || saving}
                    aria-label="Cambiar banner"
                    title="Cambiar banner"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    {uploadingBanner ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5 text-blue-500" />
                    )}
                    <span>{uploadingBanner ? 'Subiendo...' : 'Cambiar banner'}</span>
                  </button>

                  <input
                    ref={bannerFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBannerFileSelected}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            {/* ROW 1: Nombre visible */}
            <div className="px-4 py-4 sm:px-5">
              <div className="flex items-start gap-4">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <User className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Nombre
                  </p>
                  <p className="mt-0.5 break-words text-[15px] font-semibold text-slate-900 dark:text-white">
                    {profile.displayName}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Este nombre es visible para tus amigos, canales y servidores en NexoChat.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openFieldEditor('displayName')}
                  aria-label="Editar nombre"
                  title="Editar nombre"
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>

              {editingField === 'displayName' && (
                <form
                  onSubmit={handleSaveDisplayName}
                  className="mt-3 ml-0 sm:ml-13 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="wa-profile-display-name"
                      className="text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Nuevo nombre visible
                    </label>
                    <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {displayNameDraft.length}/64
                    </span>
                  </div>
                  <input
                    id="wa-profile-display-name"
                    type="text"
                    value={displayNameDraft}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    placeholder="Tu nombre"
                    required
                    minLength={2}
                    maxLength={64}
                    autoFocus
                    className={INPUT_CLASS}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(null);
                        setDisplayNameDraft(profile.displayName || '');
                      }}
                      disabled={saving}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving || displayNameDraft.trim().length < 2}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Guardar</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* ROW 2: Info / Estado */}
            <div className="px-4 py-4 sm:px-5">
              <div className="flex items-start gap-4">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <Info className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Info
                  </p>
                  <p
                    className={`mt-0.5 break-words text-[15px] ${
                      currentBioText
                        ? 'font-medium text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {currentBioText || 'Disponible'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Tu estado o biografía corta que aparece en tu tarjeta de perfil.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openFieldEditor('bio')}
                  aria-label="Editar info"
                  title="Editar info"
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>

              {editingField === 'bio' && (
                <form
                  onSubmit={handleSaveBio}
                  className="mt-3 ml-0 sm:ml-13 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="wa-profile-bio"
                      className="text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Editar info / estado
                    </label>
                    <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {bioDraft.length}/160
                    </span>
                  </div>
                  <textarea
                    id="wa-profile-bio"
                    rows={2}
                    maxLength={160}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    placeholder="Disponible"
                    autoFocus
                    className={`resize-none ${INPUT_CLASS}`}
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_INFO_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBioDraft(preset)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          bioDraft.trim() === preset
                            ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(null);
                        setBioDraft(profile.bio || '');
                      }}
                      disabled={saving}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Guardar</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* ROW 3: Nombre de usuario (@usuario) */}
            <div className="px-4 py-4 sm:px-5">
              <div className="flex items-start gap-4">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <AtSign className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Nombre de usuario
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[15px] font-semibold text-blue-600 dark:text-blue-400">
                    @{profile.username}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Compártelo para recibir solicitudes de amistad. Cambiarlo no afecta tus DMs ni servidores.
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleCopyUsername}
                    aria-label="Copiar @usuario"
                    title="Copiar @usuario"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
                  >
                    {copiedUsername ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Copiado
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span className="hidden sm:inline">Copiar</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openFieldEditor('username')}
                    aria-label="Editar @usuario"
                    title="Editar @usuario"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {editingField === 'username' && (
                <form
                  onSubmit={handleSaveUsername}
                  className="mt-3 ml-0 sm:ml-13 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
                >
                  <label
                    htmlFor="wa-profile-username"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Nuevo @usuario único
                  </label>
                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-3.5 font-mono text-sm font-medium text-slate-500 dark:text-slate-400">
                      @
                    </span>
                    <input
                      id="wa-profile-username"
                      type="text"
                      value={usernameDraft}
                      onChange={(e) =>
                        setUsernameDraft(e.target.value.replace(/^@+/, ''))
                      }
                      placeholder="tu.usuario"
                      required
                      maxLength={24}
                      autoFocus
                      className={`${INPUT_CLASS} pl-8 pr-10 font-mono`}
                    />
                    <div className="pointer-events-none absolute right-3">
                      {usernameCheck.status === 'checking' && (
                        <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                      )}
                      {usernameCheck.status === 'available' && (
                        <Check className="h-4 w-4 text-emerald-500" />
                      )}
                      {(usernameCheck.status === 'unavailable' ||
                        usernameCheck.status === 'error') && (
                        <X className="h-4 w-4 text-red-500" />
                      )}
                    </div>
                  </div>
                  <p
                    className={`text-xs ${
                      usernameCheck.status === 'available'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : usernameCheck.status === 'unavailable' ||
                            usernameCheck.status === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {usernameCheck.message ||
                      'Entre 3 y 24 caracteres: minúsculas, números, punto (.) o guion bajo (_).'}
                  </p>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(null);
                        setUsernameDraft(profile.username || '');
                      }}
                      disabled={saving}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={
                        saving ||
                        usernameCheck.status === 'unavailable' ||
                        usernameCheck.status === 'checking'
                      }
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Guardar</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>

          {/* 3. Cuenta & Cerrar sesión */}
          <section
            aria-label="Cuenta y sesión"
            className="mt-5 divide-y divide-slate-200 border-y border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl sm:border"
          >
            <div className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Mail className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Correo de acceso
                </p>
                <p className="mt-0.5 truncate text-sm text-slate-800 dark:text-slate-200">
                  {accountUser.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="flex min-h-[54px] w-full items-center gap-4 px-4 py-3.5 text-left text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 sm:px-5"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                <LogOut className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Cerrar sesión</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Salir de tu cuenta en este dispositivo
                </p>
              </div>
            </button>
          </section>
        </div>
      </main>

      {pendingAvatarFile && (
        <ImageCropEditorModal
          file={pendingAvatarFile}
          mode="avatar"
          aspectRatio="1:1"
          circularMask
          confirmLabel="Usar foto"
          onConfirm={handleConfirmAvatarCrop}
          onCancel={() => {
            if (!uploadingAvatar) setPendingAvatarFile(null);
          }}
        />
      )}

      {pendingBannerFile && (
        <ImageCropEditorModal
          file={pendingBannerFile}
          mode="status"
          aspectRatio="free"
          confirmLabel="Usar banner"
          onConfirm={handleConfirmBannerCrop}
          onCancel={() => {
            if (!uploadingBanner) setPendingBannerFile(null);
          }}
        />
      )}

      {viewingAvatar && showAvatarImage && previewAvatarUrl && (
        <ProfileAvatarViewerModal
          imageUrl={previewAvatarUrl}
          displayName={profile.displayName || profile.username}
          username={profile.username}
          onClose={() => setViewingAvatar(false)}
        />
      )}
    </div>
  );
}
