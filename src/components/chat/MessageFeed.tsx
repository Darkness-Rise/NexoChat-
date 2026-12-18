import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Loader2,
  Pencil,
  Reply,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { FormattedAppwriteError } from '../../lib/appwrite';
import { useResolvedMediaUrl } from '../../lib/useResolvedMediaUrl';
import { normalizeUsername } from '../../services/nexoService';
import type {
  ActiveConversation,
  MessageRow,
  UserProfileRow,
} from '../../types/nexochat';
import { UserAvatar } from '../BrandMark';
import { ErrorBanner } from '../ErrorBanner';
import { MessageBannerHeader } from '../MessageBannerHeader';
import {
  formatMessageDay,
  formatMessageTime,
  getMessagePlainSnippet,
  isMessageEdited,
  parseMessageContent,
  resolveSenderNameDisplay,
  type ReplyQuote,
} from './chatHelpers';

export interface ClientMessageMeta {
  status: 'sending' | 'failed';
  error?: string;
}

interface ProfileCardTrigger {
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  bio?: string | null;
}

interface MessageFeedProps {
  compactMessages: boolean;
  activeConversation: ActiveConversation;
  currentUserUid: string;
  messages: MessageRow[];
  clientMessageMeta: Record<string, ClientMessageMeta>;
  messagesLoading: boolean;
  messagesError: FormattedAppwriteError | null;
  deletingId: string | null;
  editingId: string | null;
  savingEditId: string | null;
  profilesByUid: Map<string, UserProfileRow>;
  profilesByUsername: Map<string, UserProfileRow>;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  unreadBelowCount: number;
  searchActive: boolean;
  searchQuery: string;
  onScrollFeed: () => void;
  onJumpToBottom: () => void;
  onRetry: () => void;
  onDismissError: () => void;
  onRetryMessage: (message: MessageRow) => void;
  onDiscardMessage: (messageId: string) => void;
  onCopyMessage: (message: MessageRow) => void;
  onReplyMessage: (quote: ReplyQuote) => void;
  onStartEdit: (messageId: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (messageId: string, newText: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onOpenProfileCard: (target: ProfileCardTrigger) => void;
  onPreviewImage: (url: string) => void;
  hasMoreMessages?: boolean;
  loadingOlderMessages?: boolean;
  onLoadOlder?: () => void;
}

function InlineMessageImage({
  url,
  isOwn,
  onPreview,
}: {
  url: string;
  isOwn: boolean;
  onPreview: (url: string) => void;
}) {
  const { src, failed, markFailed } = useResolvedMediaUrl(url);

  if (failed) {
    return (
      <div
        className={`mt-1.5 rounded-lg border px-2.5 py-2 text-[11px] ${
          isOwn
            ? 'border-white/25 bg-black/15 text-white/85'
            : 'theme-border theme-elevated-surface text-slate-500 dark:text-slate-400'
        }`}
      >
        No se pudo cargar la imagen adjunta.
      </div>
    );
  }

  if (!src) {
    return (
      <div className="mt-1.5 flex h-32 w-52 items-center justify-center rounded-xl bg-black/10 dark:bg-white/10">
        <Loader2 className="h-4 w-4 animate-spin opacity-70" />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onPreview(url)}
      className="mt-1.5 block max-w-full overflow-hidden rounded-xl ring-1 ring-black/10 transition-transform hover:scale-[1.01] focus:outline-none dark:ring-white/10"
      title="Ver imagen en tamaño completo"
    >
      <img
        src={src}
        alt="Imagen adjunta"
        referrerPolicy="no-referrer"
        onError={markFailed}
        className="max-h-72 w-auto max-w-full rounded-xl object-contain"
      />
    </button>
  );
}

export function MessageFeed({
  compactMessages,
  activeConversation,
  currentUserUid,
  messages,
  clientMessageMeta,
  messagesLoading,
  messagesError,
  deletingId,
  editingId,
  savingEditId,
  profilesByUid,
  profilesByUsername,
  messagesEndRef,
  scrollContainerRef,
  unreadBelowCount,
  searchActive,
  searchQuery,
  onScrollFeed,
  onJumpToBottom,
  onRetry,
  onDismissError,
  onRetryMessage,
  onDiscardMessage,
  onCopyMessage,
  onReplyMessage,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDeleteMessage,
  onOpenProfileCard,
  onPreviewImage,
  hasMoreMessages = false,
  loadingOlderMessages = false,
  onLoadOlder,
}: MessageFeedProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    if (!editingId) {
      setEditDraft('');
      return;
    }
    const found = messagesRef.current.find((m) => m.$id === editingId);
    if (found) {
      const parsed = parseMessageContent(found.text);
      setEditDraft(parsed.body);
    }
  }, [editingId]);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [activeConversation]);

  const handleConfirmSaveEdit = (msg: MessageRow) => {
    const clean = editDraft.trim();
    if (!clean) return;
    const parsed = parseMessageContent(msg.text);
    const rebuiltParts: string[] = [];
    if (parsed.reply) {
      rebuiltParts.push(`> @${parsed.reply.username}: ${parsed.reply.snippet}`);
    }
    rebuiltParts.push(clean);
    for (const imgUrl of parsed.imageUrls) {
      rebuiltParts.push(imgUrl);
    }
    onSaveEdit(msg.$id, rebuiltParts.join('\n\n'));
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={onScrollFeed}
        className="nexo-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148, 163, 184, 0.08) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        <div className="mx-auto max-w-4xl">
          <ErrorBanner
            error={messagesError}
            onRetry={onRetry}
            onDismiss={onDismissError}
            className="mb-4"
          />

          {messagesLoading ? (
            <div className="space-y-4 py-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`flex ${
                    idx % 2 === 1 ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div className="h-14 w-64 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80 animate-pulse" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center px-4 text-center">
              <div className="theme-panel-surface theme-border rounded-2xl border px-6 py-5">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {searchActive && searchQuery.trim()
                    ? 'Sin coincidencias en este chat'
                    : activeConversation.type === 'dm'
                      ? `Chat privado con @${activeConversation.peer.username}`
                      : activeConversation.type === 'server-channel'
                        ? `Te damos la bienvenida a #${activeConversation.channel.name}`
                        : `Canal #${activeConversation.channel.name}`}
                </h2>
                <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                  {searchActive && searchQuery.trim()
                    ? `No encontramos mensajes con "${searchQuery.trim()}" en el historial cargado.`
                    : activeConversation.type === 'dm'
                      ? 'Envía el primer mensaje para iniciar esta conversación.'
                      : activeConversation.type === 'server-channel'
                        ? `Este es el inicio del canal #${activeConversation.channel.name} en ${activeConversation.server.name}.`
                        : 'Sé la primera persona en escribir en este canal.'}
                </p>
              </div>
            </div>
          ) : (
            <div className={compactMessages ? 'space-y-1' : 'space-y-2'}>
              {hasMoreMessages && onLoadOlder && !searchQuery.trim() && (
                <div className="my-3 flex flex-col items-center justify-center gap-2">
                  {loadingOlderMessages ? (
                    <div className="flex flex-col items-center gap-1.5 py-1">
                      <div className="inline-flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-800/80 px-4 py-1.5 text-xs font-medium text-slate-200 shadow-sm backdrop-blur-sm">
                        <Loader2 className="theme-accent-text h-3.5 w-3.5 animate-spin" />
                        <span>Cargando mensajes anteriores...</span>
                      </div>
                      <div className="h-0.5 w-28 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full w-full theme-accent-solid animate-pulse" />
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={onLoadOlder}
                      className="theme-btn-soft theme-focus-ring group inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium text-slate-300 transition-all hover:scale-102"
                      title="Desliza hacia arriba o pulsa aquí para cargar mensajes anteriores"
                    >
                      <ArrowUp className="theme-accent-text h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5" />
                      <span>Cargar mensajes anteriores</span>
                    </button>
                  )}
                </div>
              )}

              {messages.map((msg, index) => {
                const prev = index > 0 ? messages[index - 1] : null;
                const msgDate = msg.$createdAt || msg.createdAt;
                const prevDate = prev ? prev.$createdAt || prev.createdAt : null;

                const dayLabel = formatMessageDay(msgDate);
                const prevDayLabel = prevDate ? formatMessageDay(prevDate) : null;
                const showDayDivider = dayLabel && dayLabel !== prevDayLabel;

                const isSameSender =
                  prev &&
                  prev.senderId === msg.senderId &&
                  !showDayDivider &&
                  Math.abs(
                    new Date(msgDate).getTime() - new Date(prevDate!).getTime()
                  ) <
                    5 * 60 * 1000;

                const isOwn = msg.senderId === currentUserUid;
                const meta = clientMessageMeta[msg.$id];
                const isTemp = msg.$id.startsWith('temp_');
                const isEditing = editingId === msg.$id;
                const edited = !isTemp && isMessageEdited(msg);
                const parsed = parseMessageContent(msg.text);

                const senderProfile =
                  (msg.senderId ? profilesByUid.get(msg.senderId) : null) ||
                  (msg.senderUsername
                    ? profilesByUsername.get(normalizeUsername(msg.senderUsername))
                    : null);

                const {
                  displayName: resolvedDisplayName,
                  username: resolvedUsername,
                } = resolveSenderNameDisplay(senderProfile, msg.senderUsername);

                const avatarName = resolvedDisplayName || resolvedUsername;
                const resolvedAvatarUrl = senderProfile?.avatarUrl || null;
                const resolvedBio = senderProfile?.bio || null;
                const isChannelFeed = activeConversation.type !== 'dm';

                const actionButtons = (
                  <div
                    className={`flex shrink-0 items-center gap-0.5 rounded-lg px-1 py-0.5 transition-opacity ${
                      confirmDeleteId === msg.$id
                        ? 'opacity-100'
                        : 'opacity-0 focus-within:opacity-100 group-hover:opacity-100'
                    }`}
                  >
                    {confirmDeleteId === msg.$id ? (
                      <div className="flex items-center gap-1 rounded-lg border border-red-300/70 bg-red-50 px-1.5 py-0.5 text-[11px] dark:border-red-800/70 dark:bg-red-950/60">
                        <span className="font-medium text-red-700 dark:text-red-300">
                          ¿Borrar?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteMessage(msg.$id);
                          }}
                          disabled={deletingId === msg.$id}
                          className="rounded px-1.5 py-0.5 font-semibold text-red-700 hover:bg-red-200/70 dark:text-red-200 dark:hover:bg-red-900/60"
                        >
                          {deletingId === msg.$id ? '...' : 'Sí'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onCopyMessage(msg)}
                          title="Copiar texto"
                          aria-label="Copiar texto"
                          className="theme-hover-accent rounded-md p-1 text-slate-400 transition-colors"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onReplyMessage({
                              username: resolvedUsername,
                              snippet: getMessagePlainSnippet(msg.text),
                            })
                          }
                          title="Responder"
                          aria-label="Responder mensaje"
                          className="theme-hover-accent rounded-md p-1 text-slate-400 transition-colors"
                        >
                          <Reply className="h-3.5 w-3.5" />
                        </button>
                        {isOwn && !isTemp && parsed.body && (
                          <button
                            type="button"
                            onClick={() => onStartEdit(msg.$id)}
                            title="Editar mensaje"
                            aria-label="Editar mensaje"
                            className="theme-hover-accent rounded-md p-1 text-slate-400 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isOwn && !isTemp && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(msg.$id)}
                            disabled={deletingId === msg.$id}
                            title="Eliminar mensaje"
                            aria-label="Eliminar mensaje"
                            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                          >
                            {deletingId === msg.$id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );

                return (
                  <div key={msg.$id}>
                    {showDayDivider && (
                      <div
                        className={`${
                          compactMessages ? 'my-3' : 'my-5'
                        } flex justify-center`}
                      >
                        <span className="theme-panel-surface theme-border rounded-lg border px-3 py-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {dayLabel}
                        </span>
                      </div>
                    )}

                    {isOwn ? (
                      <div
                        className={`group flex flex-col items-end ${
                          isSameSender
                            ? 'mt-0.5'
                            : compactMessages
                              ? 'mt-1.5'
                              : 'mt-3'
                        }`}
                      >
                        <div className="flex w-full items-end justify-end gap-1.5">
                          {!meta && !isEditing && actionButtons}

                          <div
                            className={`max-w-[78%] rounded-2xl rounded-tr-sm text-white sm:max-w-[65%] ${
                              meta?.status === 'failed'
                                ? 'bg-red-600/90 ring-1 ring-red-400/70'
                                : 'nexo-accent-active'
                            } ${meta?.status === 'sending' ? 'opacity-80' : ''} ${
                              compactMessages ? 'px-3 py-1.5' : 'px-3.5 py-2'
                            }`}
                          >
                            {parsed.reply && (
                              <div className="mb-1.5 rounded-lg border-l-2 border-white/60 bg-black/15 px-2.5 py-1 text-[11px] leading-snug text-white/90">
                                <span className="font-semibold">
                                  @{parsed.reply.username}
                                </span>
                                <p className="line-clamp-2 opacity-90">
                                  {parsed.reply.snippet}
                                </p>
                              </div>
                            )}

                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      handleConfirmSaveEdit(msg);
                                    } else if (e.key === 'Escape') {
                                      onCancelEdit();
                                    }
                                  }}
                                  autoFocus
                                  className="w-full min-w-[200px] resize-none rounded-lg border border-white/30 bg-black/20 px-2.5 py-1.5 text-sm text-white placeholder:text-white/60 focus:border-white focus:outline-none"
                                />
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={onCancelEdit}
                                    className="inline-flex items-center gap-1 rounded-md bg-black/20 px-2 py-1 text-[11px] font-medium text-white hover:bg-black/30"
                                  >
                                    <X className="h-3 w-3" />
                                    <span>Cancelar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmSaveEdit(msg)}
                                    disabled={
                                      !editDraft.trim() || savingEditId === msg.$id
                                    }
                                    className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-white/90 disabled:opacity-50"
                                  >
                                    {savingEditId === msg.$id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Check className="h-3 w-3" />
                                    )}
                                    <span>Guardar</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {parsed.body && (
                                  <p
                                    className={`whitespace-pre-wrap break-words ${
                                      compactMessages
                                        ? 'text-sm leading-snug'
                                        : 'text-[15px] leading-relaxed'
                                    }`}
                                  >
                                    {parsed.body}
                                  </p>
                                )}
                                {parsed.imageUrls.map((imgUrl) => (
                                  <InlineMessageImage
                                    key={imgUrl}
                                    url={imgUrl}
                                    isOwn
                                    onPreview={onPreviewImage}
                                  />
                                ))}
                              </>
                            )}

                            <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-white/85">
                              {edited && (
                                <span className="italic opacity-85">
                                  (editado)
                                </span>
                              )}
                              <time
                                dateTime={msgDate}
                                className="font-mono tabular-nums"
                              >
                                {formatMessageTime(msgDate)}
                              </time>
                              {meta?.status === 'sending' ? (
                                <Clock className="h-3 w-3 opacity-85" />
                              ) : meta?.status === 'failed' ? (
                                <AlertCircle className="h-3.5 w-3.5 text-white" />
                              ) : activeConversation.type === 'dm' ? (
                                <CheckCheck className="h-3.5 w-3.5" />
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {meta?.status === 'failed' && (
                          <div className="mt-1 flex flex-wrap items-center justify-end gap-2 text-[11px] text-red-600 dark:text-red-400">
                            <span>{meta.error || 'No se pudo enviar'}</span>
                            <button
                              type="button"
                              onClick={() => onRetryMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-200 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reintentar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDiscardMessage(msg.$id)}
                              className="rounded-md px-1.5 py-0.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-white/10"
                            >
                              Descartar
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        className={`group flex items-start gap-2.5 ${
                          isSameSender
                            ? 'mt-0.5'
                            : compactMessages
                              ? 'mt-1.5'
                              : 'mt-3'
                        }`}
                      >
                        {!isSameSender ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProfileCard({
                                uid: msg.senderId,
                                username: resolvedUsername,
                                displayName: resolvedDisplayName || undefined,
                                avatarUrl: resolvedAvatarUrl,
                                bio: resolvedBio,
                              })
                            }
                            title={`Ver perfil de ${
                              resolvedDisplayName || `@${resolvedUsername}`
                            }`}
                            className="mt-0.5 shrink-0 transition-transform hover:scale-105 focus:outline-none"
                          >
                            <UserAvatar
                              name={avatarName}
                              avatarUrl={resolvedAvatarUrl}
                              size="sm"
                            />
                          </button>
                        ) : isChannelFeed ? (
                          <div className="w-8 shrink-0" />
                        ) : null}

                        <div
                          className={`theme-panel-surface theme-border max-w-[78%] rounded-2xl rounded-tl-sm border text-slate-900 dark:text-slate-100 sm:max-w-[65%] ${
                            compactMessages ? 'px-3 py-1.5' : 'px-3.5 py-2.5'
                          }`}
                        >
                          {isChannelFeed && !isSameSender && (
                            <div className="mb-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenProfileCard({
                                    uid: msg.senderId,
                                    username: resolvedUsername,
                                    displayName: resolvedDisplayName || undefined,
                                    avatarUrl: resolvedAvatarUrl,
                                    bio: resolvedBio,
                                  })
                                }
                                title={`Ver perfil de ${resolvedDisplayName}`}
                                className="text-left group hover:opacity-90 focus:outline-none"
                              >
                                <MessageBannerHeader
                                  bannerUrl={senderProfile?.bannerUrl}
                                  displayName={resolvedDisplayName}
                                />
                              </button>
                            </div>
                          )}

                          {parsed.reply && (
                            <div className="theme-elevated-surface nexo-accent-tint-border mb-1.5 rounded-lg border-l-2 px-2.5 py-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                              <span className="theme-accent-text font-semibold">
                                @{parsed.reply.username}
                              </span>
                              <p className="line-clamp-2 opacity-90">
                                {parsed.reply.snippet}
                              </p>
                            </div>
                          )}

                          {parsed.body && (
                            <p
                              className={`whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200 ${
                                compactMessages
                                  ? 'text-sm leading-snug'
                                  : 'text-[15px] leading-relaxed'
                              }`}
                            >
                              {parsed.body}
                            </p>
                          )}

                          {parsed.imageUrls.map((imgUrl) => (
                            <InlineMessageImage
                              key={imgUrl}
                              url={imgUrl}
                              isOwn={false}
                              onPreview={onPreviewImage}
                            />
                          ))}

                          <div className="mt-0.5 flex items-center justify-end gap-1.5">
                            {edited && (
                              <span className="text-[11px] italic text-slate-400 dark:text-slate-500">
                                (editado)
                              </span>
                            )}
                            <time
                              dateTime={msgDate}
                              className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500"
                            >
                              {formatMessageTime(msgDate)}
                            </time>
                          </div>
                        </div>

                        <div className="self-center">{actionButtons}</div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      {unreadBelowCount > 0 && (
        <button
          type="button"
          onClick={onJumpToBottom}
          className="theme-btn-primary theme-focus-ring absolute bottom-4 right-5 z-20 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-105"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          <span>
            {unreadBelowCount === 1
              ? '1 mensaje nuevo'
              : `${unreadBelowCount} mensajes nuevos`}
          </span>
        </button>
      )}
    </div>
  );
}
