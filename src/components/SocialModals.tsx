import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import {
  createStatusPost,
  deleteSocialRow,
  isSocialRowActive,
  uploadMedia,
  upsertUserNote,
} from '../services/nexoService';
import type { SocialRow, UserProfileRow } from '../types/nexochat';
import { ErrorBanner } from './ErrorBanner';
import { ImageCropEditorModal } from './ImageCropEditorModal';

const STATUS_BG_COLORS = [
  { hex: '#1e3a8a', label: 'Azul Nexo' },
  { hex: '#4c1d95', label: 'Índigo oscuro' },
  { hex: '#065f46', label: 'Esmeralda' },
  { hex: '#9d174d', label: 'Carmesí' },
  { hex: '#9a3412', label: 'Ámbar oscuro' },
  { hex: '#0369a1', label: 'Cian profundo' },
  { hex: '#1e293b', label: 'Grafito' },
];

function getInitials(label: string): string {
  const clean = label.replace(/^@/, '').trim();
  if (!clean) return 'NX';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Ahora';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Ahora';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Hace un momento';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHrs = Math.floor(diffMin / 60);
  return `Hace ${diffHrs} h`;
}

// ---------------------------------------------------------------------------
// 1. Discord-style 24h Note Editor Modal (type = "notes", max 60 chars)
// ---------------------------------------------------------------------------

interface NoteEditorModalProps {
  userId: string;
  existingNote: SocialRow | null;
  onSaved: (note: SocialRow | null) => void;
  onClose: () => void;
}

