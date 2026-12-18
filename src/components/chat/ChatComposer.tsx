import { useRef, type ChangeEvent, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { ImagePlus, Loader2, Lock, Reply, Send, Smile, X } from 'lucide-react';
import type { FormattedAppwriteError } from '../../lib/appwrite';
import type { ActiveConversation, FriendshipEntry } from '../../types/nexochat';
import { ErrorBanner } from '../ErrorBanner';
import { QUICK_EMOJIS, type ReplyQuote } from './chatHelpers';

interface ChatComposerProps {
  activeConversation: ActiveConversation;
  isActiveDmAllowed: boolean;
  activeDmRelation: FriendshipEntry | null;
  friendshipBusyId: string | null;
  sendError: FormattedAppwriteError | null;
  emojiOpen: boolean;
  composerText: string;
  sending: boolean;
  uploadingAttachment: boolean;
  replyTo: ReplyQuote | null;
  pendingImagePreview: string | null;
  pendingImageName: string | null;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  typingUsersList?: string[];
  onDismissError: () => void;
  onAcceptFriend: (entry: FriendshipEntry) => void;
  onToggleEmoji: () => void;
  onInsertEmoji: (emoji: string) => void;
  onChangeText: (value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: (e: FormEvent) => void;
  onCancelReply: () => void;
  onSelectImageFile: (file: File) => void;
  onRemoveImage: () => void;
}

export function ChatComposer({
  activeConversation,
  isActiveDmAllowed,
  activeDmRelation,
  friendshipBusyId,
  sendError,
  emojiOpen,
  composerText,
  sending,
  uploadingAttachment,
  replyTo,
  pendingImagePreview,
  pendingImageName,
  textareaRef,
  typingUsersList = [],
  onDismissError,
  onAcceptFriend,
  onToggleEmoji,
  onInsertEmoji,
  onChangeText,
  onKeyDown,
  onSubmit,
  onCancelReply,
  onSelectImageFile,
  onRemoveImage,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onSelectImageFile(file);
    }
  };

  const canSend =
    (composerText.trim().length > 0 || Boolean(pendingImagePreview)) &&
    !uploadingAttachment;

  return (
    <footer className="theme-header-surface theme-border relative border-t px-4 py-3 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <ErrorBanner
          error={sendError}
          onDismiss={onDismissError}
          className="mb-2.5"
        />

        {activeConversation.type === 'dm' && !isActiveDmAllowed ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {activeDmRelation?.friendship.status === 'pending'
                  ? activeDmRelation.direction === 'incoming'
                    ? `Acepta la solicitud de @${activeConversation.peer.username} para poder chatear.`
                    : `Debes esperar a que @${activeConversation.peer.username} acepte tu solicitud antes de chatear.`
                  : 'Solo puedes enviar mensajes privados a usuarios con amistad aceptada.'}
              </span>
            </div>
            {activeDmRelation?.friendship.status === 'pending' &&
              activeDmRelation.direction === 'incoming' && (
                <button
                  type="button"
                  onClick={() => onAcceptFriend(activeDmRelation)}
                  disabled={friendshipBusyId === activeDmRelation.friendship.$id}
                  className="theme-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Aceptar solicitud
                </button>
              )}
          </div>
        ) : (
          <>
            {typingUsersList.length > 0 && (
              <div
                aria-live="polite"
                className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-400"
              >
                <span className="flex h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                <span className="truncate">
                  {typingUsersList.length === 1
                    ? `${typingUsersList[0]} está escribiendo...`
                    : typingUsersList.length === 2
                      ? `${typingUsersList[0]} y ${typingUsersList[1]} están escribiendo...`
                      : `${typingUsersList[0]}, Varias personas están escribiendo...`}
                </span>
              </div>
            )}

            {replyTo && (
              <div className="theme-elevated-surface nexo-accent-tint-border mb-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <Reply className="theme-accent-text h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="theme-accent-text font-semibold">
                      Respondiendo a @{replyTo.username}
                    </span>
                    <p className="truncate text-slate-600 dark:text-slate-300">
                      {replyTo.snippet}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCancelReply}
                  aria-label="Cancelar respuesta"
                  className="theme-hover-accent shrink-0 rounded-md p-1 text-slate-500 dark:text-slate-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {pendingImagePreview && (
              <div className="theme-elevated-surface theme-border mb-2 flex items-center gap-3 rounded-xl border p-2">
                <img
                  src={pendingImagePreview}
                  alt={pendingImageName || 'Imagen adjunta'}
                  className="h-14 w-14 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                    {pendingImageName || 'Imagen lista para enviar'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {uploadingAttachment
                      ? 'Subiendo imagen a NexoChat_Media...'
                      : 'Se enviará adjunta con tu mensaje.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRemoveImage}
                  disabled={uploadingAttachment}
                  aria-label="Quitar imagen adjunta"
                  className="theme-hover-accent shrink-0 rounded-lg p-1.5 text-slate-500 disabled:opacity-50 dark:text-slate-400"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {emojiOpen && (
              <div className="theme-elevated-surface theme-border mb-2.5 flex flex-wrap items-center gap-1 rounded-xl border p-2">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onInsertEmoji(emoji)}
                    className="theme-hover-accent rounded-lg px-2 py-1 text-lg transition-colors"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={onSubmit} className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileChange}
                className="hidden"
                aria-hidden="true"
              />

              <div className="theme-input flex flex-1 items-end gap-1.5 rounded-2xl px-2.5 py-2 transition-colors sm:px-3">
                <button
                  type="button"
                  onClick={onToggleEmoji}
                  aria-label="Insertar emoji"
                  className="theme-hover-accent mb-0.5 rounded-lg p-1 text-slate-500 transition-colors dark:text-slate-400"
                >
                  <Smile className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAttachment || sending}
                  title="Adjuntar imagen (máx. 5 MB)"
                  aria-label="Adjuntar imagen"
                  className="theme-hover-accent mb-0.5 rounded-lg p-1 text-slate-500 transition-colors disabled:opacity-50 dark:text-slate-400"
                >
                  {uploadingAttachment ? (
                    <Loader2 className="theme-accent-text h-5 w-5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-5 w-5" />
                  )}
                </button>

                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={composerText}
                  onChange={(e) => onChangeText(e.target.value)}
                  onKeyDown={onKeyDown}
                  maxLength={1700}
                  placeholder={
                    activeConversation.type === 'dm'
                      ? `Mensaje para @${activeConversation.peer.username}...`
                      : `Escribe en #${activeConversation.channel.name}...`
                  }
                  aria-label="Escribir mensaje"
                  className="max-h-32 min-h-[24px] flex-1 resize-none appearance-none border-0 bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-transparent focus:outline-none focus:ring-0 dark:bg-transparent dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-transparent"
                  style={{ caretColor: 'var(--theme-accent)' }}
                />
              </div>

              <button
                type="submit"
                disabled={!canSend || (sending && Boolean(pendingImagePreview))}
                aria-label="Enviar mensaje"
                className="theme-btn-primary theme-focus-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white transition-all disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploadingAttachment ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </footer>
  );
}