export function NoteEditorModal({
  userId,
  existingNote,
  onSaved,
  onClose,
}: NoteEditorModalProps) {
  const activeExisting =
    existingNote && isSocialRowActive(existingNote) ? existingNote : null;
  const [text, setText] = useState(activeExisting?.content || '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || deleting) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await upsertUserNote(userId, text);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo guardar tu nota'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!activeExisting || saving || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteSocialRow(activeExisting.$id);
      onSaved(null);
      onClose();
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo eliminar la nota'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nota corta de 24 horas"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-3 backdrop-blur-xs sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nexo-scroll my-auto flex max-h-[88dvh] w-full max-w-md min-w-0 flex-col overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl [-webkit-overflow-scrolling:touch] dark:border-slate-800 dark:bg-[#111827] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {activeExisting ? 'Editar tu nota' : 'Compartir una nota'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Visible para tus amigos durante 24 horas (máx. 60 caracteres).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="shrink-0 rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ErrorBanner
          error={error}
          onDismiss={() => setError(null)}
          className="mt-4"
        />

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0B1120]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Vista previa en perfil
            </p>
            <div className="mt-2 inline-flex max-w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-500" />
              <span className="break-words">
                {text.trim() || 'Escuchando música, jugando o disponible...'}
              </span>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="nexo-note-input"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Tu pensamiento rápido
              </label>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  text.length >= 55
                    ? 'text-amber-500'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {text.length}/60
              </span>
            </div>
            <textarea
              id="nexo-note-input"
              rows={2}
              maxLength={60}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ej. Jugando ranked hasta tarde 🎮"
              autoFocus
              className="w-full resize-none appearance-none rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {activeExisting ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving || deleting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Borrar nota</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving || deleting}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!text.trim() || saving || deleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Guardar nota (24h)</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. WhatsApp-style 24h Status Composer Modal (type = "status")
// ---------------------------------------------------------------------------

interface StatusComposerModalProps {
  userId: string;
  onPublished: (status: SocialRow) => void;
  onClose: () => void;
}

export function StatusComposerModal({
  userId,
  onPublished,
  onClose,
}: StatusComposerModalProps) {
  const [mode, setMode] = useState<'text' | 'photo'>('text');
  const [content, setContent] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_BG_COLORS[0].hex);
  const [mediaUrl, setMediaUrl] = useState('');
  const [pendingStatusFile, setPendingStatusFile] = useState<File | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { src: resolvedComposerMediaSrc } = useResolvedMediaUrl(mediaUrl);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingStatusFile) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, pendingStatusFile]);

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingMedia || publishing) return;

    if (!file.type.startsWith('image/')) {
      setError({
        title: 'Archivo no válido',
        message: 'Selecciona una imagen válida (PNG, JPG, WebP o GIF).',
      });
      return;
    }

    setError(null);
    setPendingStatusFile(file);
  };

  const handleConfirmStatusCrop = async (editedFile: File) => {
    setUploadingMedia(true);
    setError(null);
    try {
      const uploadedUrl = await uploadMedia(editedFile);
      setMediaUrl(uploadedUrl);
      setMode('photo');
      setPendingStatusFile(null);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (publishing || uploadingMedia) return;

    if (mode === 'photo' && !mediaUrl.trim()) {
      setError({
        title: 'Imagen requerida',
        message: 'Selecciona una foto de tu galería para publicar este estado.',
      });
      return;
    }

    if (mode === 'text' && !content.trim()) {
      setError({
        title: 'Texto vacío',
        message: 'Escribe algo para publicar tu estado de texto.',
      });
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const created = await createStatusPost({
        userId,
        content: content.trim(),
        mediaUrl: mode === 'photo' ? mediaUrl.trim() : undefined,
        bgColor: mode === 'text' ? bgColor : '#0f172a',
      });
      onPublished(created);
      onClose();
    } catch (err) {
      setError(formatAppwriteError(err, 'No se pudo publicar tu estado'));
    } finally {
      setPublishing(false);
    }
  };

  const canSubmit =
    !publishing &&
    !uploadingMedia &&
    (mode === 'photo' ? Boolean(mediaUrl.trim()) : Boolean(content.trim()));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Publicar estado"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-xs sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nexo-scroll my-auto flex max-h-[88dvh] w-full max-w-md min-w-0 flex-col overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl [-webkit-overflow-scrolling:touch] dark:border-slate-800 dark:bg-[#111827] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Nuevo estado (24h)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Comparte una frase o una foto de tu galería con tus amigos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="shrink-0 rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="mt-4 flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setMode('text')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              mode === 'text'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            <span>Texto con color</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('photo')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              mode === 'photo'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Foto de galería</span>
          </button>
        </div>

        <ErrorBanner
          error={error}
          onDismiss={() => setError(null)}
          className="mt-4"
        />

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {mode === 'text' ? (
            <>
              {/* Live preview */}
              <div
                className="flex min-h-[160px] w-full items-center justify-center rounded-2xl p-6 text-center shadow-inner transition-colors"
                style={{ backgroundColor: bgColor }}
              >
                <p className="max-w-full break-words whitespace-pre-wrap font-display text-lg font-bold leading-snug text-white">
                  {content.trim() || 'Tu estado aparecerá aquí...'}
                </p>
              </div>

              {/* Background Color Picker */}
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Color de fondo
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {STATUS_BG_COLORS.map((swatch) => {
                    const selected = bgColor === swatch.hex;
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setBgColor(swatch.hex)}
                        title={swatch.label}
                        aria-label={swatch.label}
                        className={`h-8 w-8 rounded-full border-2 transition-transform ${
                          selected
                            ? 'scale-110 border-white ring-2 ring-blue-500'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="nexo-status-text"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Mensaje del estado
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {content.length}/240
                  </span>
                </div>
                <textarea
                  id="nexo-status-text"
                  rows={3}
                  maxLength={240}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="¿Qué estás haciendo hoy?"
                  className="w-full resize-none appearance-none rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
                />
              </div>
            </>
          ) : (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="hidden"
              />

              {mediaUrl ? (
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-800">
                  <img
                    src={resolvedComposerMediaSrc || mediaUrl}
                    alt="Vista previa del estado"
                    className="max-h-64 w-full object-contain bg-black"
                  />
                  <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/90 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingMedia}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>Cambiar foto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaUrl('')}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Quitar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingMedia}
                  className="flex min-h-[168px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 disabled:opacity-60 dark:border-slate-700 dark:bg-[#0f172a] dark:hover:border-blue-500 dark:hover:bg-slate-900"
                >
                  {uploadingMedia ? (
                    <>
                      <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Subiendo imagen a NexoChat...
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/15 text-blue-600 dark:text-blue-400">
                        <ImagePlus className="h-5 w-5" />
                      </div>
                      <span className="text-sm font-semibold text-slate-800 dark:text-white">
                        Subir foto desde galería
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        PNG, JPG, WebP o GIF · Máximo 5 MB
                      </span>
                    </>
                  )}
                </button>
              )}

              <div>
                <label
                  htmlFor="nexo-status-caption"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Comentario opcional
                </label>
                <input
                  id="nexo-status-caption"
                  type="text"
                  maxLength={180}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Añade un pie de foto..."
                  className="w-full appearance-none rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
                />
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={publishing}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500"
            >
              {publishing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Publicar estado</span>
            </button>
          </div>
        </form>
      </div>

      {pendingStatusFile && (
        <ImageCropEditorModal
          file={pendingStatusFile}
          mode="status"
          aspectRatio="4:5"
          circularMask={false}
          confirmLabel="Subir foto"
          onConfirm={handleConfirmStatusCrop}
          onCancel={() => {
            if (!uploadingMedia) setPendingStatusFile(null);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. WhatsApp-style Fullscreen Dark Status Viewer Modal
// ---------------------------------------------------------------------------

export interface StatusUserGroup {
  user: UserProfileRow;
  statuses: SocialRow[];
}

interface StatusViewerModalProps {
  groups: StatusUserGroup[];
  initialUserId: string;
  currentUserId: string;
  onViewedStatus?: (statusId: string) => void;
  onDeletedStatus: (statusId: string) => void;
  onAddNewStatus: () => void;
  onClose: () => void;
}

const STATUS_DURATION_MS = 6000;

export function StatusViewerModal({
  groups,
  initialUserId,
  currentUserId,
  onViewedStatus,
  onDeletedStatus,
  onAddNewStatus,
  onClose,
}: StatusViewerModalProps) {
  const activeGroups = useMemo(() => {
    const nowMs = Date.now();
    return groups
      .map((g) => ({
        user: g.user,
        statuses: g.statuses.filter((s) => isSocialRowActive(s, nowMs)),
      }))
      .filter((g) => g.statuses.length > 0);
  }, [groups]);

  const initialGroupIdx = Math.max(
    0,
    activeGroups.findIndex((g) => g.user.uid === initialUserId)
  );

  const [groupIndex, setGroupIndex] = useState(initialGroupIdx);
  const [statusIndex, setStatusIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const safeGroupIdx = Math.min(groupIndex, Math.max(0, activeGroups.length - 1));
  const currentGroup = activeGroups[safeGroupIdx] ?? null;
  const safeStatusIdx = currentGroup
    ? Math.min(statusIndex, Math.max(0, currentGroup.statuses.length - 1))
    : 0;
  const currentStatus = currentGroup?.statuses[safeStatusIdx] ?? null;

  const { src: resolvedHeaderAvatarSrc, markFailed: markHeaderAvatarFailed } =
    useResolvedMediaUrl(currentGroup?.user.avatarUrl);
  const { src: resolvedStatusMediaSrc, markFailed: markStatusMediaFailed } =
    useResolvedMediaUrl(currentStatus?.mediaUrl);

  useEffect(() => {
    if (!currentGroup || !currentStatus) {
      onClose();
    }
  }, [currentGroup, currentStatus, onClose]);

  useEffect(() => {
    if (currentStatus) {
      onViewedStatus?.(currentStatus.$id);
    }
  }, [currentStatus, onViewedStatus]);

  const goNext = () => {
    if (!currentGroup) {
      onClose();
      return;
    }
    if (safeStatusIdx + 1 < currentGroup.statuses.length) {
      setStatusIndex(safeStatusIdx + 1);
      setProgress(0);
      return;
    }
    if (safeGroupIdx + 1 < activeGroups.length) {
      setGroupIndex(safeGroupIdx + 1);
      setStatusIndex(0);
      setProgress(0);
      return;
    }
    onClose();
  };

  const goPrev = () => {
    if (safeStatusIdx > 0) {
      setStatusIndex(safeStatusIdx - 1);
      setProgress(0);
      return;
    }
    if (safeGroupIdx > 0) {
      const prevGroup = activeGroups[safeGroupIdx - 1];
      setGroupIndex(safeGroupIdx - 1);
      setStatusIndex(Math.max(0, prevGroup.statuses.length - 1));
      setProgress(0);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (!currentStatus || paused || deleting) return;
    setProgress(0);
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(100, (elapsed / STATUS_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
        goNext();
      }
    }, 60);
    return () => window.clearInterval(interval);
  }, [currentStatus?.$id, paused, deleting]);

  if (!currentGroup || !currentStatus) {
    return null;
  }

  const isOwn = currentGroup.user.uid === currentUserId;
  const displayName =
    currentGroup.user.displayName || `@${currentGroup.user.username}`;

  const handleDeleteCurrent = async () => {
    if (!isOwn || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteSocialRow(currentStatus.$id);
      onDeletedStatus(currentStatus.$id);
      if (currentGroup.statuses.length <= 1 && activeGroups.length <= 1) {
        onClose();
      } else if (safeStatusIdx >= currentGroup.statuses.length - 1) {
        setStatusIndex(Math.max(0, safeStatusIdx - 1));
      }
    } catch (err) {
      const formatted = formatAppwriteError(err, 'No se pudo eliminar el estado');
      setError(formatted.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Estado de ${displayName}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#05080F] text-white select-none"
      onMouseDown={() => setPaused(true)}
      onMouseUp={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      {/* Top Progress Bars + User Header */}
      <div className="relative z-20 mx-auto w-full max-w-xl px-4 pt-3 pb-2">
        <div className="flex items-center gap-1.5">
          {currentGroup.statuses.map((st, idx) => {
            const fillPct =
              idx < safeStatusIdx
                ? 100
                : idx === safeStatusIdx
                  ? progress
                  : 0;
            return (
              <div
                key={st.$id}
                className="h-1 flex-1 overflow-hidden rounded-full bg-white/25"
              >
                <div
                  className="h-full bg-white transition-[width] duration-75 ease-linear"
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {resolvedHeaderAvatarSrc ? (
              <img
                src={resolvedHeaderAvatarSrc}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={markHeaderAvatarFailed}
                className="h-10 w-10 shrink-0 rounded-full border border-white/20 object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 font-display text-xs font-bold text-white">
                {getInitials(displayName)}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {isOwn ? 'Tu estado' : displayName}
              </p>
              <p className="truncate font-mono text-[11px] text-slate-300">
                @{currentGroup.user.username} ·{' '}
                {formatRelativeTime(currentStatus.$createdAt)}
              </p>
            </div>
          </div>

          <div
            className="flex shrink-0 items-center gap-1.5"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {isOwn && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddNewStatus();
                  }}
                  title="Publicar otro estado"
                  aria-label="Publicar otro estado"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteCurrent}
                  disabled={deleting}
                  title="Eliminar este estado"
                  aria-label="Eliminar este estado"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-red-300 transition-colors hover:bg-red-600 hover:text-white disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-2 rounded-lg bg-red-950/80 px-3 py-1.5 text-xs text-red-200">
            {error}
          </p>
        )}
      </div>

      {/* Main Content Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 pb-8 pt-2">
        {/* Tap Zones */}
        <button
          type="button"
          onClick={goPrev}
          aria-label="Estado anterior"
          className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-pointer focus:outline-none"
        />
        <button
          type="button"
          onClick={goNext}
          aria-label="Siguiente estado"
          className="absolute inset-y-0 right-0 z-10 w-2/3 cursor-pointer focus:outline-none"
        />

        {/* Desktop Arrows */}
        {(safeGroupIdx > 0 || safeStatusIdx > 0) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Anterior"
            className="absolute left-4 top-1/2 z-20 hidden -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20 sm:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          aria-label="Siguiente"
          className="absolute right-4 top-1/2 z-20 hidden -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20 sm:flex"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {currentStatus.mediaUrl ? (
          <div className="relative flex max-h-full w-full max-w-xl flex-col items-center justify-center">
            {resolvedStatusMediaSrc ? (
              <img
                src={resolvedStatusMediaSrc}
                alt={currentStatus.content || `Estado de ${displayName}`}
                onError={markStatusMediaFailed}
                className="max-h-[75dvh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
              />
            ) : (
              <div className="flex h-48 w-64 items-center justify-center rounded-2xl bg-slate-900/80 text-xs text-slate-300">
                <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
              </div>
            )}
            {currentStatus.content?.trim() && (
              <div className="mt-4 max-w-lg rounded-2xl bg-black/70 px-4 py-2.5 text-center backdrop-blur-xs">
                <p className="break-words whitespace-pre-wrap text-sm leading-relaxed text-white">
                  {currentStatus.content}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div
            className="flex min-h-[320px] max-h-[75dvh] w-full max-w-xl items-center justify-center overflow-y-auto rounded-3xl p-8 text-center shadow-2xl"
            style={{ backgroundColor: currentStatus.bgColor || '#1e3a8a' }}
          >
            <p className="max-w-full break-words whitespace-pre-wrap font-display text-2xl font-bold leading-snug text-white sm:text-3xl">
              {currentStatus.content}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
