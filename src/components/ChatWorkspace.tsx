import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type { Models } from 'appwrite';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Hash,
  KeyRound,
  Loader2,
  Lock,
  Megaphone,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Settings2,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import type { AppSettings } from '../lib/appSettings';
import {
  acceptFriendRequest,
  buildDmChatId,
  buildLegacyDmChatId,
  buildServerChannelChatId,
  DEFAULT_MESSAGES_PAGE_SIZE,
  deleteChannel,
  deleteFriendshipRow,
  deleteMessageRow,
  deleteServerChannel,
  findUserByExactUsername,
  getChannelChatId,
  getProfileByUid,
  getServerInviteCode,
  isDmMessageBetween,
  isSocialRowActive,
  leaveServerMembership,
  listActiveSocialRowsForUsers,
  listAllServerChannelsForServers,
  listChannels,
  listLatestMessagesByChat,
  listMessagesPageByChat,
  listServerChannels,
  listUserFriendshipsWithProfiles,
  listUserServers,
  normalizeUsername,
  sendDirectMessage,
  sendFriendRequest,
  sendMessage,
  subscribeToRealtime,
  updateMessageRow,
  updateUserLastReadJson,
  uploadMedia,
  validateUsernameFormat,
} from '../services/nexoService';
import { subscribeTyping, sendTyping, type TypingPayload } from '../services/nexo/typingService';
import type {
  ActiveConversation,
  ChannelRow,
  FriendshipEntry,
  MessageRow,
  RealtimeStatus,
  ServerChannelRow,
  ServerMembership,
  ServerRole,
  ServerRow,
  SocialRow,
  UserProfileRow,
} from '../types/nexochat';
import { AddContactModal } from './AddContactModal';
import { AppSettingsModal } from './AppSettingsModal';
import { BrandMark, UserAvatar } from './BrandMark';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateServerChannelModal } from './CreateServerChannelModal';
import { ErrorBanner } from './ErrorBanner';
import { FriendNoteViewerModal } from './FriendNoteViewerModal';
import { ProfileAvatarViewerModal } from './ProfileAvatarViewerModal';
import { ProfileSettingsView } from './ProfileSettingsView';
import { ServerModal } from './ServerModal';
import { ServerSettingsView } from './ServerSettingsView';
import {
  NoteEditorModal,
  StatusComposerModal,
  StatusViewerModal,
  type StatusUserGroup,
} from './SocialModals';
import { ToastStack, type ToastItem, type ToastTone } from './ToastStack';
import { UserProfileCardModal } from './UserProfileCardModal';
import { ChatComposer } from './chat/ChatComposer';
import { ServerAvatarBadge, StatusCircleContent } from './chat/ChatPrimitives';
import { CurrentUserFooter } from './chat/CurrentUserFooter';
import { MessageFeed, type ClientMessageMeta } from './chat/MessageFeed';
import { ServerRail } from './chat/ServerRail';
import {
  cleanNameForCompare,
  composeMessageWithExtras,
  formatChannelDate,
  formatUnreadBadge,
  getLastReadStorageKey,
  getMessageTimestampMs,
  getServerInitials,
  loadLastReadMap,
  mergeLastReadMaps,
  parseLastReadJson,
  parseMessageContent,
  saveLastReadMap,
  serializeLastReadMapToIsoJson,
  type FriendSocialTrayItem,
  type FriendsTab,
  type HomeTab,
  type LastReadMap,
  type ReplyQuote,
  type WorkspaceScope,
} from './chat/chatHelpers';
import {
  enqueueOfflineMessage,
  removeOfflineMessage,
  getOfflineMessagesForChat,
} from './chat/offlineQueue';

interface ChatWorkspaceProps {
  accountUser: Models.User<Models.Preferences>;
  profile: UserProfileRow;
  onProfileUpdated: (profile: UserProfileRow) => void;
  onSignOut: () => void;
  appSettings: AppSettings;
  onUpdateAppSettings: (patch: Partial<AppSettings>) => void;
}

export function ChatWorkspace({
  accountUser,
  profile,
  onProfileUpdated,
  onSignOut,
  appSettings,
  onUpdateAppSettings,
}: ChatWorkspaceProps) {
  const [workspaceScope, setWorkspaceScope] = useState<WorkspaceScope>({
    mode: 'home',
    tab: 'chats',
  });
  const [activeConversation, setActiveConversation] =
    useState<ActiveConversation | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  // Modals
  const [addingContact, setAddingContact] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [creatingServerChannel, setCreatingServerChannel] = useState(false);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  const [viewingServerForIcon, setViewingServerForIcon] =
    useState<ServerRow | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [viewingFriendNote, setViewingFriendNote] = useState<{
    user: UserProfileRow;
    note: SocialRow;
  } | null>(null);
  const [composingStatus, setComposingStatus] = useState(false);
  const [viewingStatusUserId, setViewingStatusUserId] = useState<string | null>(
    null
  );
  const [viewedStatusIds, setViewedStatusIds] = useState<
    Record<string, boolean>
  >({});
  const [socialRows, setSocialRows] = useState<SocialRow[]>([]);
  const [socialNowMs, setSocialNowMs] = useState(() => Date.now());
  const [userProfilesCache, setUserProfilesCache] = useState<
    Record<string, UserProfileRow>
  >({});
  const [viewingProfile, setViewingProfile] = useState<{
    user: UserProfileRow;
    initialFriendship?: FriendshipEntry | null;
    serverContext?: {
      serverId: string;
      serverName: string;
      ownerId?: string;
      initialRole?: ServerRole | string;
    } | null;
  } | null>(null);
  const [copiedUsername, setCopiedUsername] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Discord-style Friendships (Amistades table)
  const [friendsTab, setFriendsTab] = useState<FriendsTab>('all');
  const [friendships, setFriendships] = useState<FriendshipEntry[]>([]);
  const [friendshipsLoading, setFriendshipsLoading] = useState(true);
  const [friendshipsError, setFriendshipsError] =
    useState<FormattedAppwriteError | null>(null);
  const [friendshipBusyId, setFriendshipBusyId] = useState<string | null>(null);
  const [friendsNotice, setFriendsNotice] = useState<string | null>(null);

  // Inline "Añadir amigo" tab state
  const [addFriendInput, setAddFriendInput] = useState('');
  const [addFriendSearching, setAddFriendSearching] = useState(false);
  const [addFriendSending, setAddFriendSending] = useState(false);
  const [addFriendFound, setAddFriendFound] = useState<UserProfileRow | null>(
    null
  );
  const [addFriendInfo, setAddFriendInfo] = useState<string | null>(null);
  const [addFriendSuccess, setAddFriendSuccess] = useState<string | null>(null);
  const [addFriendError, setAddFriendError] =
    useState<FormattedAppwriteError | null>(null);

  const [unreadCountsByThread, setUnreadCountsByThread] = useState<
    Record<string, number>
  >({});

  // Public User Channels (Canales table)
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] =
    useState<FormattedAppwriteError | null>(null);
  const [deletingChannelId, setDeletingChannelId] = useState<string | null>(null);

  // Discord-style Servers & Server Channels (indexed by serverId so all servers stay updated)
  const [servers, setServers] = useState<ServerMembership[]>([]);
  const [serversLoading, setServersLoading] = useState(true);
  const [serversError, setServersError] =
    useState<FormattedAppwriteError | null>(null);
  const [serverChannelsByServerId, setServerChannelsByServerId] = useState<
    Record<string, ServerChannelRow[]>
  >({});
  const [serverChannelsLoading, setServerChannelsLoading] = useState(false);
  const [serverChannelsError, setServerChannelsError] =
    useState<FormattedAppwriteError | null>(null);
  const [deletingServerChannelId, setDeletingServerChannelId] = useState<
    string | null
  >(null);
  const [leavingServerId, setLeavingServerId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');

  // Messages (Mensajes) with cursor pagination
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] =
    useState<FormattedAppwriteError | null>(null);
  const [messagesHasMore, setMessagesHasMore] = useState(false);
  const [messagesCursor, setMessagesCursor] = useState<string | null>(null);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<FormattedAppwriteError | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingEditId, setSavingEditId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyQuote | null>(null);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(
    null
  );
  const [pendingImageName, setPendingImageName] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [clientMessageMeta, setClientMessageMeta] = useState<
    Record<string, ClientMessageMeta>
  >({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Map<string, string>>(new Map());

  // Centralized timer & lifecycle refs for guaranteed cleanup on unmount/switch
  const isMountedRef = useRef(true);
  const socialExpiryIntervalRef = useRef<number | null>(null);
  const unreadSyncTimeoutRef = useRef<number | null>(null);
  const pollingIntervalRef = useRef<number | null>(null);
  const copyUsernameTimeoutRef = useRef<number | null>(null);
  const copyInviteTimeoutRef = useRef<number | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const pendingImagePreviewRef = useRef<string | null>(null);
  pendingImagePreviewRef.current = pendingImagePreview;
  const lastTypingSentRef = useRef<number>(0);
  const typingStopTimeoutRef = useRef<number | null>(null);
  const typingCleanIntervalRef = useRef<number | null>(null);
  const failedPayloadsRef = useRef<
    Map<
      string,
      {
        chatId: string;
        type: ActiveConversation['type'];
        receiverId?: string;
        rawBody: string;
        reply: ReplyQuote | null;
        imageFile: File | null;
      }
    >
  >(new Map());
  const skipNextAutoScrollRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const prevChatIdForScrollRef = useRef<string | null>(null);
  const loadOlderMessagesRef = useRef<() => void>(() => {});
  const dispatchOptimisticMessageRef = useRef<
    (params: {
      tempId: string;
      chatId: string;
      type: ActiveConversation['type'];
      receiverId?: string;
      rawBody: string;
      reply: ReplyQuote | null;
      imageFile: File | null;
    }) => Promise<void>
  >(async () => {});

  // Realtime WebSocket state
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeStatus>('connecting');

  const activeServerMembership = useMemo(() => {
    if (workspaceScope.mode !== 'server') return null;
    return (
      servers.find((m) => m.server.$id === workspaceScope.serverId) ?? null
    );
  }, [workspaceScope, servers]);

  const activeServerId =
    workspaceScope.mode === 'server' ? workspaceScope.serverId : null;
  const activeServerIdRef = useRef<string | null>(activeServerId);
  activeServerIdRef.current = activeServerId;

  const serverChannels = useMemo(
    () => (activeServerId ? serverChannelsByServerId[activeServerId] ?? [] : []),
    [activeServerId, serverChannelsByServerId]
  );

  const setServerChannelsForServer = useCallback(
    (
      serverId: string,
      updater:
        | ServerChannelRow[]
        | ((prev: ServerChannelRow[]) => ServerChannelRow[])
    ) => {
      setServerChannelsByServerId((prev) => {
        const current = prev[serverId] ?? [];
        const nextList =
          typeof updater === 'function' ? updater(current) : updater;
        return {
          ...prev,
          [serverId]: nextList,
        };
      });
    },
    []
  );

  const activeThreadKey = activeConversation
    ? activeConversation.type === 'dm'
      ? `dm_${activeConversation.peer.uid}`
      : `channel_${activeConversation.channel.$id}`
    : null;

  const activeChatId = activeConversation
    ? activeConversation.type === 'channel'
      ? getChannelChatId(activeConversation.channel.$id)
      : activeConversation.type === 'server-channel'
        ? buildServerChannelChatId(
            activeConversation.server.$id,
            activeConversation.channel.$id
          )
        : activeConversation.chatId
    : null;

  const activeLegacyDmId =
    activeConversation?.type === 'dm'
      ? buildLegacyDmChatId(profile.uid, activeConversation.peer.uid)
      : undefined;

  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;

  const activeLegacyDmIdRef = useRef<string | undefined>(activeLegacyDmId);
  activeLegacyDmIdRef.current = activeLegacyDmId;

  const activeThreadKeyRef = useRef<string | null>(activeThreadKey);
  activeThreadKeyRef.current = activeThreadKey;

  const mobileShowChatRef = useRef<boolean>(mobileShowChat);
  mobileShowChatRef.current = mobileShowChat;

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastReadMapRef = useRef<LastReadMap>(
    mergeLastReadMaps(
      loadLastReadMap(profile.uid),
      parseLastReadJson(profile.lastReadJson)
    )
  );
  const lastReadSyncTimerRef = useRef<number | null>(null);
  const lastReadDirtyRef = useRef<boolean>(false);
  const lastReadSyncInFlightRef = useRef<boolean>(false);
  const lastReadResyncQueuedRef = useRef<boolean>(false);
  const lastSyncedLastReadJsonRef = useRef<string>(
    serializeLastReadMapToIsoJson(parseLastReadJson(profile.lastReadJson))
  );
  const lastReadProfileUidRef = useRef<string>(profile.uid);
  lastReadProfileUidRef.current = profile.uid;
  const lastReadProfileRowIdRef = useRef<string>(profile.$id);
  lastReadProfileRowIdRef.current = profile.$id;
  const mergedLastReadUidRef = useRef<string | null>(null);
  const prevActiveThreadKeyRef = useRef<string | null>(activeThreadKey);
  const prevMobileShowChatRef = useRef<boolean>(mobileShowChat);
  const unreadMsgsByThreadRef = useRef<Record<string, Record<string, number>>>(
    {}
  );

  const flushLastReadSync = useCallback(async () => {
    if (lastReadSyncTimerRef.current !== null) {
      window.clearTimeout(lastReadSyncTimerRef.current);
      lastReadSyncTimerRef.current = null;
    }
    if (!lastReadDirtyRef.current) return;

    const serialized = serializeLastReadMapToIsoJson(lastReadMapRef.current);
    if (serialized === lastSyncedLastReadJsonRef.current) {
      lastReadDirtyRef.current = false;
      return;
    }

    if (lastReadSyncInFlightRef.current) {
      lastReadResyncQueuedRef.current = true;
      return;
    }

    const rowId = lastReadProfileRowIdRef.current;
    const uid = lastReadProfileUidRef.current;
    if (!rowId || !uid) return;

    lastReadSyncInFlightRef.current = true;
    lastReadDirtyRef.current = false;

    try {
      await updateUserLastReadJson(rowId, serialized);
      if (lastReadProfileUidRef.current === uid) {
        lastSyncedLastReadJsonRef.current = serialized;
      }
    } catch {
      if (lastReadProfileUidRef.current === uid) {
        lastReadDirtyRef.current = true;
      }
    } finally {
      lastReadSyncInFlightRef.current = false;
      if (
        lastReadResyncQueuedRef.current &&
        lastReadProfileUidRef.current === uid
      ) {
        lastReadResyncQueuedRef.current = false;
        if (lastReadDirtyRef.current) {
          void flushLastReadSyncRef.current();
        }
      }
    }
  }, []);

  const flushLastReadSyncRef = useRef<() => Promise<void>>(flushLastReadSync);
  flushLastReadSyncRef.current = flushLastReadSync;

  const scheduleLastReadSync = useCallback((delayMs = 3500) => {
    const serialized = serializeLastReadMapToIsoJson(lastReadMapRef.current);
    if (serialized === lastSyncedLastReadJsonRef.current) {
      if (lastReadSyncTimerRef.current !== null) {
        window.clearTimeout(lastReadSyncTimerRef.current);
        lastReadSyncTimerRef.current = null;
      }
      lastReadDirtyRef.current = false;
      return;
    }

    lastReadDirtyRef.current = true;
    if (lastReadSyncTimerRef.current !== null) {
      window.clearTimeout(lastReadSyncTimerRef.current);
    }
    lastReadSyncTimerRef.current = window.setTimeout(() => {
      lastReadSyncTimerRef.current = null;
      void flushLastReadSyncRef.current();
    }, delayMs);
  }, []);

  useEffect(() => {
    const remote = parseLastReadJson(profile.lastReadJson);
    const remoteSerialized = serializeLastReadMapToIsoJson(remote);
    const isDifferentUser = mergedLastReadUidRef.current !== profile.uid;

    if (isDifferentUser) {
      if (lastReadSyncTimerRef.current !== null) {
        window.clearTimeout(lastReadSyncTimerRef.current);
        lastReadSyncTimerRef.current = null;
      }
      lastReadDirtyRef.current = false;
      lastReadResyncQueuedRef.current = false;

      const local = loadLastReadMap(profile.uid);
      const merged = mergeLastReadMaps(local, remote);
      const mergedSerialized = serializeLastReadMapToIsoJson(merged);

      lastReadMapRef.current = merged;
      lastSyncedLastReadJsonRef.current = remoteSerialized;
      mergedLastReadUidRef.current = profile.uid;
      saveLastReadMap(profile.uid, merged);

      unreadMsgsByThreadRef.current = {};
      setUnreadCountsByThread({});

      if (mergedSerialized !== remoteSerialized) {
        scheduleLastReadSync(3500);
      }
      return;
    }

    if (remoteSerialized !== lastSyncedLastReadJsonRef.current) {
      const merged = mergeLastReadMaps(
        mergeLastReadMaps(lastReadMapRef.current, loadLastReadMap(profile.uid)),
        remote
      );
      const mergedSerialized = serializeLastReadMapToIsoJson(merged);
      lastReadMapRef.current = merged;
      lastSyncedLastReadJsonRef.current = remoteSerialized;
      saveLastReadMap(profile.uid, merged);

      if (mergedSerialized !== remoteSerialized) {
        scheduleLastReadSync(3500);
      }
    }
  }, [profile.uid, profile.lastReadJson, scheduleLastReadSync]);

  // Flush pending lastReadJson writes when leaving a room or hiding/unloading the tab
  useEffect(() => {
    const leftThread =
      prevActiveThreadKeyRef.current !== null &&
      prevActiveThreadKeyRef.current !== activeThreadKey;
    const closedMobileChat =
      prevMobileShowChatRef.current && !mobileShowChat;

    if (leftThread || closedMobileChat) {
      void flushLastReadSync();
    }

    prevActiveThreadKeyRef.current = activeThreadKey;
    prevMobileShowChatRef.current = mobileShowChat;
  }, [activeThreadKey, mobileShowChat, flushLastReadSync]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      void flushLastReadSyncRef.current();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushLastReadSyncRef.current();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastTone, message: string, durationMs = 3400) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        if (isMountedRef.current) {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  const clearPendingImage = useCallback(() => {
    if (pendingImagePreviewRef.current) {
      try {
        URL.revokeObjectURL(pendingImagePreviewRef.current);
      } catch {
        // Ignore revoke errors
      }
      pendingImagePreviewRef.current = null;
    }
    setPendingImageFile(null);
    setPendingImagePreview(null);
    setPendingImageName(null);
  }, []);

  const handleScrollFeed = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setUnreadBelowCount(0);
    }

    // Auto-trigger loading older messages when user scrolls or pulls near top (<80px)
    if (
      el.scrollTop < 80 &&
      messagesHasMore &&
      !loadingOlderMessages &&
      !inChatSearchQuery.trim()
    ) {
      loadOlderMessagesRef.current();
    }
  }, [messagesHasMore, loadingOlderMessages, inChatSearchQuery]);

  const handleJumpToBottom = useCallback(() => {
    isNearBottomRef.current = true;
    setUnreadBelowCount(0);
    messagesEndRef.current?.scrollIntoView({
      behavior: appSettings.reduceMotion ? 'auto' : 'smooth',
    });
  }, [appSettings.reduceMotion]);

  const recomputeUnreadCounts = useCallback(() => {
    const next: Record<string, number> = {};
    for (const [threadKey, msgMap] of Object.entries(
      unreadMsgsByThreadRef.current
    )) {
      const count = Object.keys(msgMap).length;
      if (count > 0) {
        next[threadKey] = count;
      }
    }
    setUnreadCountsByThread(next);
  }, []);

  const isThreadCurrentlyVisible = useCallback((threadKey: string): boolean => {
    if (activeThreadKeyRef.current !== threadKey) return false;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return mobileShowChatRef.current;
    }
    return true;
  }, []);

  const markThreadAsRead = useCallback(
    (threadKey: string, latestMessageTs = 0) => {
      const prevTs = lastReadMapRef.current[threadKey] ?? 0;
      const nextTs = Math.max(Date.now(), latestMessageTs, prevTs);
      if (nextTs > prevTs || lastReadMapRef.current[threadKey] === undefined) {
        lastReadMapRef.current = {
          ...lastReadMapRef.current,
          [threadKey]: nextTs,
        };
        saveLastReadMap(profile.uid, lastReadMapRef.current);
        scheduleLastReadSync(3500);
      }
      if (unreadMsgsByThreadRef.current[threadKey]) {
        delete unreadMsgsByThreadRef.current[threadKey];
        recomputeUnreadCounts();
      }
    },
    [profile.uid, recomputeUnreadCounts, scheduleLastReadSync]
  );

  const handleClearLocalReadCache = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(getLastReadStorageKey(profile.uid));
      }
    } catch {
      // Ignore storage failures
    }
    if (lastReadSyncTimerRef.current !== null) {
      window.clearTimeout(lastReadSyncTimerRef.current);
      lastReadSyncTimerRef.current = null;
    }
    lastReadDirtyRef.current = false;
    lastReadMapRef.current = {};
    unreadMsgsByThreadRef.current = {};
    recomputeUnreadCounts();
  }, [profile.uid, recomputeUnreadCounts]);

  const acceptedFriendships = useMemo(
    () => friendships.filter((f) => f.friendship.status === 'accepted'),
    [friendships]
  );

  const incomingPending = useMemo(
    () =>
      friendships.filter(
        (f) => f.friendship.status === 'pending' && f.direction === 'incoming'
      ),
    [friendships]
  );

  const outgoingPending = useMemo(
    () =>
      friendships.filter(
        (f) => f.friendship.status === 'pending' && f.direction === 'outgoing'
      ),
    [friendships]
  );

  const acceptedFriendUids = useMemo(
    () => new Set(acceptedFriendships.map((f) => f.peer.uid)),
    [acceptedFriendships]
  );

  const acceptedFriendUidsRef = useRef(acceptedFriendUids);
  acceptedFriendUidsRef.current = acceptedFriendUids;

  const serverChannelByChatIdRef = useRef<Map<string, ServerChannelRow>>(
    new Map()
  );
  const allServerChannels = useMemo(() => {
    const list: ServerChannelRow[] = [];
    const map = new Map<string, ServerChannelRow>();
    for (const membership of servers) {
      const chs = serverChannelsByServerId[membership.server.$id] ?? [];
      for (const ch of chs) {
        list.push(ch);
        map.set(buildServerChannelChatId(ch.serverId, ch.$id), ch);
      }
    }
    serverChannelByChatIdRef.current = map;
    return list;
  }, [servers, serverChannelsByServerId]);

  const joinedServerIdsRef = useRef<Set<string>>(new Set());
  joinedServerIdsRef.current = useMemo(
    () => new Set(servers.map((m) => m.server.$id)),
    [servers]
  );

  const profilesByUid = useMemo(() => {
    const map = new Map<string, UserProfileRow>();
    map.set(profile.uid, profile);
    for (const f of friendships) {
      map.set(f.peer.uid, f.peer);
    }
    for (const [uid, u] of Object.entries(userProfilesCache)) {
      if (!map.has(uid)) {
        map.set(uid, u);
      }
    }
    return map;
  }, [friendships, profile, userProfilesCache]);

  const profilesByUsername = useMemo(() => {
    const map = new Map<string, UserProfileRow>();
    for (const p of profilesByUid.values()) {
      if (p.username) {
        map.set(normalizeUsername(p.username), p);
      }
    }
    return map;
  }, [profilesByUid]);

  const watchedSocialUserIds = useMemo(
    () => [profile.uid, ...acceptedFriendships.map((f) => f.peer.uid)],
    [profile.uid, acceptedFriendships]
  );
  const watchedSocialUserIdsRef = useRef<Set<string>>(new Set());
  watchedSocialUserIdsRef.current = useMemo(
    () => new Set(watchedSocialUserIds),
    [watchedSocialUserIds]
  );

  const activeSocialRows = useMemo(
    () => socialRows.filter((row) => isSocialRowActive(row, socialNowMs)),
    [socialRows, socialNowMs]
  );

  const notesByUserId = useMemo(() => {
    const map: Record<string, SocialRow> = {};
    for (const row of activeSocialRows) {
      if (row.type !== 'notes' || !row.content?.trim()) continue;
      if (!map[row.userId]) {
        map[row.userId] = row;
      }
    }
    return map;
  }, [activeSocialRows]);

  const statusesByUserId = useMemo(() => {
    const map: Record<string, SocialRow[]> = {};
    for (const row of activeSocialRows) {
      if (row.type !== 'status') continue;
      if (!row.content?.trim() && !row.mediaUrl?.trim()) continue;
      if (!map[row.userId]) {
        map[row.userId] = [];
      }
      map[row.userId].push(row);
    }
    for (const uid of Object.keys(map)) {
      map[uid].sort(
        (a, b) =>
          new Date(a.$createdAt || 0).getTime() -
          new Date(b.$createdAt || 0).getTime()
      );
    }
    return map;
  }, [activeSocialRows]);

  const myActiveNote = notesByUserId[profile.uid] ?? null;
  const myActiveStatuses = statusesByUserId[profile.uid] ?? [];

  const friendSocialTrayItems = useMemo<FriendSocialTrayItem[]>(() => {
    const items: FriendSocialTrayItem[] = [];

    for (const f of acceptedFriendships) {
      const peer = f.peer;
      if (!peer || peer.uid === profile.uid) continue;

      const statuses = statusesByUserId[peer.uid] ?? [];
      const note = notesByUserId[peer.uid] ?? null;

      if (statuses.length > 0) {
        const latestStatus = statuses[statuses.length - 1];
        const latestAt = new Date(latestStatus?.$createdAt || 0).getTime();
        items.push({
          kind: 'status',
          user: peer,
          statuses,
          latestAt,
        });
      } else if (
        appSettings.showFriendNotesInStatusRow &&
        note &&
        note.content?.trim()
      ) {
        const latestAt = new Date(note.$createdAt || 0).getTime();
        items.push({
          kind: 'note',
          user: peer,
          note,
          latestAt,
        });
      }
    }

    return items.sort((a, b) => {
      const aUnviewed =
        a.kind === 'status' && a.statuses.some((s) => !viewedStatusIds[s.$id]);
      const bUnviewed =
        b.kind === 'status' && b.statuses.some((s) => !viewedStatusIds[s.$id]);

      if (aUnviewed && !bUnviewed) return -1;
      if (!aUnviewed && bUnviewed) return 1;

      return b.latestAt - a.latestAt;
    });
  }, [
    acceptedFriendships,
    profile.uid,
    statusesByUserId,
    notesByUserId,
    viewedStatusIds,
    appSettings.showFriendNotesInStatusRow,
  ]);

  const friendStatusUsers = useMemo(() => {
    return friendSocialTrayItems
      .filter(
        (
          item
        ): item is Extract<FriendSocialTrayItem, { kind: 'status' }> =>
          item.kind === 'status'
      )
      .map((item) => ({
        user: item.user,
        statuses: item.statuses,
      }));
  }, [friendSocialTrayItems]);

  const statusViewerGroups = useMemo<StatusUserGroup[]>(() => {
    const list: StatusUserGroup[] = [];
    if (myActiveStatuses.length > 0) {
      list.push({ user: profile, statuses: myActiveStatuses });
    }
    for (const item of friendStatusUsers) {
      list.push(item);
    }
    return list;
  }, [myActiveStatuses, profile, friendStatusUsers]);

  const unreadByUid = useMemo(() => {
    const map: Record<string, number> = {};
    for (const f of acceptedFriendships) {
      const count = unreadCountsByThread[`dm_${f.peer.uid}`] || 0;
      if (count > 0) {
        map[f.peer.uid] = count;
      }
    }
    return map;
  }, [acceptedFriendships, unreadCountsByThread]);

  const unreadByChannelId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [threadKey, count] of Object.entries(unreadCountsByThread)) {
      if (threadKey.startsWith('channel_') && count > 0) {
        map[threadKey.slice('channel_'.length)] = count;
      }
    }
    return map;
  }, [unreadCountsByThread]);

  const unreadByServerId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const membership of servers) {
      const srvId = membership.server.$id;
      const chs = serverChannelsByServerId[srvId] ?? [];
      let total = 0;
      for (const ch of chs) {
        total += unreadByChannelId[ch.$id] || 0;
      }
      if (total > 0) {
        map[srvId] = total;
      }
    }
    return map;
  }, [servers, serverChannelsByServerId, unreadByChannelId]);

  const unreadFriendsList = useMemo(() => {
    return Object.entries(unreadByUid)
      .filter(([uid, count]) => count > 0 && acceptedFriendUids.has(uid))
      .map(([uid, count]) => ({
        uid,
        count,
        peer: profilesByUid.get(uid)!,
      }))
      .filter((item) => Boolean(item.peer));
  }, [unreadByUid, acceptedFriendUids, profilesByUid]);

  const filteredAcceptedFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return acceptedFriendships;
    return acceptedFriendships.filter(
      (f) =>
        f.peer.username.toLowerCase().includes(q) ||
        (f.peer.displayName || '').toLowerCase().includes(q)
    );
  }, [acceptedFriendships, searchQuery]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^[#@]+/, '');
    if (!q) return channels;
    return channels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        (ch.description || '').toLowerCase().includes(q) ||
        (ch.ownerUsername || '').toLowerCase().includes(q)
    );
  }, [channels, searchQuery]);

  const myChannels = useMemo(
    () => filteredChannels.filter((ch) => ch.ownerId === profile.uid),
    [filteredChannels, profile.uid]
  );

  const otherUsersChannels = useMemo(
    () => filteredChannels.filter((ch) => ch.ownerId !== profile.uid),
    [filteredChannels, profile.uid]
  );

  const loadFriendships = useCallback(async () => {
    setFriendshipsLoading(true);
    setFriendshipsError(null);
    try {
      const list = await listUserFriendshipsWithProfiles(profile.uid);
      setFriendships(list);
    } catch (err) {
      setFriendshipsError(
        formatAppwriteError(err, 'No se pudieron cargar tus amistades')
      );
    } finally {
      setFriendshipsLoading(false);
    }
  }, [profile.uid]);

  const loadSocialRows = useCallback(async () => {
    try {
      const rows = await listActiveSocialRowsForUsers(watchedSocialUserIds);
      setSocialNowMs(Date.now());
      setSocialRows(rows);
    } catch {
      // Keep existing social state if transient fetch fails
    }
  }, [watchedSocialUserIds]);

  const loadChannels = useCallback(async () => {
    setChannelsLoading(true);
    setChannelsError(null);
    try {
      const list = await listChannels();
      setChannels(list);
    } catch (err) {
      setChannelsError(formatAppwriteError(err, 'No se pudieron cargar los canales'));
    } finally {
      setChannelsLoading(false);
    }
  }, []);

  const loadServers = useCallback(async () => {
    setServersLoading(true);
    setServersError(null);
    try {
      const list = await listUserServers(profile.uid);
      setServers(list);
      if (list.length > 0) {
        const allChannels = await listAllServerChannelsForServers(
          list.map((m) => m.server.$id)
        );
        const grouped: Record<string, ServerChannelRow[]> = {};
        for (const m of list) {
          grouped[m.server.$id] = [];
        }
        for (const ch of allChannels) {
          if (!grouped[ch.serverId]) {
            grouped[ch.serverId] = [];
          }
          grouped[ch.serverId].push(ch);
        }
        setServerChannelsByServerId(grouped);
      } else {
        setServerChannelsByServerId({});
      }
    } catch (err) {
      setServersError(
        formatAppwriteError(err, 'No se pudieron cargar tus servidores')
      );
    } finally {
      setServersLoading(false);
    }
  }, [profile.uid]);

  const loadChannelsForServer = useCallback(
    async (server: ServerRow, autoSelectFirst = false) => {
      setServerChannelsLoading(true);
      setServerChannelsError(null);
      try {
        const list = await listServerChannels(server.$id);
        setServerChannelsForServer(server.$id, list);
        if (activeServerIdRef.current === server.$id) {
          if (autoSelectFirst && list.length > 0) {
            const preferred =
              list.find((ch) => ch.name.toLowerCase() === 'general') ?? list[0];
            setActiveConversation({
              type: 'server-channel',
              server,
              channel: preferred,
            });
          }
        }
      } catch (err) {
        if (activeServerIdRef.current === server.$id) {
          setServerChannelsError(
            formatAppwriteError(
              err,
              'No se pudieron cargar los canales del servidor'
            )
          );
        }
      } finally {
        if (activeServerIdRef.current === server.$id) {
          setServerChannelsLoading(false);
        }
      }
    },
    [setServerChannelsForServer]
  );

  const mergeUniqueMessages = useCallback(
    (existing: MessageRow[], incoming: MessageRow[]): MessageRow[] => {
      const byId = new Map<string, MessageRow>();
      for (const row of existing) {
        byId.set(row.$id, row);
      }
      for (const row of incoming) {
        byId.set(row.$id, row);
      }
      return Array.from(byId.values()).sort((a, b) => {
        const tA = new Date(a.$createdAt || a.createdAt).getTime();
        const tB = new Date(b.$createdAt || b.createdAt).getTime();
        return tA - tB;
      });
    },
    []
  );

  const loadMessages = useCallback(
    async (chatId: string, legacyChatId?: string, silent = false) => {
      if (!silent) {
        setMessagesLoading(true);
        setMessagesError(null);
        setMessagesHasMore(false);
        setMessagesCursor(null);
      }
      try {
        const page = await listMessagesPageByChat({
          chatId,
          legacyChatId,
          limit: DEFAULT_MESSAGES_PAGE_SIZE,
        });
        if (!isMountedRef.current || activeChatIdRef.current !== chatId) return;

        // Restore offline failed/queued messages for this chat if any
        const offlineItems = getOfflineMessagesForChat(chatId);
        let finalMessages = page.messages;
        if (offlineItems.length > 0) {
          const offlineMeta: Record<string, ClientMessageMeta> = {};
          const offlineRows: MessageRow[] = [];
          for (const item of offlineItems) {
            failedPayloadsRef.current.set(item.tempId, {
              chatId: item.chatId,
              type: item.type,
              receiverId: item.receiverId,
              rawBody: item.rawBody,
              reply: item.reply,
              imageFile: null,
            });
            offlineMeta[item.tempId] = {
              status: 'failed',
              error: 'Pendiente de envío offline. Reintentará automáticamente.',
            };
            const previewText = composeMessageWithExtras({
              text: item.rawBody,
              reply: item.reply,
              imageUrl: null,
            });
            offlineRows.push({
              $id: item.tempId,
              $sequence: '0',
              $tableId: '',
              $databaseId: '',
              $createdAt: item.createdAt,
              $updatedAt: item.createdAt,
              $permissions: [],
              chatId: item.chatId,
              senderId: item.senderId || profile.uid,
              senderUsername: item.senderUsername || profile.username,
              text: previewText || item.rawBody,
              createdAt: item.createdAt,
            });
          }
          setClientMessageMeta((prev) => ({ ...prev, ...offlineMeta }));
          finalMessages = mergeUniqueMessages(page.messages, offlineRows);
        }

        if (silent) {
          setMessages((prev) => {
            const merged = mergeUniqueMessages(prev, finalMessages);
            if (
              prev.length === merged.length &&
              prev.every(
                (m, idx) =>
                  m.$id === merged[idx].$id &&
                  m.$updatedAt === merged[idx].$updatedAt
              )
            ) {
              return prev;
            }
            return merged;
          });
        } else {
          setMessages(finalMessages);
          setMessagesHasMore(page.hasMore);
          setMessagesCursor(page.nextCursor);
        }
      } catch (err) {
        if (!silent && isMountedRef.current && activeChatIdRef.current === chatId) {
          setMessagesError(
            formatAppwriteError(err, 'No se pudieron cargar los mensajes')
          );
        }
      } finally {
        if (!silent && isMountedRef.current && activeChatIdRef.current === chatId) {
          setMessagesLoading(false);
        }
      }
    },
    [mergeUniqueMessages, profile.uid, profile.username]
  );

  const loadOlderMessages = useCallback(async () => {
    const chatId = activeChatIdRef.current;
    if (!chatId || !messagesHasMore || !messagesCursor || loadingOlderMessages) {
      return;
    }

    const container = scrollContainerRef.current;
    const prevScrollHeight = container ? container.scrollHeight : 0;
    const prevScrollTop = container ? container.scrollTop : 0;

    setLoadingOlderMessages(true);
    setMessagesError(null);
    skipNextAutoScrollRef.current = true;
    try {
      const page = await listMessagesPageByChat({
        chatId,
        legacyChatId: activeLegacyDmIdRef.current,
        limit: DEFAULT_MESSAGES_PAGE_SIZE,
        cursorAfter: messagesCursor,
      });
      if (!isMountedRef.current || activeChatIdRef.current !== chatId) return;

      setMessages((prev) => mergeUniqueMessages(page.messages, prev));
      setMessagesHasMore(page.hasMore);
      setMessagesCursor(page.nextCursor);

      // Preserve exact scroll position so user doesn't jump
      requestAnimationFrame(() => {
        if (scrollContainerRef.current && prevScrollHeight > 0) {
          const newScrollHeight = scrollContainerRef.current.scrollHeight;
          const addedHeight = newScrollHeight - prevScrollHeight;
          scrollContainerRef.current.scrollTop = prevScrollTop + addedHeight;
        }
      });
    } catch (err) {
      skipNextAutoScrollRef.current = false;
      if (isMountedRef.current && activeChatIdRef.current === chatId) {
        setMessagesError(
          formatAppwriteError(err, 'No se pudieron cargar mensajes anteriores')
        );
      }
    } finally {
      if (isMountedRef.current && activeChatIdRef.current === chatId) {
        setLoadingOlderMessages(false);
      }
    }
  }, [
    messagesHasMore,
    messagesCursor,
    loadingOlderMessages,
    mergeUniqueMessages,
  ]);
  loadOlderMessagesRef.current = loadOlderMessages;

  const syncUnreadMessages = useCallback(async () => {
    const targets: Array<{
      threadKey: string;
      chatId: string;
      legacyChatId?: string;
    }> = [];

    for (const f of acceptedFriendships) {
      targets.push({
        threadKey: `dm_${f.peer.uid}`,
        chatId: buildDmChatId(profile.uid, f.peer.uid),
        legacyChatId: buildLegacyDmChatId(profile.uid, f.peer.uid),
      });
    }

    for (const ch of allServerChannels) {
      targets.push({
        threadKey: `channel_${ch.$id}`,
        chatId: buildServerChannelChatId(ch.serverId, ch.$id),
      });
    }

    if (targets.length === 0) {
      unreadMsgsByThreadRef.current = {};
      recomputeUnreadCounts();
      return;
    }

    const activeKeySet = new Set(targets.map((t) => t.threadKey));
    for (const existingKey of Object.keys(unreadMsgsByThreadRef.current)) {
      if (!activeKeySet.has(existingKey)) {
        delete unreadMsgsByThreadRef.current[existingKey];
      }
    }

    const currentUidSnapshot = profile.uid;
    const concurrency = 6;
    let cursor = 0;

    const worker = async () => {
      while (cursor < targets.length) {
        const index = cursor;
        cursor += 1;
        const target = targets[index];
        try {
          const rows = await listLatestMessagesByChat(
            target.chatId,
            target.legacyChatId,
            100
          );
          if (currentUidSnapshot !== profile.uid) return;

          const maxTs = rows.reduce(
            (acc, r) => Math.max(acc, getMessageTimestampMs(r)),
            0
          );

          if (isThreadCurrentlyVisible(target.threadKey)) {
            markThreadAsRead(target.threadKey, maxTs);
            continue;
          }

          if (lastReadMapRef.current[target.threadKey] === undefined) {
            if (maxTs > 0) {
              lastReadMapRef.current = {
                ...lastReadMapRef.current,
                [target.threadKey]: maxTs,
              };
              saveLastReadMap(profile.uid, lastReadMapRef.current);
              scheduleLastReadSync(3500);
            }
            delete unreadMsgsByThreadRef.current[target.threadKey];
            continue;
          }

          const lastReadAt = lastReadMapRef.current[target.threadKey];
          const unreadMap: Record<string, number> = {};
          for (const row of rows) {
            if (row.senderId === currentUidSnapshot) continue;
            const ts = getMessageTimestampMs(row);
            if (ts > lastReadAt) {
              unreadMap[row.$id] = ts;
            }
          }

          if (Object.keys(unreadMap).length > 0) {
            unreadMsgsByThreadRef.current[target.threadKey] = unreadMap;
          } else {
            delete unreadMsgsByThreadRef.current[target.threadKey];
          }
        } catch {
          // Keep previous unread state for this thread on transient fetch failure
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, targets.length) }, () => worker())
    );

    if (currentUidSnapshot === profile.uid) {
      recomputeUnreadCounts();
    }
  }, [
    acceptedFriendships,
    allServerChannels,
    profile.uid,
    isThreadCurrentlyVisible,
    markThreadAsRead,
    recomputeUnreadCounts,
    scheduleLastReadSync,
  ]);

  useEffect(() => {
    loadFriendships();
    loadChannels();
    loadServers();
  }, [loadFriendships, loadChannels, loadServers]);

  useEffect(() => {
    loadSocialRows();
  }, [loadSocialRows]);

  // Auto-retry offline queue when network comes back online or periodically when online
  useEffect(() => {
    let retrying = false;
    const retryAllPendingInActiveChat = async () => {
      if (retrying || !navigator.onLine) return;
      const currentChatId = activeChatIdRef.current;
      if (!currentChatId) return;

      const offlineInActive = getOfflineMessagesForChat(currentChatId);
      if (offlineInActive.length === 0) return;

      retrying = true;
      pushToast('info', 'Conexión detectada. Reintentando envíos pendientes...');

      for (const item of offlineInActive) {
        if (!isMountedRef.current || activeChatIdRef.current !== currentChatId) break;
        const payload = failedPayloadsRef.current.get(item.tempId) || {
          chatId: item.chatId,
          type: item.type,
          receiverId: item.receiverId,
          rawBody: item.rawBody,
          reply: item.reply,
          imageFile: null,
        };
        await dispatchOptimisticMessageRef.current({
          tempId: item.tempId,
          ...payload,
        });
      }
      retrying = false;
    };

    const handleOnline = () => {
      void retryAllPendingInActiveChat();
    };

    window.addEventListener('online', handleOnline);
    const retryInterval = window.setInterval(() => {
      if (navigator.onLine && activeChatIdRef.current) {
        const pending = getOfflineMessagesForChat(activeChatIdRef.current);
        if (pending.length > 0) {
          void retryAllPendingInActiveChat();
        }
      }
    }, 12000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.clearInterval(retryInterval);
    };
  }, [pushToast]);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (socialExpiryIntervalRef.current !== null) {
        window.clearInterval(socialExpiryIntervalRef.current);
        socialExpiryIntervalRef.current = null;
      }
      if (unreadSyncTimeoutRef.current !== null) {
        window.clearTimeout(unreadSyncTimeoutRef.current);
        unreadSyncTimeoutRef.current = null;
      }
      if (lastReadDirtyRef.current) {
        void flushLastReadSyncRef.current();
      } else if (lastReadSyncTimerRef.current !== null) {
        window.clearTimeout(lastReadSyncTimerRef.current);
        lastReadSyncTimerRef.current = null;
      }
      if (pollingIntervalRef.current !== null) {
        window.clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      if (copyUsernameTimeoutRef.current !== null) {
        window.clearTimeout(copyUsernameTimeoutRef.current);
        copyUsernameTimeoutRef.current = null;
      }
      if (copyInviteTimeoutRef.current !== null) {
        window.clearTimeout(copyInviteTimeoutRef.current);
        copyInviteTimeoutRef.current = null;
      }
      for (const timer of toastTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      toastTimersRef.current.clear();
      if (typingStopTimeoutRef.current !== null) {
        window.clearTimeout(typingStopTimeoutRef.current);
        typingStopTimeoutRef.current = null;
      }
      if (typingCleanIntervalRef.current !== null) {
        window.clearInterval(typingCleanIntervalRef.current);
        typingCleanIntervalRef.current = null;
      }
      if (pendingImagePreviewRef.current) {
        try {
          URL.revokeObjectURL(pendingImagePreviewRef.current);
        } catch {
          // Ignore revoke errors
        }
        pendingImagePreviewRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (socialExpiryIntervalRef.current !== null) {
      window.clearInterval(socialExpiryIntervalRef.current);
    }
    socialExpiryIntervalRef.current = window.setInterval(() => {
      if (!isMountedRef.current) return;
      const now = Date.now();
      setSocialNowMs(now);
      setSocialRows((prev) => prev.filter((r) => isSocialRowActive(r, now)));
    }, 60000);
    return () => {
      if (socialExpiryIntervalRef.current !== null) {
        window.clearInterval(socialExpiryIntervalRef.current);
        socialExpiryIntervalRef.current = null;
      }
    };
  }, []);

  const syncTargetsSignature = useMemo(() => {
    const dmKeys = acceptedFriendships
      .map((f) => f.peer.uid)
      .sort()
      .join(',');
    const srvKeys = allServerChannels
      .map((ch) => ch.$id)
      .sort()
      .join(',');
    return `${profile.uid}|${dmKeys}|${srvKeys}`;
  }, [profile.uid, acceptedFriendships, allServerChannels]);

  useEffect(() => {
    if (unreadSyncTimeoutRef.current !== null) {
      window.clearTimeout(unreadSyncTimeoutRef.current);
    }
    unreadSyncTimeoutRef.current = window.setTimeout(() => {
      unreadSyncTimeoutRef.current = null;
      if (!isMountedRef.current) return;
      syncUnreadMessages();
    }, 150);
    return () => {
      if (unreadSyncTimeoutRef.current !== null) {
        window.clearTimeout(unreadSyncTimeoutRef.current);
        unreadSyncTimeoutRef.current = null;
      }
    };
  }, [syncTargetsSignature, syncUnreadMessages]);

  useEffect(() => {
    setSendError(null);
    setEmojiOpen(false);
    setLoadingOlderMessages(false);
    setEditingId(null);
    setSavingEditId(null);
    setReplyTo(null);
    setInChatSearchOpen(false);
    setInChatSearchQuery('');
    setUnreadBelowCount(0);
    setClientMessageMeta({});
    setTypingUsers(new Map());
    failedPayloadsRef.current.clear();
    clearPendingImage();
    if (typingStopTimeoutRef.current !== null) {
      window.clearTimeout(typingStopTimeoutRef.current);
      typingStopTimeoutRef.current = null;
    }
    skipNextAutoScrollRef.current = false;
    isNearBottomRef.current = true;
    prevLastMsgIdRef.current = null;
    if (copyInviteTimeoutRef.current !== null) {
      window.clearTimeout(copyInviteTimeoutRef.current);
      copyInviteTimeoutRef.current = null;
    }
    if (activeChatId) {
      loadMessages(activeChatId, activeLegacyDmId);
    } else {
      setMessages([]);
      setMessagesHasMore(false);
      setMessagesCursor(null);
      setMessagesLoading(false);
      setMessagesError(null);
    }
  }, [activeChatId, activeLegacyDmId, loadMessages, clearPendingImage]);

  // Typing subscription for active conversation scope ('dm' | 'channel')
  useEffect(() => {
    setTypingUsers(new Map());
    if (!activeConversation) return;

    const scope: 'dm' | 'channel' =
      activeConversation.type === 'dm' ? 'dm' : 'channel';
    const targetId =
      activeConversation.type === 'dm'
        ? activeConversation.peer.uid
        : activeConversation.type === 'channel'
          ? activeConversation.channel.$id
          : activeConversation.channel.$id;

    const unsubscribe = subscribeTyping(
      scope,
      targetId,
      (payload: TypingPayload) => {
        if (!isMountedRef.current) return;
        if (payload.userId === profile.uid) return;

        setTypingUsers((prev) => {
          const next = new Map(prev);
          if (payload.isTyping) {
            next.set(payload.userId, payload.username || 'usuario');
          } else {
            next.delete(payload.userId);
          }
          return next;
        });
      }
    );

    // Periodic cleanup of stale typing users (>6s)
    typingCleanIntervalRef.current = window.setInterval(() => {
      setTypingUsers((prev) => {
        if (prev.size === 0) return prev;
        // if no recent update, clear
        return new Map();
      });
    }, 6000);

    return () => {
      unsubscribe();
      if (typingCleanIntervalRef.current !== null) {
        window.clearInterval(typingCleanIntervalRef.current);
        typingCleanIntervalRef.current = null;
      }
      sendTyping(scope, targetId, profile.uid, profile.username, false);
    };
  }, [activeConversation, profile.uid, profile.username]);

  const handleComposerTextChange = (val: string) => {
    setComposerText(val);

    if (!activeConversation) return;
    const scope: 'dm' | 'channel' =
      activeConversation.type === 'dm' ? 'dm' : 'channel';
    const targetId =
      activeConversation.type === 'dm'
        ? activeConversation.peer.uid
        : activeConversation.type === 'channel'
          ? activeConversation.channel.$id
          : activeConversation.channel.$id;

    const now = Date.now();
    if (now - lastTypingSentRef.current > 2200) {
      lastTypingSentRef.current = now;
      sendTyping(scope, targetId, profile.uid, profile.username, true);
    }

    if (typingStopTimeoutRef.current !== null) {
      window.clearTimeout(typingStopTimeoutRef.current);
    }
    typingStopTimeoutRef.current = window.setTimeout(() => {
      typingStopTimeoutRef.current = null;
      sendTyping(scope, targetId, profile.uid, profile.username, false);
    }, 3500);
  };

  // Mark active thread as read in localStorage when entering it or receiving messages while open on screen
  useEffect(() => {
    if (!activeThreadKey || !activeChatId) return;
    if (!isThreadCurrentlyVisible(activeThreadKey)) return;

    const matchingMessages = messages.filter(
      (m) =>
        m.chatId === activeChatId ||
        (activeLegacyDmId !== undefined && m.chatId === activeLegacyDmId)
    );
    const maxTs = matchingMessages.reduce(
      (acc, m) => Math.max(acc, getMessageTimestampMs(m)),
      0
    );
    markThreadAsRead(activeThreadKey, maxTs);
  }, [
    activeThreadKey,
    activeChatId,
    activeLegacyDmId,
    mobileShowChat,
    messages,
    isThreadCurrentlyVisible,
    markThreadAsRead,
  ]);

  // Pre-fetch any message senders missing from in-memory user profiles (@Usuarios)
  const pendingUserFetchesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!messages.length) return;
    const missingUids: string[] = [];
    const missingUsernames: string[] = [];

    for (const msg of messages) {
      const senderUid = msg.senderId?.trim();
      const senderUsername = msg.senderUsername?.trim();

      if (
        senderUid &&
        !profilesByUid.has(senderUid) &&
        !pendingUserFetchesRef.current.has(senderUid)
      ) {
        missingUids.push(senderUid);
        pendingUserFetchesRef.current.add(senderUid);
      }

      if (
        senderUsername &&
        !profilesByUsername.has(normalizeUsername(senderUsername)) &&
        !pendingUserFetchesRef.current.has(
          `user_${normalizeUsername(senderUsername)}`
        )
      ) {
        missingUsernames.push(senderUsername);
        pendingUserFetchesRef.current.add(
          `user_${normalizeUsername(senderUsername)}`
        );
      }
    }

    if (missingUids.length === 0 && missingUsernames.length === 0) return;

    let cancelled = false;
    const fetchMissing = async () => {
      const fetchedProfiles: UserProfileRow[] = [];

      for (const uid of missingUids) {
        try {
          const user = await getProfileByUid(uid);
          if (user) fetchedProfiles.push(user);
        } catch {
          // ignore individual fetch errors
        }
      }

      for (const un of missingUsernames) {
        try {
          const user = await findUserByExactUsername(un);
          if (user) fetchedProfiles.push(user);
        } catch {
          // ignore
        }
      }

      if (!cancelled && fetchedProfiles.length > 0) {
        setUserProfilesCache((prev) => {
          const next = { ...prev };
          for (const u of fetchedProfiles) {
            next[u.uid] = u;
          }
          return next;
        });
      }
    };

    void fetchMissing();

    return () => {
      cancelled = true;
    };
  }, [messages, profilesByUid, profilesByUsername]);

  // Subscribe to Appwrite Realtime across Mensajes, Amistades, Canales, Servidores, Canales_Servidor, Miembros
  useEffect(() => {
    const unsubscribe = subscribeToRealtime({
      onMessageEvent: (event) => {
        const row = event.payload;
        if (!row) return;

        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        const isUpdate = event.events.some((ev) => ev.endsWith('.update'));

        // Resolve which thread this message belongs to (DM, server channel, or public channel)
        let threadKey: string | null = null;
        if (
          row.senderId &&
          row.senderId !== profile.uid &&
          acceptedFriendUidsRef.current.has(row.senderId) &&
          isDmMessageBetween(row.chatId, profile.uid, row.senderId)
        ) {
          threadKey = `dm_${row.senderId}`;
        } else {
          const matchedServerChannel = serverChannelByChatIdRef.current.get(
            row.chatId
          );
          if (matchedServerChannel) {
            threadKey = `channel_${matchedServerChannel.$id}`;
          } else if (row.chatId.startsWith('srv:')) {
            const parts = row.chatId.split(':');
            if (parts.length >= 3 && joinedServerIdsRef.current.has(parts[1])) {
              threadKey = `channel_${parts.slice(2).join(':')}`;
            }
          } else if (row.chatId.startsWith('channel:')) {
            threadKey = `channel_${row.chatId.slice('channel:'.length)}`;
          }
        }

        if (threadKey) {
          if (isDelete) {
            if (unreadMsgsByThreadRef.current[threadKey]?.[row.$id]) {
              delete unreadMsgsByThreadRef.current[threadKey][row.$id];
              if (
                Object.keys(unreadMsgsByThreadRef.current[threadKey]).length === 0
              ) {
                delete unreadMsgsByThreadRef.current[threadKey];
              }
              recomputeUnreadCounts();
            }
          } else if (!isUpdate && row.senderId !== profile.uid) {
            const msgTs = getMessageTimestampMs(row);
            if (isThreadCurrentlyVisible(threadKey)) {
              markThreadAsRead(threadKey, msgTs);
            } else {
              const lastReadAt = lastReadMapRef.current[threadKey] ?? 0;
              if (msgTs > lastReadAt || msgTs === 0) {
                if (!unreadMsgsByThreadRef.current[threadKey]) {
                  unreadMsgsByThreadRef.current[threadKey] = {};
                }
                if (!unreadMsgsByThreadRef.current[threadKey][row.$id]) {
                  unreadMsgsByThreadRef.current[threadKey][row.$id] = msgTs;
                  recomputeUnreadCounts();
                }
              }
            }
          }
        }

        const matchesActiveChat =
          activeChatIdRef.current !== null &&
          (row.chatId === activeChatIdRef.current ||
            (activeLegacyDmIdRef.current !== undefined &&
              row.chatId === activeLegacyDmIdRef.current));

        if (!matchesActiveChat) return;

        if (isDelete) {
          setMessages((prev) => prev.filter((m) => m.$id !== row.$id));
          return;
        }

        if (isUpdate) {
          setMessages((prev) =>
            prev.map((m) => (m.$id === row.$id ? row : m))
          );
          return;
        }

        setMessages((prev) => {
          if (prev.some((m) => m.$id === row.$id)) {
            return prev.map((m) => (m.$id === row.$id ? row : m));
          }
          return [...prev, row].sort((a, b) => {
            const tA = new Date(a.createdAt || a.$createdAt).getTime();
            const tB = new Date(b.createdAt || b.$createdAt).getTime();
            return tA - tB;
          });
        });
      },
      onChannelEvent: (event) => {
        const channelRow = event.payload;
        if (!channelRow) return;

        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        if (isDelete) {
          setChannels((prev) => prev.filter((ch) => ch.$id !== channelRow.$id));
          setActiveConversation((prev) => {
            if (prev?.type === 'channel' && prev.channel.$id === channelRow.$id) {
              setMobileShowChat(false);
              return null;
            }
            return prev;
          });
          return;
        }

        const isUpdate = event.events.some((ev) => ev.endsWith('.update'));
        if (isUpdate) {
          setChannels((prev) =>
            prev.map((ch) => (ch.$id === channelRow.$id ? channelRow : ch))
          );
          setActiveConversation((prev) =>
            prev?.type === 'channel' && prev.channel.$id === channelRow.$id
              ? { type: 'channel', channel: channelRow }
              : prev
          );
          return;
        }

        setChannels((prev) => {
          if (prev.some((ch) => ch.$id === channelRow.$id)) {
            return prev.map((ch) =>
              ch.$id === channelRow.$id ? channelRow : ch
            );
          }
          return [channelRow, ...prev];
        });
      },
      onServerEvent: (event) => {
        const srv = event.payload;
        if (!srv) return;
        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        if (isDelete) {
          setServers((prev) => prev.filter((m) => m.server.$id !== srv.$id));
          setServerChannelsByServerId((prev) => {
            const next = { ...prev };
            delete next[srv.$id];
            return next;
          });
          if (activeServerIdRef.current === srv.$id) {
            setServerSettingsOpen(false);
            setWorkspaceScope({ mode: 'home', tab: 'chats' });
            setMobileShowChat(false);
          }
          setActiveConversation((prev) =>
            prev?.type === 'server-channel' && prev.server.$id === srv.$id
              ? null
              : prev
          );
          return;
        }
        setServers((prev) =>
          prev.map((m) => (m.server.$id === srv.$id ? { ...m, server: srv } : m))
        );
        setActiveConversation((prev) =>
          prev?.type === 'server-channel' && prev.server.$id === srv.$id
            ? { ...prev, server: srv }
            : prev
        );
      },
      onServerChannelEvent: (event) => {
        const sc = event.payload;
        if (!sc) return;
        if (!joinedServerIdsRef.current.has(sc.serverId)) return;

        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        if (isDelete) {
          setServerChannelsForServer(sc.serverId, (prev) =>
            prev.filter((ch) => ch.$id !== sc.$id)
          );
          if (unreadMsgsByThreadRef.current[`channel_${sc.$id}`]) {
            delete unreadMsgsByThreadRef.current[`channel_${sc.$id}`];
            recomputeUnreadCounts();
          }
          setActiveConversation((prev) => {
            if (
              prev?.type === 'server-channel' &&
              prev.channel.$id === sc.$id
            ) {
              setMobileShowChat(false);
              return null;
            }
            return prev;
          });
          return;
        }

        const isUpdate = event.events.some((ev) => ev.endsWith('.update'));
        if (isUpdate) {
          setServerChannelsForServer(sc.serverId, (prev) =>
            prev.map((ch) => (ch.$id === sc.$id ? sc : ch))
          );
          setActiveConversation((prev) =>
            prev?.type === 'server-channel' && prev.channel.$id === sc.$id
              ? { ...prev, channel: sc }
              : prev
          );
          return;
        }

        setServerChannelsForServer(sc.serverId, (prev) => {
          if (prev.some((ch) => ch.$id === sc.$id)) {
            return prev.map((ch) => (ch.$id === sc.$id ? sc : ch));
          }
          return [...prev, sc];
        });
      },
      onMemberEvent: (event) => {
        const member = event.payload;
        if (!member || member.userId !== profile.uid) return;
        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        if (isDelete && activeServerIdRef.current === member.serverId) {
          setServerSettingsOpen(false);
          setWorkspaceScope({ mode: 'home', tab: 'chats' });
          setActiveConversation((prev) =>
            prev?.type === 'server-channel' && prev.server.$id === member.serverId
              ? null
              : prev
          );
          setMobileShowChat(false);
        }
        loadServers();
      },
      onFriendshipEvent: (event) => {
        const f = event.payload;
        if (!f) return;
        if (f.senderId !== profile.uid && f.receiverId !== profile.uid) return;
        loadFriendships();
      },
      onSocialEvent: (event) => {
        const row = event.payload;
        if (!row) return;
        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        if (isDelete) {
          setSocialRows((prev) => prev.filter((r) => r.$id !== row.$id));
          return;
        }
        if (!watchedSocialUserIdsRef.current.has(row.userId)) return;
        if (!isSocialRowActive(row)) {
          setSocialRows((prev) => prev.filter((r) => r.$id !== row.$id));
          return;
        }
        setSocialNowMs(Date.now());
        setSocialRows((prev) => {
          const filtered =
            row.type === 'notes'
              ? prev.filter(
                  (r) => !(r.userId === row.userId && r.type === 'notes')
                )
              : prev.filter((r) => r.$id !== row.$id);
          return [row, ...filtered];
        });
      },
      onStatusChange: (status) => setRealtimeStatus(status),
    });

    return unsubscribe;
  }, [
    profile.uid,
    loadFriendships,
    loadServers,
    setServerChannelsForServer,
    isThreadCurrentlyVisible,
    markThreadAsRead,
    recomputeUnreadCounts,
  ]);

  // Silent polling fallback when WebSocket Realtime is unavailable
  useEffect(() => {
    if (pollingIntervalRef.current !== null) {
      window.clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
    if (realtimeStatus !== 'error' && realtimeStatus !== 'disconnected') {
      return;
    }
    let tick = 0;
    pollingIntervalRef.current = window.setInterval(() => {
      if (!isMountedRef.current || document.visibilityState !== 'visible') return;
      tick += 1;

      if (activeChatIdRef.current) {
        loadMessages(
          activeChatIdRef.current,
          activeLegacyDmIdRef.current,
          true
        );
      }

      if (tick % 3 === 0) {
        listUserFriendshipsWithProfiles(profile.uid)
          .then((list) => {
            if (isMountedRef.current) setFriendships(list);
          })
          .catch(() => {});
        listChannels()
          .then((list) => {
            if (isMountedRef.current) setChannels(list);
          })
          .catch(() => {});
        loadServers();
        loadSocialRows();
        syncUnreadMessages();
      }
    }, 4000);

    return () => {
      if (pollingIntervalRef.current !== null) {
        window.clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [
    realtimeStatus,
    loadMessages,
    loadServers,
    loadSocialRows,
    syncUnreadMessages,
    profile.uid,
  ]);

  useEffect(() => {
    if (messagesLoading || !activeChatId) return;

    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }

    const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
    const isChatSwitch = prevChatIdForScrollRef.current !== activeChatId;

    if (isChatSwitch) {
      prevChatIdForScrollRef.current = activeChatId;
      prevLastMsgIdRef.current = lastMsg?.$id ?? null;
      isNearBottomRef.current = true;
      setUnreadBelowCount(0);
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      return;
    }

    if (!lastMsg || lastMsg.$id === prevLastMsgIdRef.current) {
      return;
    }

    prevLastMsgIdRef.current = lastMsg.$id;

    if (inChatSearchQuery.trim()) {
      return;
    }

    if (isNearBottomRef.current || lastMsg.senderId === profile.uid) {
      setUnreadBelowCount(0);
      messagesEndRef.current?.scrollIntoView({
        behavior: appSettings.reduceMotion ? 'auto' : 'smooth',
      });
    } else {
      setUnreadBelowCount((prev) => prev + 1);
    }
  }, [
    messages,
    messagesLoading,
    activeChatId,
    inChatSearchQuery,
    appSettings.reduceMotion,
    profile.uid,
  ]);

  const handleCopyMyUsername = async () => {
    const handle = `@${profile.username}`;
    if (copyUsernameTimeoutRef.current !== null) {
      window.clearTimeout(copyUsernameTimeoutRef.current);
      copyUsernameTimeoutRef.current = null;
    }
    try {
      await navigator.clipboard.writeText(handle);
      if (!isMountedRef.current) return;
      setCopiedUsername(true);
      pushToast('success', `Usuario ${handle} copiado al portapapeles.`);
      copyUsernameTimeoutRef.current = window.setTimeout(() => {
        copyUsernameTimeoutRef.current = null;
        if (isMountedRef.current) setCopiedUsername(false);
      }, 2000);
    } catch {
      if (!isMountedRef.current) return;
      setCopiedUsername(false);
      pushToast('error', 'No se pudo copiar tu usuario.');
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    if (copyInviteTimeoutRef.current !== null) {
      window.clearTimeout(copyInviteTimeoutRef.current);
      copyInviteTimeoutRef.current = null;
    }
    try {
      await navigator.clipboard.writeText(code);
      if (!isMountedRef.current) return;
      setCopiedInvite(true);
      pushToast('success', 'Código de invitación copiado.');
      copyInviteTimeoutRef.current = window.setTimeout(() => {
        copyInviteTimeoutRef.current = null;
        if (isMountedRef.current) setCopiedInvite(false);
      }, 2000);
    } catch {
      if (!isMountedRef.current) return;
      setCopiedInvite(false);
      pushToast('error', 'No se pudo copiar el código de invitación.');
    }
  };

  const handleSelectHome = (tab?: HomeTab) => {
    setWorkspaceScope((prev) => ({
      mode: 'home',
      tab: tab ?? (prev.mode === 'home' ? prev.tab : 'chats'),
    }));
    setMobileShowChat(false);
  };

  const handleSelectServer = (membership: ServerMembership) => {
    if (copyInviteTimeoutRef.current !== null) {
      window.clearTimeout(copyInviteTimeoutRef.current);
      copyInviteTimeoutRef.current = null;
    }
    setWorkspaceScope({ mode: 'server', serverId: membership.server.$id });
    setCopiedInvite(false);
    setMobileShowChat(false);
    loadChannelsForServer(membership.server, true);
  };

  const handleSelectDm = (peer: UserProfileRow) => {
    const relation = friendships.find((f) => f.peer.uid === peer.uid);
    if (!relation || relation.friendship.status !== 'accepted') {
      if (relation?.friendship.status === 'pending') {
        setFriendsNotice(
          `Debes esperar a que @${peer.username} acepte la solicitud de amistad antes de chatear.`
        );
      } else {
        setFriendsNotice(
          `Solo puedes abrir un chat privado con usuarios aceptados en tu lista de Amigos.`
        );
      }
      setWorkspaceScope({ mode: 'home', tab: 'chats' });
      return;
    }

    setFriendsNotice(null);
    const chatId = buildDmChatId(profile.uid, peer.uid);
    setWorkspaceScope({ mode: 'home', tab: 'chats' });
    markThreadAsRead(`dm_${peer.uid}`);
    setActiveConversation({ type: 'dm', chatId, peer });
    setMobileShowChat(true);
  };

  const handleSelectChannel = (channel: ChannelRow) => {
    setWorkspaceScope({ mode: 'home', tab: 'channels' });
    markThreadAsRead(`channel_${channel.$id}`);
    setActiveConversation({ type: 'channel', channel });
    setMobileShowChat(true);
  };

  const handleSelectServerChannel = (
    server: ServerRow,
    channel: ServerChannelRow
  ) => {
    markThreadAsRead(`channel_${channel.$id}`);
    setActiveConversation({ type: 'server-channel', server, channel });
    setMobileShowChat(true);
  };

  const handleOpenProfileCard = useCallback(
    (
      target:
        | UserProfileRow
        | {
            uid: string;
            username: string;
            displayName?: string;
            avatarUrl?: string | null;
            bio?: string | null;
          },
      options?: {
        initialFriendship?: FriendshipEntry | null;
        serverRole?: ServerRole | string;
      }
    ) => {
      const existingFull = profilesByUid.get(target.uid);
      const fullProfile: UserProfileRow = existingFull || {
        $id: target.uid,
        $sequence: '0',
        $tableId: '',
        $databaseId: '',
        $createdAt:
          '$createdAt' in target && typeof target.$createdAt === 'string'
            ? target.$createdAt
            : '',
        $updatedAt:
          '$updatedAt' in target && typeof target.$updatedAt === 'string'
            ? target.$updatedAt
            : '',
        $permissions: [],
        uid: target.uid,
        username: target.username || 'usuario',
        displayName: target.displayName || target.username || 'Usuario',
        bio: target.bio || null,
        avatarUrl: target.avatarUrl || null,
        profileCompleted: true,
      };

      const friendship =
        options?.initialFriendship !== undefined
          ? options.initialFriendship
          : friendships.find((f) => f.peer.uid === target.uid) ?? null;

      let serverContext = null;
      if (activeConversation?.type === 'server-channel') {
        serverContext = {
          serverId: activeConversation.server.$id,
          serverName: activeConversation.server.name,
          ownerId: activeConversation.server.ownerId,
          initialRole: options?.serverRole,
        };
      } else if (workspaceScope.mode === 'server' && activeServerMembership) {
        serverContext = {
          serverId: activeServerMembership.server.$id,
          serverName: activeServerMembership.server.name,
          ownerId: activeServerMembership.server.ownerId,
          initialRole: options?.serverRole,
        };
      }

      setViewingProfile({
        user: fullProfile,
        initialFriendship: friendship,
        serverContext,
      });
    },
    [
      profilesByUid,
      friendships,
      activeConversation,
      workspaceScope.mode,
      activeServerMembership,
    ]
  );

  const handleDeleteChannel = async (channel: ChannelRow) => {
    if (channel.ownerId !== profile.uid || deletingChannelId) return;
    setDeletingChannelId(channel.$id);
    setChannelsError(null);
    try {
      await deleteChannel(channel.$id);
      setChannels((prev) => prev.filter((ch) => ch.$id !== channel.$id));
      if (
        activeConversation?.type === 'channel' &&
        activeConversation.channel.$id === channel.$id
      ) {
        setActiveConversation(null);
        setMobileShowChat(false);
      }
    } catch (err) {
      setChannelsError(formatAppwriteError(err, 'No se pudo eliminar el canal'));
    } finally {
      setDeletingChannelId(null);
    }
  };

  const handleDeleteServerChannel = async (channel: ServerChannelRow) => {
    const canManage =
      activeServerMembership &&
      (activeServerMembership.server.ownerId === profile.uid ||
        activeServerMembership.role === 'owner' ||
        activeServerMembership.role === 'admin');
    if (!canManage || deletingServerChannelId) {
      return;
    }
    setDeletingServerChannelId(channel.$id);
    setServerChannelsError(null);
    try {
      await deleteServerChannel(channel.$id);
      setServerChannelsForServer(channel.serverId, (prev) =>
        prev.filter((ch) => ch.$id !== channel.$id)
      );
      if (
        activeConversation?.type === 'server-channel' &&
        activeConversation.channel.$id === channel.$id
      ) {
        setActiveConversation(null);
        setMobileShowChat(false);
      }
    } catch (err) {
      setServerChannelsError(
        formatAppwriteError(err, 'No se pudo borrar el canal del servidor')
      );
    } finally {
      setDeletingServerChannelId(null);
    }
  };

  const handleLeaveServer = async (membership: ServerMembership) => {
    if (leavingServerId) return;
    setLeavingServerId(membership.server.$id);
    setServersError(null);
    try {
      await leaveServerMembership(membership.memberRowId);
      setServers((prev) =>
        prev.filter((m) => m.server.$id !== membership.server.$id)
      );
      if (
        activeConversation?.type === 'server-channel' &&
        activeConversation.server.$id === membership.server.$id
      ) {
        setActiveConversation(null);
        setMobileShowChat(false);
      }
      setWorkspaceScope({ mode: 'home', tab: 'chats' });
    } catch (err) {
      setServersError(
        formatAppwriteError(err, 'No se pudo salir del servidor')
      );
    } finally {
      setLeavingServerId(null);
    }
  };

  const handleAcceptFriend = async (entry: FriendshipEntry) => {
    if (friendshipBusyId) return;
    setFriendshipBusyId(entry.friendship.$id);
    setFriendshipsError(null);
    setFriendsNotice(null);
    try {
      const updated = await acceptFriendRequest(entry.friendship.$id);
      setFriendships((prev) =>
        prev.map((f) =>
          f.friendship.$id === entry.friendship.$id
            ? { ...f, friendship: updated }
            : f
        )
      );
    } catch (err) {
      setFriendshipsError(
        formatAppwriteError(err, 'No se pudo aceptar la solicitud de amistad')
      );
    } finally {
      setFriendshipBusyId(null);
    }
  };

  const handleDeleteFriendship = async (entry: FriendshipEntry) => {
    if (friendshipBusyId) return;
    setFriendshipBusyId(entry.friendship.$id);
    setFriendshipsError(null);
    setFriendsNotice(null);
    try {
      await deleteFriendshipRow(entry.friendship.$id);
      setFriendships((prev) =>
        prev.filter((f) => f.friendship.$id !== entry.friendship.$id)
      );
      if (
        activeConversation?.type === 'dm' &&
        activeConversation.peer.uid === entry.peer.uid
      ) {
        setActiveConversation(null);
        setMobileShowChat(false);
      }
    } catch (err) {
      setFriendshipsError(
        formatAppwriteError(err, 'No se pudo actualizar la amistad')
      );
    } finally {
      setFriendshipBusyId(null);
    }
  };

  const handleInlineAddFriendSearch = async (e: FormEvent) => {
    e.preventDefault();
    setAddFriendError(null);
    setAddFriendInfo(null);
    setAddFriendSuccess(null);
    setAddFriendFound(null);

    const validation = validateUsernameFormat(addFriendInput);
    if (!validation.valid) {
      setAddFriendInfo(validation.error || 'Ingresa un @usuario válido.');
      return;
    }

    if (validation.clean === normalizeUsername(profile.username)) {
      setAddFriendInfo(
        'Ese es tu propio @usuario. Escribe el de la persona que quieres agregar.'
      );
      return;
    }

    setAddFriendSearching(true);
    try {
      const match = await findUserByExactUsername(validation.clean);
      if (!match) {
        setAddFriendInfo(
          `No existe ninguna cuenta con el usuario exacto @${validation.clean}.`
        );
      } else {
        setAddFriendFound(match);
      }
    } catch (err) {
      setAddFriendError(
        formatAppwriteError(err, 'No se pudo buscar el @usuario en @Usuarios')
      );
    } finally {
      setAddFriendSearching(false);
    }
  };

  const handleInlineSendFriendRequest = async () => {
    if (!addFriendFound || addFriendSending) return;
    setAddFriendSending(true);
    setAddFriendError(null);
    setAddFriendSuccess(null);
    try {
      const created = await sendFriendRequest(profile.uid, addFriendFound);
      setFriendships((prev) => {
        if (prev.some((f) => f.friendship.$id === created.friendship.$id)) {
          return prev;
        }
        return [...prev, created];
      });
      setAddFriendSuccess(
        `Solicitud enviada a @${addFriendFound.username}. Espera a que la acepte antes de chatear.`
      );
    } catch (err) {
      setAddFriendError(
        formatAppwriteError(err, 'No se pudo enviar la solicitud')
      );
    } finally {
      setAddFriendSending(false);
    }
  };

  const activeDmRelation = useMemo(() => {
    if (activeConversation?.type !== 'dm') return null;
    return (
      friendships.find((f) => f.peer.uid === activeConversation.peer.uid) ??
      null
    );
  }, [activeConversation, friendships]);

  const isActiveDmAllowed =
    activeConversation?.type !== 'dm' ||
    activeDmRelation?.friendship.status === 'accepted';

  const visibleMessages = useMemo(() => {
    const q = inChatSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => {
      const parsed = parseMessageContent(m.text);
      const bodyMatch = parsed.body.toLowerCase().includes(q);
      const replyMatch =
        parsed.reply?.snippet.toLowerCase().includes(q) ||
        parsed.reply?.username.toLowerCase().includes(q) ||
        false;
      const senderMatch = m.senderUsername.toLowerCase().includes(q);
      return bodyMatch || replyMatch || senderMatch;
    });
  }, [messages, inChatSearchQuery]);

  const handleSelectImageFile = (file: File) => {
    if (!file.type || !file.type.startsWith('image/')) {
      pushToast('error', 'Solo se permiten imágenes (PNG, JPG, WebP o GIF).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      pushToast('error', 'La imagen supera el tamaño máximo de 5 MB.');
      return;
    }
    clearPendingImage();
    const previewUrl = URL.createObjectURL(file);
    pendingImagePreviewRef.current = previewUrl;
    setPendingImageFile(file);
    setPendingImagePreview(previewUrl);
    setPendingImageName(file.name);
  };

  const dispatchOptimisticMessage = async ({
    tempId,
    chatId,
    type,
    receiverId,
    rawBody,
    reply,
    imageFile,
  }: {
    tempId: string;
    chatId: string;
    type: ActiveConversation['type'];
    receiverId?: string;
    rawBody: string;
    reply: ReplyQuote | null;
    imageFile: File | null;
  }) => {
    setSending(true);
    setSendError(null);
    setClientMessageMeta((prev) => ({
      ...prev,
      [tempId]: { status: 'sending' },
    }));

    try {
      let uploadedImageUrl: string | null = null;
      if (imageFile) {
        setUploadingAttachment(true);
        uploadedImageUrl = await uploadMedia(imageFile);
        setUploadingAttachment(false);
      }

      const finalText = composeMessageWithExtras({
        text: rawBody,
        reply,
        imageUrl: uploadedImageUrl,
      });

      const created =
        type === 'dm' && receiverId
          ? await sendDirectMessage({
              chatId,
              senderId: profile.uid,
              senderUsername: profile.username,
              receiverId,
              text: finalText,
            })
          : await sendMessage({
              chatId,
              senderId: profile.uid,
              senderUsername: profile.username,
              text: finalText,
            });

      failedPayloadsRef.current.delete(tempId);
      removeOfflineMessage(tempId);
      if (!isMountedRef.current) return;

      setClientMessageMeta((prev) => {
        const next = { ...prev };
        delete next[tempId];
        return next;
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.$id !== tempId);
        if (withoutTemp.some((m) => m.$id === created.$id)) {
          return withoutTemp;
        }
        return [...withoutTemp, created];
      });
    } catch (err) {
      const formatted = formatAppwriteError(err, 'No se pudo enviar el mensaje');
      failedPayloadsRef.current.set(tempId, {
        chatId,
        type,
        receiverId,
        rawBody,
        reply,
        imageFile,
      });
      enqueueOfflineMessage({
        tempId,
        chatId,
        type,
        senderId: profile.uid,
        senderUsername: profile.username,
        receiverId,
        rawBody,
        reply,
        createdAt: new Date().toISOString(),
      });
      if (!isMountedRef.current) return;
      setClientMessageMeta((prev) => ({
        ...prev,
        [tempId]: { status: 'failed', error: formatted.message },
      }));
      pushToast('error', formatted.message);
    } finally {
      if (isMountedRef.current) {
        setUploadingAttachment(false);
        setSending(false);
      }
    }
  };
  dispatchOptimisticMessageRef.current = dispatchOptimisticMessage;

  const submitMessage = async () => {
    const rawBody = composerText.trim();
    const imageFile = pendingImageFile;
    const replySnapshot = replyTo;

    if ((!rawBody && !imageFile) || uploadingAttachment || !activeChatId || !activeConversation) {
      return;
    }

    if (activeConversation.type === 'dm' && !isActiveDmAllowed) {
      setSendError({
        title: 'Chat bloqueado',
        message:
          activeDmRelation?.friendship.status === 'pending'
            ? `Debes esperar a que @${activeConversation.peer.username} acepte tu solicitud antes de chatear.`
            : 'Solo puedes enviar mensajes privados a amigos aceptados.',
      });
      return;
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const optimisticPreviewText = composeMessageWithExtras({
      text: rawBody,
      reply: replySnapshot,
      imageUrl: null,
    });

    const optimisticRow: MessageRow = {
      $id: tempId,
      $sequence: '0',
      $tableId: '',
      $databaseId: '',
      $createdAt: nowIso,
      $updatedAt: nowIso,
      $permissions: [],
      chatId: activeChatId,
      senderId: profile.uid,
      senderUsername: profile.username,
      text:
        optimisticPreviewText ||
        (imageFile ? `Subiendo imagen: ${imageFile.name}...` : ''),
      createdAt: nowIso,
    };

    setComposerText('');
    setReplyTo(null);
    setEmojiOpen(false);
    clearPendingImage();
    if (typingStopTimeoutRef.current !== null) {
      window.clearTimeout(typingStopTimeoutRef.current);
      typingStopTimeoutRef.current = null;
    }
    if (activeConversation) {
      const scope = activeConversation.type === 'dm' ? 'dm' : 'channel';
      const targetId =
        activeConversation.type === 'dm'
          ? activeConversation.peer.uid
          : activeConversation.channel.$id;
      sendTyping(scope, targetId, profile.uid, profile.username, false);
    }
    setMessages((prev) => [...prev, optimisticRow]);
    textareaRef.current?.focus();

    await dispatchOptimisticMessage({
      tempId,
      chatId: activeChatId,
      type: activeConversation.type,
      receiverId:
        activeConversation.type === 'dm'
          ? activeConversation.peer.uid
          : undefined,
      rawBody,
      reply: replySnapshot,
      imageFile,
    });
  };

  const handleRetryMessage = async (msg: MessageRow) => {
    const payload = failedPayloadsRef.current.get(msg.$id);
    if (!payload) {
      if (!activeChatId || !activeConversation) return;
      const parsed = parseMessageContent(msg.text);
      await dispatchOptimisticMessage({
        tempId: msg.$id,
        chatId: activeChatId,
        type: activeConversation.type,
        receiverId:
          activeConversation.type === 'dm'
            ? activeConversation.peer.uid
            : undefined,
        rawBody: parsed.body,
        reply: parsed.reply,
        imageFile: null,
      });
      return;
    }

    await dispatchOptimisticMessage({
      tempId: msg.$id,
      ...payload,
    });
  };

  const handleDiscardMessage = (messageId: string) => {
    failedPayloadsRef.current.delete(messageId);
    removeOfflineMessage(messageId);
    setClientMessageMeta((prev) => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setMessages((prev) => prev.filter((m) => m.$id !== messageId));
  };

  const handleComposerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitMessage();
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleCopyMessage = async (msg: MessageRow) => {
    const parsed = parseMessageContent(msg.text);
    const textToCopy = parsed.body || msg.text;
    try {
      await navigator.clipboard.writeText(textToCopy);
      pushToast('success', 'Mensaje copiado.');
    } catch {
      pushToast('error', 'No se pudo copiar el mensaje.');
    }
  };

  const handleSaveEditMessage = async (rowId: string, newText: string) => {
    const clean = newText.trim();
    if (!clean) return;
    setSavingEditId(rowId);
    try {
      const updated = await updateMessageRow(rowId, clean);
      if (!isMountedRef.current) return;
      setMessages((prev) =>
        prev.map((m) => (m.$id === rowId ? updated : m))
      );
      setEditingId(null);
      pushToast('success', 'Mensaje actualizado.');
    } catch (err) {
      if (!isMountedRef.current) return;
      const formatted = formatAppwriteError(err, 'No se pudo editar el mensaje');
      pushToast('error', formatted.message);
    } finally {
      if (isMountedRef.current) {
        setSavingEditId(null);
      }
    }
  };

  const handleDeleteMessage = async (rowId: string) => {
    if (rowId.startsWith('temp_')) {
      handleDiscardMessage(rowId);
      return;
    }
    setDeletingId(rowId);
    setSendError(null);
    try {
      await deleteMessageRow(rowId);
      setMessages((prev) => prev.filter((m) => m.$id !== rowId));
      pushToast('success', 'Mensaje eliminado.');
    } catch (err) {
      const formatted = formatAppwriteError(err, 'No se pudo eliminar el mensaje');
      setSendError(formatted);
      pushToast('error', formatted.message);
    } finally {
      setDeletingId(null);
    }
  };

  const insertEmoji = (emoji: string) => {
    setComposerText((prev) => `${prev}${emoji}`);
    textareaRef.current?.focus();
  };

  return (
    <div className="nexo-app-surface flex h-screen w-full overflow-hidden text-slate-900 dark:text-slate-100">
      <ServerRail
        mobileShowChat={mobileShowChat}
        workspaceScope={workspaceScope}
        showDmUnreadBadges={appSettings.showDmUnreadBadges}
        showServerUnreadBadges={appSettings.showServerUnreadBadges}
        unreadFriendsList={unreadFriendsList}
        serversLoading={serversLoading}
        servers={servers}
        unreadByServerId={unreadByServerId}
        appSettingsOpen={appSettingsOpen}
        onSelectHome={() => handleSelectHome()}
        onSelectDm={handleSelectDm}
        onSelectServer={handleSelectServer}
        onViewServerIcon={(srv) => setViewingServerForIcon(srv)}
        onOpenServerModal={() => setServerModalOpen(true)}
        onOpenAppSettings={() => setAppSettingsOpen(true)}
        onSignOut={onSignOut}
      />

      {/* 2. Contextual Secondary Sidebar (Home DMs/Canales OR Selected Server Panel) */}
      <aside
        className={`${
          mobileShowChat ? 'hidden md:flex' : 'flex'
        } nexo-sidebar-surface theme-border min-w-0 flex-1 shrink-0 flex-col border-r md:w-[300px] md:flex-none`}
      >
        {workspaceScope.mode === 'server' && activeServerMembership ? (
          /* SERVER PANEL */
          (() => {
            const effectiveServerRole =
              activeServerMembership.server.ownerId === profile.uid
                ? 'owner'
                : activeServerMembership.role || 'member';
            const isServerManager =
              effectiveServerRole === 'owner' || effectiveServerRole === 'admin';
            const serverRoleLabel =
              effectiveServerRole === 'owner'
                ? 'Propietario del servidor'
                : effectiveServerRole === 'admin'
                  ? 'Administrador'
                  : effectiveServerRole === 'moderator'
                    ? 'Moderador'
                    : 'Miembro';
            const activeInviteCode = getServerInviteCode(
              activeServerMembership.server
            );

            return (
              <>
                <div className="theme-border border-b px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setViewingServerForIcon(activeServerMembership.server)
                      }
                      className="group flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-85 focus:outline-none"
                      title="Toca para ver el icono del servidor en tamaño grande"
                      aria-label={`Ver icono de ${activeServerMembership.server.name}`}
                    >
                      <ServerAvatarBadge
                        server={activeServerMembership.server}
                        className="h-10 w-10 text-xs rounded-xl"
                      />
                      <div className="min-w-0">
                        <h2 className="theme-server-title truncate font-display text-base font-bold text-slate-900 dark:text-white transition-colors">
                          {activeServerMembership.server.name}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {serverRoleLabel}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isServerManager ? (
                        <button
                          type="button"
                          onClick={() => setServerSettingsOpen(true)}
                          title="Ajustes del servidor"
                          aria-label="Ajustes del servidor"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                          <span>Ajustes</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setServerSettingsOpen(true)}
                          title="Ver miembros e invitación"
                          aria-label="Ver miembros e invitación"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span>Miembros</span>
                        </button>
                      )}

                      {effectiveServerRole !== 'owner' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleLeaveServer(activeServerMembership)
                          }
                          disabled={
                            leavingServerId === activeServerMembership.server.$id
                          }
                          title="Salir del servidor"
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                        >
                          {leavingServerId === activeServerMembership.server.$id
                            ? 'Saliendo...'
                            : 'Salir'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Server inviteCode + Copy button */}
                  <div className="theme-elevated-surface theme-border mt-3 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <KeyRound className="theme-accent-text h-3.5 w-3.5 shrink-0 opacity-85" />
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Invitación:
                      </span>
                      <span className="truncate font-mono text-xs font-semibold tracking-wider text-slate-900 dark:text-white">
                        {activeInviteCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyInviteCode(activeInviteCode)}
                      className="theme-btn-soft inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                    >
                      {copiedInvite ? (
                        <>
                          <Check className="theme-accent-text h-3 w-3" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="nexo-scroll flex-1 overflow-y-auto px-2.5 py-3">
                  <ErrorBanner
                    error={serverChannelsError}
                    onRetry={() =>
                      loadChannelsForServer(activeServerMembership.server)
                    }
                    onDismiss={() => setServerChannelsError(null)}
                    className="mx-1 mb-3"
                  />

                  {serverChannelsLoading && serverChannels.length === 0 ? (
                    <div className="space-y-1.5 px-2">
                      {[0, 1].map((i) => (
                        <div
                          key={i}
                          className="h-9 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : serverChannels.length === 0 ? (
                    <div className="theme-elevated-surface theme-border mx-1 rounded-xl border border-dashed p-4 text-center">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Este servidor aún no tiene canales.
                      </p>
                      {isServerManager && (
                        <button
                          type="button"
                          onClick={() => setCreatingServerChannel(true)}
                          className="theme-btn-primary mt-2.5 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-all"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Crear canal</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {serverChannels.map((ch) => {
                        const isActive =
                          activeConversation?.type === 'server-channel' &&
                          activeConversation.channel.$id === ch.$id;
                        const canDelete =
                          isServerManager && serverChannels.length > 1;
                        const isAnnouncements = ch.type === 'announcements';
                        const chUnread = appSettings.showChannelUnreadBadges
                          ? unreadByChannelId[ch.$id] || 0
                          : 0;

                        return (
                          <div
                            key={ch.$id}
                            className={`group relative flex items-center gap-1 rounded-lg pr-1.5 transition-colors ${
                              isActive
                                ? 'nexo-accent-active text-white'
                                : chUnread > 0
                                  ? 'theme-row-hover text-slate-950 dark:text-white'
                                  : 'theme-row-hover text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {!isActive && chUnread > 0 && (
                              <span
                                aria-hidden="true"
                                className="theme-accent-solid absolute -left-1.5 top-1/2 h-2 w-1 -translate-y-1/2 rounded-r-full"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectServerChannel(
                                  activeServerMembership.server,
                                  ch
                                )
                              }
                              className={`flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-sm ${
                                chUnread > 0 && !isActive
                                  ? 'font-bold text-slate-950 dark:text-white'
                                  : 'font-medium'
                              }`}
                            >
                              {isAnnouncements ? (
                                <Megaphone
                                  className={`h-4 w-4 shrink-0 ${
                                    isActive
                                      ? 'text-white/90'
                                      : chUnread > 0
                                        ? 'text-slate-900 dark:text-white'
                                        : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                />
                              ) : (
                                <Hash
                                  className={`h-4 w-4 shrink-0 ${
                                    isActive
                                      ? 'text-white/90'
                                      : chUnread > 0
                                        ? 'text-slate-900 dark:text-white'
                                        : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                />
                              )}
                              <span className="truncate">{ch.name}</span>
                            </button>

                            {chUnread > 0 && (
                              <span
                                aria-label={`${chUnread} mensajes sin leer`}
                                className="shrink-0 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 font-mono text-[10px] font-bold tabular-nums text-white"
                              >
                                {formatUnreadBadge(chUnread)}
                              </span>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteServerChannel(ch)}
                                disabled={deletingServerChannelId === ch.$id}
                                title={`Borrar #${ch.name}`}
                                aria-label={`Borrar canal ${ch.name}`}
                                className={`shrink-0 rounded-md p-1 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 disabled:opacity-50 ${
                                  isActive
                                    ? 'text-white/85 hover:bg-white/20 hover:text-white'
                                    : 'text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400'
                                }`}
                              >
                                {deletingServerChannelId === ch.$id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            );
          })()
        ) : (
          /* HOME SIDEBAR: Chats Privados (DMs) & Canales de Usuarios */
          <>
            <div className="theme-border flex items-center justify-between gap-2 border-b px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandMark className="h-8 w-8 shrink-0" />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                    NexoChat
                  </h2>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'channels'
                      ? 'Canales públicos'
                      : 'Mensajes y Amigos'}
                  </p>
                </div>
              </div>
            </div>

            {/* Shareable @usuario bar */}
            <div className="theme-elevated-surface theme-border flex items-center justify-between gap-2 border-b px-4 py-2">
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tu usuario:{' '}
                </span>
                <span className="theme-accent-text font-mono text-xs font-semibold">
                  @{profile.username}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyMyUsername}
                className="theme-btn-soft inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                {copiedUsername ? (
                  <>
                    <Check className="theme-accent-text h-3 w-3" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>

            {/* Home Tab Switcher (Amigos vs Public Channels) + Discord Amigos Sub-Tabs */}
            <div className="theme-border space-y-2 border-b px-3 py-2.5">
              <div className="theme-tab-track flex items-center gap-1 rounded-lg p-1">
                <button
                  type="button"
                  onClick={() => handleSelectHome('chats')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'chats'
                      ? 'theme-tab-active text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Amigos</span>
                  {appSettings.showFriendRequestBadges &&
                    incomingPending.length > 0 && (
                      <span
                        aria-label={`${incomingPending.length} solicitudes de amistad recibidas`}
                        className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white"
                      >
                        {formatUnreadBadge(incomingPending.length)}
                      </span>
                    )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectHome('channels')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'channels'
                      ? 'theme-tab-active text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Canales</span>
                </button>
              </div>

              {workspaceScope.mode === 'home' &&
              workspaceScope.tab === 'chats' ? (
                <>
                  <div
                    role="tablist"
                    aria-label="Sección Amigos"
                    className="theme-tab-track flex items-center gap-1 rounded-lg p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={friendsTab === 'all'}
                      onClick={() => {
                        setFriendsTab('all');
                        setFriendsNotice(null);
                      }}
                      className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        friendsTab === 'all'
                          ? 'theme-tab-active text-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      Todos ({acceptedFriendships.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={friendsTab === 'pending'}
                      onClick={() => {
                        setFriendsTab('pending');
                        setFriendsNotice(null);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        friendsTab === 'pending'
                          ? 'theme-tab-active text-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      <span>Pendientes</span>
                      {appSettings.showFriendRequestBadges &&
                        incomingPending.length > 0 && (
                          <span
                            aria-label={`${incomingPending.length} solicitudes de amistad recibidas`}
                            className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white"
                          >
                            {formatUnreadBadge(incomingPending.length)}
                          </span>
                        )}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={friendsTab === 'add'}
                      onClick={() => {
                        setFriendsTab('add');
                        setFriendsNotice(null);
                      }}
                      className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        friendsTab === 'add'
                          ? 'theme-btn-primary text-white'
                          : 'theme-accent-text theme-hover-accent'
                      }`}
                    >
                      Añadir
                    </button>
                  </div>

                  {friendsTab === 'all' && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar en tus amigos..."
                        aria-label="Buscar en tus amigos"
                        className="theme-input w-full appearance-none rounded-lg py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-400"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar canales o @creador..."
                    aria-label="Buscar canales"
                    className="theme-input w-full appearance-none rounded-lg py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-400"
                  />
                </div>
              )}
            </div>

            {/* List Body */}
            <div className="nexo-scroll flex-1 overflow-y-auto px-2.5 py-3">
              {serversError && (
                <ErrorBanner
                  error={serversError}
                  onRetry={loadServers}
                  onDismiss={() => setServersError(null)}
                  className="mx-1 mb-3"
                />
              )}

              {workspaceScope.mode === 'home' &&
              workspaceScope.tab === 'chats' ? (
                <div className="space-y-4">
                  <ErrorBanner
                    error={friendshipsError}
                    onRetry={loadFriendships}
                    onDismiss={() => setFriendshipsError(null)}
                    className="mx-1"
                  />

                  {friendsNotice && (
                    <div className="mx-1 flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span className="flex-1">{friendsNotice}</span>
                      <button
                        type="button"
                        onClick={() => setFriendsNotice(null)}
                        aria-label="Cerrar aviso"
                        className="text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* TAB 1: TODOS (WhatsApp Statuses + Discord Notes + Accepted Friends) */}
                  {friendsTab === 'all' && (
                    <div className="space-y-4">
                      {/* WhatsApp-style 24h Status Circles */}
                      <section className="px-1">
                        <div className="flex items-center justify-between px-1 pb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Estados (24h)
                          </span>
                          <button
                            type="button"
                            onClick={() => setComposingStatus(true)}
                            className="theme-accent-text theme-hover-accent inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Subir</span>
                          </button>
                        </div>

                        <div className="nexo-scroll flex items-start gap-3 overflow-x-auto px-1 pb-1.5 pt-2.5">
                          {/* Mi estado ("+" first circle) */}
                          {(() => {
                            const myLatestStatus =
                              myActiveStatuses.length > 0
                                ? myActiveStatuses[myActiveStatuses.length - 1]
                                : null;
                            const hasMyStatus = Boolean(myLatestStatus);
                            return (
                              <div className="flex w-[58px] shrink-0 flex-col items-center gap-1.5">
                                <div className="relative">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (hasMyStatus) {
                                        setViewingStatusUserId(profile.uid);
                                      } else {
                                        setComposingStatus(true);
                                      }
                                    }}
                                    title={
                                      hasMyStatus
                                        ? 'Ver mi estado'
                                        : 'Publicar mi estado'
                                    }
                                    aria-label={
                                      hasMyStatus
                                        ? 'Ver mi estado'
                                        : 'Publicar mi estado'
                                    }
                                    className={`flex h-12 w-12 items-center justify-center overflow-hidden rounded-full transition-transform hover:scale-105 focus:outline-none ${
                                      hasMyStatus
                                        ? 'theme-accent-avatar-ring-offset'
                                        : 'ring-1 ring-slate-300 dark:ring-white/15'
                                    }`}
                                  >
                                    <StatusCircleContent
                                      user={profile}
                                      latestStatus={myLatestStatus}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setComposingStatus(true)}
                                    title="Agregar nuevo estado"
                                    aria-label="Agregar nuevo estado"
                                    className="theme-accent-solid absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 shadow-xs transition-all"
                                    style={{ borderColor: 'var(--theme-bg-panel)' }}
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                                <span className="w-full truncate text-center text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  Mi estado
                                </span>
                              </div>
                            );
                          })()}

                          {/* Accepted friends with active statuses or active notes */}
                          {friendSocialTrayItems.map((item) => {
                            const peer = item.user;
                            const label = peer.displayName || peer.username;

                            if (item.kind === 'status') {
                              const hasUnviewed = item.statuses.some(
                                (s) => !viewedStatusIds[s.$id]
                              );
                              return (
                                <div
                                  key={`status_${peer.uid}`}
                                  className="flex w-[58px] shrink-0 flex-col items-center gap-1.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewingStatusUserId(peer.uid)
                                    }
                                    title={`Ver estado de ${label}`}
                                    aria-label={`Ver estado de ${label}`}
                                    className={`flex h-12 w-12 items-center justify-center overflow-hidden rounded-full transition-transform hover:scale-105 focus:outline-none ${
                                      hasUnviewed
                                        ? 'theme-accent-avatar-ring-offset'
                                        : 'ring-2 ring-slate-400/50 ring-offset-2 ring-offset-white dark:ring-white/20 dark:ring-offset-neutral-950'
                                    }`}
                                  >
                                    <UserAvatar
                                      name={label}
                                      avatarUrl={peer.avatarUrl}
                                      size="fill"
                                      rounded="full"
                                    />
                                  </button>
                                  <span
                                    className={`w-full truncate text-center text-[11px] ${
                                      hasUnviewed
                                        ? 'font-semibold text-slate-900 dark:text-white'
                                        : 'font-medium text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {label}
                                  </span>
                                </div>
                              );
                            }

                            // item.kind === 'note'
                            return (
                              <div
                                key={`note_${peer.uid}`}
                                className="flex w-[62px] shrink-0 flex-col items-center gap-1.5"
                              >
                                <div className="relative">
                                  {/* Floating note bubble above avatar */}
                                  <div
                                    title={item.note.content || undefined}
                                    className="theme-note-bubble pointer-events-none absolute -top-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full px-1.5 py-0.5 shadow-md backdrop-blur-xs max-w-[62px]"
                                  >
                                    <Sparkles className="theme-accent-text h-2 w-2 shrink-0" />
                                    <span className="truncate font-sans text-[9px] font-medium leading-none">
                                      {item.note.content}
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewingFriendNote({
                                        user: peer,
                                        note: item.note,
                                      })
                                    }
                                    title={`Nota de ${label}: "${item.note.content}"`}
                                    aria-label={`Ver nota de ${label}`}
                                    className="theme-accent-avatar-ring-soft group relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full transition-transform hover:scale-105 focus:outline-none"
                                  >
                                    <UserAvatar
                                      name={label}
                                      avatarUrl={peer.avatarUrl}
                                      size="fill"
                                      rounded="full"
                                    />
                                  </button>

                                  {/* Small note badge icon on bottom right */}
                                  <div
                                    aria-hidden="true"
                                    className="theme-accent-solid pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 shadow-xs"
                                    style={{ borderColor: 'var(--theme-bg-panel)' }}
                                  >
                                    <Sparkles className="h-2 w-2 text-white" />
                                  </div>
                                </div>

                                <span className="w-full truncate text-center text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  {label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      {/* Compact Discord-style 24h Note Pill */}
                      <section className="px-1">
                        <div className="theme-note-pill flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors">
                          <button
                            type="button"
                            onClick={() => setEditingNote(true)}
                            title={
                              myActiveNote
                                ? 'Editar o borrar tu nota (24h)'
                                : 'Añadir una nota corta (24h)'
                            }
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left focus:bg-transparent focus:outline-none focus:ring-0"
                          >
                            <Sparkles className="theme-accent-text h-3 w-3 shrink-0" />
                            <span className="truncate text-[11px] text-slate-700 dark:text-slate-200">
                              {myActiveNote?.content ? (
                                myActiveNote.content
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500">
                                  Añadir nota (24h)...
                                </span>
                              )}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setEditingNote(true)}
                            aria-label={
                              myActiveNote
                                ? 'Editar o borrar nota'
                                : 'Añadir nota'
                            }
                            title={
                              myActiveNote
                                ? 'Editar o borrar nota'
                                : 'Añadir nota'
                            }
                            className="theme-hover-accent inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors focus:bg-transparent focus:outline-none focus:ring-0"
                          >
                            {myActiveNote ? (
                              <Pencil className="h-3 w-3" />
                            ) : (
                              <Plus className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </section>

                      <section>
                        <div className="flex items-center justify-between px-2 pb-2">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Amigos ({acceptedFriendships.length})
                          </span>
                          <button
                            type="button"
                            onClick={loadFriendships}
                            disabled={friendshipsLoading}
                            aria-label="Actualizar amigos"
                            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                friendshipsLoading ? 'animate-spin' : ''
                              }`}
                            />
                          </button>
                        </div>

                        {friendshipsLoading && acceptedFriendships.length === 0 ? (
                          <div className="space-y-2 px-2">
                            {[0, 1].map((i) => (
                              <div key={i} className="flex items-center gap-3 py-2">
                                <div className="h-10 w-10 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                                <div className="flex-1 space-y-1.5">
                                  <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                                  <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : filteredAcceptedFriends.length === 0 ? (
                          <div className="theme-elevated-surface theme-border mx-1 mt-2 rounded-xl border p-4 text-center">
                            <Lock className="mx-auto h-5 w-5 text-slate-400" />
                            <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                              {searchQuery.trim()
                                ? 'Sin amigos que coincidan'
                                : 'Aún no tienes amigos aceptados'}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {searchQuery.trim()
                                ? 'Prueba otro nombre o @usuario.'
                                : 'Envía una solicitud desde Añadir amigo. Solo podrán chatear cuando la acepte.'}
                            </p>
                            {!searchQuery.trim() && (
                              <button
                                type="button"
                                onClick={() => setFriendsTab('add')}
                                className="theme-btn-primary mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-all"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                <span>Añadir amigo</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            {filteredAcceptedFriends.map((entry) => {
                              const { peer, friendship } = entry;
                              const dmId = buildDmChatId(profile.uid, peer.uid);
                              const isActive =
                                activeConversation?.type === 'dm' &&
                                activeConversation.chatId === dmId;
                              const unreadCount = appSettings.showDmUnreadBadges
                                ? unreadByUid[peer.uid] || 0
                                : 0;
                              const busy = friendshipBusyId === friendship.$id;
                              const peerNote = notesByUserId[peer.uid]?.content;

                              return (
                                <div
                                  key={friendship.$id}
                                  className={`group flex items-center gap-1 rounded-xl pr-1.5 transition-colors ${
                                    isActive
                                      ? 'nexo-accent-active text-white'
                                      : 'theme-row-hover text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenProfileCard(peer, {
                                          initialFriendship: entry,
                                        });
                                      }}
                                      title={`Ver perfil de @${peer.username}`}
                                      aria-label={`Ver perfil de @${peer.username}`}
                                      className="shrink-0 transition-transform hover:scale-105 focus:outline-none"
                                    >
                                      <UserAvatar
                                        name={peer.displayName || peer.username}
                                        avatarUrl={peer.avatarUrl}
                                        size="md"
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSelectDm(peer)}
                                      className="min-w-0 flex-1 text-left focus:outline-none"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <p
                                          className={`truncate text-sm hover:underline ${
                                            unreadCount > 0 && !isActive
                                              ? 'font-bold text-slate-950 dark:text-white'
                                              : isActive
                                                ? 'font-semibold text-white'
                                                : 'font-medium text-slate-700 dark:text-slate-300'
                                          }`}
                                        >
                                          {peer.displayName || peer.username}
                                        </p>
                                        {unreadCount > 0 ? (
                                          <span className="shrink-0 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 font-mono text-[10px] font-bold tabular-nums text-white">
                                            {formatUnreadBadge(unreadCount)}
                                          </span>
                                        ) : (
                                          <span
                                            className={`shrink-0 font-mono text-[11px] ${
                                              isActive
                                                ? 'text-white/85'
                                                : 'text-slate-400 dark:text-slate-500'
                                            }`}
                                          >
                                            @{peer.username}
                                          </span>
                                        )}
                                      </div>
                                      {(!appSettings.hideListPreviews ||
                                        unreadCount > 0) && (
                                        <p
                                          className={`truncate text-xs ${
                                            isActive
                                              ? 'text-white/85'
                                              : unreadCount > 0
                                                ? 'font-semibold text-slate-900 dark:text-slate-100'
                                                : peerNote
                                                  ? 'theme-accent-text'
                                                  : 'text-slate-500 dark:text-slate-400'
                                          }`}
                                        >
                                          {unreadCount > 0
                                            ? `${unreadCount} ${
                                                unreadCount === 1
                                                  ? 'mensaje nuevo'
                                                  : 'mensajes nuevos'
                                              }`
                                            : peerNote
                                              ? `✦ ${peerNote}`
                                              : peer.bio?.trim() || 'Chat privado'}
                                        </p>
                                      )}
                                    </button>
                                  </div>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteFriendship(entry)}
                                  disabled={busy}
                                  title={`Eliminar a @${peer.username} de amigos`}
                                  aria-label={`Eliminar amigo ${peer.username}`}
                                  className={`shrink-0 rounded-lg p-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 disabled:opacity-50 ${
                                    isActive
                                      ? 'text-white/85 hover:bg-white/20 hover:text-white'
                                      : 'text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400'
                                  }`}
                                >
                                  {busy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <UserMinus className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      </section>
                    </div>
                  )}

                  {/* TAB 2: PENDIENTES (Solicitudes recibidas & Solicitudes enviadas) */}
                  {friendsTab === 'pending' && (
                    <div className="space-y-5">
                      {/* Solicitudes recibidas */}
                      <section>
                        <div className="flex items-center justify-between px-2 pb-2">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Solicitudes recibidas ({incomingPending.length})
                          </span>
                          <button
                            type="button"
                            onClick={loadFriendships}
                            disabled={friendshipsLoading}
                            aria-label="Actualizar solicitudes"
                            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                friendshipsLoading ? 'animate-spin' : ''
                              }`}
                            />
                          </button>
                        </div>

                        {incomingPending.length === 0 ? (
                          <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                            No tienes solicitudes recibidas pendientes.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {incomingPending.map((entry) => {
                              const { peer, friendship } = entry;
                              const busy = friendshipBusyId === friendship.$id;
                              return (
                                <div
                                  key={friendship.$id}
                                  className="theme-elevated-surface theme-border rounded-xl border p-2.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenProfileCard(peer, {
                                        initialFriendship: entry,
                                      })
                                    }
                                    title={`Ver perfil de @${peer.username}`}
                                    className="flex min-w-0 w-full items-center gap-2.5 text-left group hover:opacity-90 focus:outline-none"
                                  >
                                    <UserAvatar
                                      name={peer.displayName || peer.username}
                                      avatarUrl={peer.avatarUrl}
                                      size="sm"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-slate-900 group-hover:underline dark:text-white">
                                        {peer.displayName || peer.username}
                                      </p>
                                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        @{peer.username} · Solicitud recibida
                                      </p>
                                    </div>
                                  </button>

                                  <div className="mt-2.5 flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleAcceptFriend(entry)}
                                      disabled={busy}
                                      className="theme-btn-primary flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white transition-all disabled:opacity-50"
                                    >
                                      {busy ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <Check className="h-3.5 w-3.5" />
                                      )}
                                      <span>Aceptar</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDeleteFriendship(entry)
                                      }
                                      disabled={busy}
                                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                      <span>Rechazar</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      {/* Solicitudes enviadas */}
                      <section>
                        <div className="px-2 pb-2">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Solicitudes enviadas ({outgoingPending.length})
                          </span>
                        </div>

                        {outgoingPending.length === 0 ? (
                          <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                            No tienes solicitudes enviadas en espera.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {outgoingPending.map((entry) => {
                              const { peer, friendship } = entry;
                              const busy = friendshipBusyId === friendship.$id;
                              return (
                                <div
                                  key={friendship.$id}
                                  className="theme-elevated-surface theme-border rounded-xl border p-2.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenProfileCard(peer, {
                                          initialFriendship: entry,
                                        })
                                      }
                                      title={`Ver perfil de @${peer.username}`}
                                      className="flex min-w-0 items-center gap-2.5 text-left group hover:opacity-90 focus:outline-none"
                                    >
                                      <UserAvatar
                                        name={peer.displayName || peer.username}
                                        avatarUrl={peer.avatarUrl}
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-semibold text-slate-900 group-hover:underline dark:text-white">
                                          {peer.displayName || peer.username}
                                        </p>
                                        <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                          @{peer.username}
                                        </p>
                                      </div>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDeleteFriendship(entry)
                                      }
                                      disabled={busy}
                                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300 whitespace-nowrap shrink-0"
                                    >
                                      {busy ? 'Cancelando...' : 'Cancelar'}
                                    </button>
                                  </div>
                                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                                    <Clock className="h-3 w-3 shrink-0" />
                                    <span>
                                      Espera a que acepte la solicitud para chatear.
                                    </span>
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    </div>
                  )}

                  {/* TAB 3: AÑADIR AMIGO */}
                  {friendsTab === 'add' && (
                    <section className="space-y-3 px-1">
                      <div className="theme-elevated-surface theme-border rounded-xl border p-3">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Añadir amigo por @usuario
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          Escribe el @usuario exacto para enviar una solicitud de
                          amistad.
                        </p>

                        <form
                          onSubmit={handleInlineAddFriendSearch}
                          className="mt-3 space-y-2"
                        >
                          <div className="relative flex items-center">
                            <span className="pointer-events-none absolute left-3 font-mono text-xs font-semibold text-slate-400">
                              @
                            </span>
                            <input
                              type="text"
                              value={addFriendInput}
                              onChange={(e) => {
                                setAddFriendInput(
                                  e.target.value.replace(/^@+/, '')
                                );
                                setAddFriendInfo(null);
                                setAddFriendSuccess(null);
                              }}
                              placeholder="usuario.exacto"
                              aria-label="@usuario exacto"
                              className="theme-input w-full appearance-none rounded-lg py-2 pl-7 pr-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-400"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={
                              addFriendSearching || !addFriendInput.trim()
                            }
                            className="theme-btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition-all disabled:opacity-50"
                          >
                            {addFriendSearching ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Search className="h-3.5 w-3.5" />
                            )}
                            <span>Buscar @usuario</span>
                          </button>
                        </form>
                      </div>

                      <ErrorBanner
                        error={addFriendError}
                        onDismiss={() => setAddFriendError(null)}
                      />

                      {addFriendInfo && (
                        <p className="px-1 text-xs text-amber-700 dark:text-amber-400">
                          {addFriendInfo}
                        </p>
                      )}

                      {addFriendSuccess && (
                        <div className="nexo-accent-tint-border theme-accent-soft theme-accent-text flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs">
                          <CheckCircle2 className="theme-accent-text mt-0.5 h-4 w-4 shrink-0" />
                          <span>{addFriendSuccess}</span>
                        </div>
                      )}

                      {addFriendFound &&
                        (() => {
                          const existingRel =
                            friendships.find(
                              (f) => f.peer.uid === addFriendFound.uid
                            ) ?? null;

                          return (
                            <div className="theme-panel-surface theme-border rounded-xl border p-3">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar
                                  name={
                                    addFriendFound.displayName ||
                                    addFriendFound.username
                                  }
                                  avatarUrl={addFriendFound.avatarUrl}
                                  size="md"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                    {addFriendFound.displayName ||
                                      addFriendFound.username}
                                  </p>
                                  <p className="theme-accent-text truncate font-mono text-xs">
                                    @{addFriendFound.username}
                                  </p>
                                </div>
                              </div>

                              <div className="mt-3">
                                {existingRel?.friendship.status ===
                                'accepted' ? (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="theme-accent-text inline-flex items-center gap-1 text-xs font-medium">
                                      <UserCheck className="h-3.5 w-3.5" />
                                      <span>Ya es tu amigo</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSelectDm(addFriendFound)
                                      }
                                      className="theme-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                                    >
                                      Abrir DM
                                    </button>
                                  </div>
                                ) : existingRel?.friendship.status ===
                                  'pending' ? (
                                  existingRel.direction === 'outgoing' ? (
                                    <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                                      <Clock className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        Solicitud pendiente. Espera a que la acepte.
                                      </span>
                                    </p>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setFriendsTab('pending')}
                                      className="theme-btn-primary w-full rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                                    >
                                      Te envió solicitud · Ir a Pendientes
                                    </button>
                                  )
                                ) : existingRel?.friendship.status ===
                                  'blocked' ? (
                                  <p className="text-xs text-red-600 dark:text-red-400">
                                    No disponible para solicitudes.
                                  </p>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={handleInlineSendFriendRequest}
                                    disabled={addFriendSending}
                                    className="theme-btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition-all disabled:opacity-50"
                                  >
                                    {addFriendSending ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <UserPlus className="h-3.5 w-3.5" />
                                    )}
                                    <span>
                                      {addFriendSending
                                        ? 'Enviando solicitud...'
                                        : 'Agregar amigo'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                    </section>
                  )}
                </div>
              ) : (
                /* Canales públicos de usuarios (tabla Canales) */
                <div className="space-y-5">
                  <ErrorBanner
                    error={channelsError}
                    onRetry={loadChannels}
                    onDismiss={() => setChannelsError(null)}
                    className="mx-1"
                  />

                  <section>
                    <div className="flex items-center justify-between px-2 pb-2">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Mis canales ({myChannels.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setCreatingChannel(true)}
                        className="theme-accent-text inline-flex items-center gap-1 text-xs font-medium hover:underline"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Crear canal</span>
                      </button>
                    </div>

                    {myChannels.length === 0 ? (
                      <div className="theme-elevated-surface theme-border mx-1 rounded-xl border border-dashed p-3 text-center">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Aún no has creado ningún canal propio.
                        </p>
                        <button
                          type="button"
                          onClick={() => setCreatingChannel(true)}
                          className="theme-btn-primary mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-all"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Crear mi canal</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {myChannels.map((ch) => {
                          const isActive =
                            activeConversation?.type === 'channel' &&
                            activeConversation.channel.$id === ch.$id;
                          const createdDate = formatChannelDate(ch.$createdAt);
                          return (
                            <div
                              key={ch.$id}
                              className={`group flex items-center gap-1 rounded-xl pr-1.5 transition-colors ${
                                isActive
                                  ? 'nexo-accent-active text-white'
                                  : 'theme-row-hover text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleSelectChannel(ch)}
                                className="flex min-w-0 flex-1 items-start gap-2.5 px-2.5 py-2 text-left"
                              >
                                <div
                                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                    isActive
                                      ? 'bg-white/20 text-white'
                                      : 'theme-elevated-surface text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  <Hash className="h-4 w-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="truncate text-sm font-semibold">
                                      {ch.name}
                                    </span>
                                    {createdDate && (
                                      <span
                                        className={`shrink-0 font-mono text-[11px] tabular-nums ${
                                          isActive
                                            ? 'text-white/85'
                                            : 'text-slate-400 dark:text-slate-500'
                                        }`}
                                      >
                                        {createdDate}
                                      </span>
                                    )}
                                  </div>
                                  {!appSettings.hideListPreviews &&
                                    ch.description && (
                                      <p
                                        className={`truncate text-xs ${
                                          isActive
                                            ? 'text-white/85'
                                            : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {ch.description}
                                      </p>
                                    )}
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteChannel(ch)}
                                disabled={deletingChannelId === ch.$id}
                                title="Borrar canal"
                                aria-label={`Borrar canal ${ch.name}`}
                                className={`shrink-0 rounded-lg p-1.5 transition-colors disabled:opacity-50 ${
                                  isActive
                                    ? 'text-white/85 hover:bg-white/20 hover:text-white'
                                    : 'text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/50 dark:hover:text-red-400'
                                }`}
                              >
                                {deletingChannelId === ch.$id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section>
                    <div className="flex items-center justify-between px-2 pb-2">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Canales de otros usuarios ({otherUsersChannels.length})
                      </span>
                      <button
                        type="button"
                        onClick={loadChannels}
                        disabled={channelsLoading}
                        aria-label="Actualizar canales"
                        className="theme-hover-accent rounded-md p-1 text-slate-500 disabled:opacity-50 dark:text-slate-400"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            channelsLoading ? 'animate-spin' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {channelsLoading && channels.length === 0 ? (
                      <div className="space-y-2 px-2">
                        {[0, 1].map((i) => (
                          <div key={i} className="flex items-center gap-2.5 py-1.5">
                            <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                            <div className="flex-1 space-y-1.5">
                              <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                              <div className="h-2.5 w-20 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : otherUsersChannels.length === 0 ? (
                      <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                        {searchQuery.trim()
                          ? 'Sin canales de otros usuarios que coincidan.'
                          : 'Todavía no hay canales creados por otros usuarios.'}
                      </p>
                    ) : (
                      <div className="space-y-0.5">
                        {otherUsersChannels.map((ch) => {
                          const isActive =
                            activeConversation?.type === 'channel' &&
                            activeConversation.channel.$id === ch.$id;
                          const createdDate = formatChannelDate(ch.$createdAt);
                          return (
                            <button
                              key={ch.$id}
                              type="button"
                              onClick={() => handleSelectChannel(ch)}
                              className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                isActive
                                  ? 'nexo-accent-active text-white'
                                  : 'theme-row-hover text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <div
                                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : 'theme-elevated-surface text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <Hash className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="truncate text-sm font-semibold">
                                    {ch.name}
                                  </span>
                                  <span
                                    className={`shrink-0 truncate font-mono text-[11px] ${
                                      isActive
                                        ? 'text-white/85'
                                        : 'text-slate-400 dark:text-slate-500'
                                    }`}
                                  >
                                    @{ch.ownerUsername}
                                  </span>
                                </div>
                                {!appSettings.hideListPreviews && (
                                  <div
                                    className={`flex items-center justify-between gap-2 text-xs ${
                                      isActive
                                        ? 'text-white/85'
                                        : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    <p className="truncate">
                                      {ch.description ||
                                        `Creado por @${ch.ownerUsername}`}
                                    </p>
                                    {createdDate && (
                                      <span className="shrink-0 font-mono text-[10px] tabular-nums opacity-80">
                                        {createdDate}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          </>
        )}

        <CurrentUserFooter
          profile={profile}
          onOpenProfile={() => handleOpenProfileCard(profile)}
          onEditProfile={() => setEditingProfile(true)}
        />
      </aside>

      {/* 3. Main Chat Pane */}
      <main
        className={`${
          mobileShowChat ? 'flex' : 'hidden md:flex'
        } nexo-app-surface min-w-0 flex-1 flex-col`}
      >
        {!activeConversation ? (
          /* Empty Selection State */
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="theme-panel-surface theme-border max-w-md rounded-2xl border p-8 shadow-sm">
              <div className="theme-accent-soft theme-accent-text mx-auto flex h-12 w-12 items-center justify-center rounded-xl">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
                Bienvenido a NexoChat
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Chatea en privado agregando amigos por su{' '}
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  @usuario
                </span>{' '}
                exacto o crea tu propio servidor estilo Discord en la barra izquierda.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setAddingContact(true)}
                  className="theme-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Agregar amigo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setServerModalOpen(true)}
                  className="theme-btn-soft inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>Crear o unirse a servidor</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <header className="theme-header-surface theme-border flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  aria-label="Volver a la lista"
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>

                {activeConversation.type === 'server-channel' ? (
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setViewingServerForIcon(activeConversation.server)
                      }
                      className="group relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-800 font-display text-xs font-bold text-white shadow-xs transition-transform hover:scale-105 focus:outline-none"
                      title={`Toca para ver el icono de ${activeConversation.server.name} en tamaño grande`}
                      aria-label={`Ver icono de ${activeConversation.server.name}`}
                    >
                      <ServerAvatarBadge
                        server={activeConversation.server}
                        className="h-9 w-9 text-xs rounded-xl"
                      />
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {activeConversation.channel.type === 'announcements' ? (
                            <Megaphone className="h-4 w-4 shrink-0 text-amber-500" />
                          ) : (
                            <Hash className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                            {activeConversation.channel.name}
                          </h1>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          <button
                            type="button"
                            onClick={() =>
                              setViewingServerForIcon(activeConversation.server)
                            }
                            className="theme-server-title font-medium text-slate-700 hover:underline dark:text-slate-300 focus:outline-none"
                            title={`Ver icono de ${activeConversation.server.name}`}
                          >
                            {activeConversation.server.name}
                          </button>{' '}
                          ·{' '}
                          {activeConversation.channel.type === 'announcements'
                            ? 'Anuncios'
                            : 'Canal de servidor'}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : activeConversation.type === 'channel' ? (
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="theme-accent-soft theme-accent-text flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                      <Hash className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {activeConversation.channel.name}
                        </h1>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Canal · por{' '}
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenProfileCard({
                                uid: activeConversation.channel.ownerId,
                                username: activeConversation.channel.ownerUsername,
                              })
                            }
                            className="font-mono text-slate-700 dark:text-slate-300 hover:underline focus:outline-none"
                            title={`Ver perfil de @${activeConversation.channel.ownerUsername}`}
                          >
                            @{activeConversation.channel.ownerUsername}
                          </button>
                          {activeConversation.channel.$createdAt
                            ? ` · ${formatChannelDate(
                                activeConversation.channel.$createdAt
                              )}`
                            : ''}
                        </span>
                      </div>
                      {activeConversation.channel.description && (
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {activeConversation.channel.description}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenProfileCard(activeConversation.peer, {
                        initialFriendship: activeDmRelation,
                      })
                    }
                    className="flex min-w-0 items-center gap-3 text-left group hover:opacity-90 transition-opacity focus:outline-none"
                    title={`Ver perfil de @${activeConversation.peer.username}`}
                  >
                    <UserAvatar
                      name={
                        activeConversation.peer.displayName ||
                        activeConversation.peer.username
                      }
                      avatarUrl={activeConversation.peer.avatarUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <h1 className="truncate font-display text-base font-bold text-slate-900 group-hover:underline dark:text-white">
                          {activeConversation.peer.displayName}
                        </h1>
                        <span className="theme-accent-text font-mono text-xs">
                          @{activeConversation.peer.username}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {activeConversation.peer.bio?.trim() ||
                          'Chat privado 1 a 1'}
                      </p>
                    </div>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="hidden items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 sm:flex whitespace-nowrap">
                  {realtimeStatus === 'connected' ? (
                    <>
                      <Wifi className="theme-accent-text h-3.5 w-3.5" />
                      <span>En vivo</span>
                    </>
                  ) : realtimeStatus === 'connecting' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                      <span>Conectando</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      <span>Sincronización automática</span>
                    </>
                  )}
                </div>

                {activeConversation.type === 'channel' &&
                  activeConversation.channel.ownerId === profile.uid && (
                    <button
                      type="button"
                      onClick={() =>
                        handleDeleteChannel(activeConversation.channel)
                      }
                      disabled={
                        deletingChannelId === activeConversation.channel.$id
                      }
                      title="Borrar mi canal"
                      aria-label="Borrar mi canal"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                    >
                      {deletingChannelId === activeConversation.channel.$id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span className="hidden lg:inline">Borrar canal</span>
                    </button>
                  )}

                {activeConversation.type === 'dm' && activeDmRelation && (
                  <button
                    type="button"
                    onClick={() => handleDeleteFriendship(activeDmRelation)}
                    disabled={friendshipBusyId === activeDmRelation.friendship.$id}
                    title="Eliminar amigo"
                    aria-label="Eliminar amigo"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                  >
                    {friendshipBusyId === activeDmRelation.friendship.$id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserMinus className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden lg:inline">Eliminar amigo</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setInChatSearchOpen((prev) => {
                      const next = !prev;
                      if (!next) setInChatSearchQuery('');
                      return next;
                    });
                  }}
                  title="Buscar en este chat"
                  aria-label="Buscar en este chat"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    inChatSearchOpen
                      ? 'nexo-accent-tint-bg nexo-accent-tint-border theme-accent-text'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Buscar</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    activeChatId &&
                    loadMessages(activeChatId, activeLegacyDmId)
                  }
                  disabled={messagesLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      messagesLoading ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">Actualizar</span>
                </button>
              </div>
            </header>

            {inChatSearchOpen && (
              <div className="theme-header-surface theme-border border-b px-4 py-2 sm:px-6">
                <div className="mx-auto flex max-w-4xl items-center gap-2">
                  <div className="theme-input-surface theme-border theme-focus-within-ring flex flex-1 items-center gap-2 rounded-lg border px-3 py-1.5">
                    <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <input
                      type="text"
                      value={inChatSearchQuery}
                      onChange={(e) => setInChatSearchQuery(e.target.value)}
                      placeholder="Buscar en los mensajes cargados..."
                      autoFocus
                      className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                    />
                    {inChatSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setInChatSearchQuery('')}
                        aria-label="Limpiar búsqueda"
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {inChatSearchQuery.trim() && (
                    <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {visibleMessages.length}{' '}
                      {visibleMessages.length === 1 ? 'resultado' : 'resultados'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setInChatSearchOpen(false);
                      setInChatSearchQuery('');
                    }}
                    className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}

            <MessageFeed
              compactMessages={appSettings.compactMessages}
              activeConversation={activeConversation}
              currentUserUid={profile.uid}
              messages={visibleMessages}
              clientMessageMeta={clientMessageMeta}
              messagesLoading={messagesLoading}
              messagesError={messagesError}
              deletingId={deletingId}
              editingId={editingId}
              savingEditId={savingEditId}
              profilesByUid={profilesByUid}
              profilesByUsername={profilesByUsername}
              messagesEndRef={messagesEndRef}
              scrollContainerRef={scrollContainerRef}
              unreadBelowCount={unreadBelowCount}
              searchActive={inChatSearchOpen}
              searchQuery={inChatSearchQuery}
              onScrollFeed={handleScrollFeed}
              onJumpToBottom={handleJumpToBottom}
              onRetry={() =>
                activeChatId && loadMessages(activeChatId, activeLegacyDmId)
              }
              onDismissError={() => setMessagesError(null)}
              onRetryMessage={handleRetryMessage}
              onDiscardMessage={handleDiscardMessage}
              onCopyMessage={handleCopyMessage}
              onReplyMessage={(quote) => {
                setReplyTo(quote);
                textareaRef.current?.focus();
              }}
              onStartEdit={(id) => setEditingId(id)}
              onCancelEdit={() => setEditingId(null)}
              onSaveEdit={handleSaveEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onOpenProfileCard={handleOpenProfileCard}
              onPreviewImage={(url) => setPreviewImageUrl(url)}
              hasMoreMessages={messagesHasMore}
              loadingOlderMessages={loadingOlderMessages}
              onLoadOlder={loadOlderMessages}
            />

            <ChatComposer
              activeConversation={activeConversation}
              isActiveDmAllowed={isActiveDmAllowed}
              activeDmRelation={activeDmRelation}
              friendshipBusyId={friendshipBusyId}
              sendError={sendError}
              emojiOpen={emojiOpen}
              composerText={composerText}
              sending={sending}
              uploadingAttachment={uploadingAttachment}
              replyTo={replyTo}
              pendingImagePreview={pendingImagePreview}
              pendingImageName={pendingImageName}
              textareaRef={textareaRef}
              typingUsersList={Array.from(typingUsers.values())}
              onDismissError={() => setSendError(null)}
              onAcceptFriend={handleAcceptFriend}
              onToggleEmoji={() => setEmojiOpen((prev) => !prev)}
              onInsertEmoji={insertEmoji}
              onChangeText={handleComposerTextChange}
              onKeyDown={handleComposerKeyDown}
              onSubmit={handleComposerSubmit}
              onCancelReply={() => setReplyTo(null)}
              onSelectImageFile={handleSelectImageFile}
              onRemoveImage={clearPendingImage}
            />
          </>
        )}
      </main>

      {/* Modals */}
      {addingContact && (
        <AddContactModal
          myProfile={profile}
          existingFriendships={friendships}
          onClose={() => setAddingContact(false)}
          onRequestSent={(entry) => {
            setFriendships((prev) => {
              if (prev.some((f) => f.friendship.$id === entry.friendship.$id)) {
                return prev;
              }
              return [...prev, entry];
            });
            setWorkspaceScope({ mode: 'home', tab: 'chats' });
            setFriendsTab('pending');
          }}
          onGoToPending={() => {
            setWorkspaceScope({ mode: 'home', tab: 'chats' });
            setFriendsTab('pending');
          }}
          onOpenDm={(peer) => {
            handleSelectDm(peer);
          }}
        />
      )}

      {creatingChannel && (
        <CreateChannelModal
          profile={profile}
          existingChannels={channels}
          onClose={() => setCreatingChannel(false)}
          onCreated={(newChannel) => {
            setChannels((prev) => {
              if (prev.some((ch) => ch.$id === newChannel.$id)) return prev;
              return [newChannel, ...prev];
            });
            handleSelectChannel(newChannel);
            setCreatingChannel(false);
          }}
        />
      )}

      {serverModalOpen && (
        <ServerModal
          profile={profile}
          onClose={() => setServerModalOpen(false)}
          onServerCreated={(membership, defaultChannel) => {
            setServers((prev) => [...prev, membership]);
            setWorkspaceScope({
              mode: 'server',
              serverId: membership.server.$id,
            });
            setServerChannelsForServer(membership.server.$id, [defaultChannel]);
            setActiveConversation({
              type: 'server-channel',
              server: membership.server,
              channel: defaultChannel,
            });
            setMobileShowChat(true);
            setServerModalOpen(false);
          }}
          onServerJoined={(membership) => {
            setServers((prev) => {
              if (prev.some((m) => m.server.$id === membership.server.$id)) {
                return prev;
              }
              return [...prev, membership];
            });
            setWorkspaceScope({
              mode: 'server',
              serverId: membership.server.$id,
            });
            setServerModalOpen(false);
            loadChannelsForServer(membership.server, true);
          }}
        />
      )}

      {creatingServerChannel && activeServerMembership && (
        <CreateServerChannelModal
          server={activeServerMembership.server}
          existingChannels={serverChannels}
          onClose={() => setCreatingServerChannel(false)}
          onCreated={(newChannel) => {
            setServerChannelsForServer(
              activeServerMembership.server.$id,
              (prev) => {
                if (prev.some((ch) => ch.$id === newChannel.$id)) return prev;
                return [...prev, newChannel];
              }
            );
            handleSelectServerChannel(
              activeServerMembership.server,
              newChannel
            );
            setCreatingServerChannel(false);
          }}
        />
      )}

      {serverSettingsOpen && activeServerMembership && (
        <ServerSettingsView
          server={activeServerMembership.server}
          currentUserUid={profile.uid}
          currentUserProfile={profile}
          currentUserRole={activeServerMembership.role}
          channels={serverChannels}
          onClose={() => setServerSettingsOpen(false)}
          onSelectMemberProfile={(targetUser, role) => {
            handleOpenProfileCard(targetUser, { serverRole: role });
          }}
          onServerUpdated={(updated) => {
            setServers((prev) =>
              prev.map((m) =>
                m.server.$id === updated.$id ? { ...m, server: updated } : m
              )
            );
            setActiveConversation((prev) =>
              prev?.type === 'server-channel' && prev.server.$id === updated.$id
                ? { ...prev, server: updated }
                : prev
            );
          }}
          onChannelsChanged={(nextChannels) => {
            setServerChannelsForServer(
              activeServerMembership.server.$id,
              nextChannels
            );
            setActiveConversation((prev) => {
              if (prev?.type !== 'server-channel') return prev;
              if (prev.server.$id !== activeServerMembership.server.$id) {
                return prev;
              }
              const updatedCurrent = nextChannels.find(
                (ch) => ch.$id === prev.channel.$id
              );
              if (updatedCurrent) {
                return { ...prev, channel: updatedCurrent };
              }
              if (nextChannels.length > 0) {
                return { ...prev, channel: nextChannels[0] };
              }
              setMobileShowChat(false);
              return null;
            });
          }}
          onServerDeleted={(deletedServerId) => {
            setServers((prev) =>
              prev.filter((m) => m.server.$id !== deletedServerId)
            );
            setServerChannelsByServerId((prev) => {
              const next = { ...prev };
              delete next[deletedServerId];
              return next;
            });
            setActiveConversation((prev) =>
              prev?.type === 'server-channel' &&
              prev.server.$id === deletedServerId
                ? null
                : prev
            );
            setWorkspaceScope({ mode: 'home', tab: 'chats' });
            setMobileShowChat(false);
            setServerSettingsOpen(false);
          }}
        />
      )}

      {editingProfile && (
        <ProfileSettingsView
          accountUser={accountUser}
          profile={profile}
          onClose={() => setEditingProfile(false)}
          onSignOut={onSignOut}
          onProfileUpdated={(updated) => {
            onProfileUpdated(updated);
          }}
        />
      )}

      {viewingProfile && (
        <UserProfileCardModal
          currentUser={profile}
          targetUser={
            viewingProfile.user.uid === profile.uid
              ? profile
              : viewingProfile.user
          }
          initialFriendship={viewingProfile.initialFriendship}
          activeNote={notesByUserId[viewingProfile.user.uid] ?? null}
          onNoteUpdated={(savedNote) => {
            setSocialNowMs(Date.now());
            setSocialRows((prev) => {
              const withoutNotes = prev.filter(
                (r) =>
                  !(r.userId === viewingProfile.user.uid && r.type === 'notes')
              );
              return savedNote ? [savedNote, ...withoutNotes] : withoutNotes;
            });
          }}
          serverContext={viewingProfile.serverContext}
          onOpenDm={(peer) => {
            setViewingProfile(null);
            handleSelectDm(peer);
          }}
          onEditProfile={() => {
            setViewingProfile(null);
            setEditingProfile(true);
          }}
          onFriendshipUpdated={() => {
            loadFriendships();
          }}
          onClose={() => setViewingProfile(null)}
        />
      )}

      {editingNote && (
        <NoteEditorModal
          userId={profile.uid}
          existingNote={myActiveNote}
          onSaved={(savedNote) => {
            setSocialNowMs(Date.now());
            setSocialRows((prev) => {
              const withoutNotes = prev.filter(
                (r) => !(r.userId === profile.uid && r.type === 'notes')
              );
              return savedNote ? [savedNote, ...withoutNotes] : withoutNotes;
            });
          }}
          onClose={() => setEditingNote(false)}
        />
      )}

      {composingStatus && (
        <StatusComposerModal
          userId={profile.uid}
          onPublished={(created) => {
            setSocialNowMs(Date.now());
            setSocialRows((prev) => {
              if (prev.some((r) => r.$id === created.$id)) return prev;
              return [created, ...prev];
            });
          }}
          onClose={() => setComposingStatus(false)}
        />
      )}

      {viewingStatusUserId && statusViewerGroups.length > 0 && (
        <StatusViewerModal
          groups={statusViewerGroups}
          initialUserId={viewingStatusUserId}
          currentUserId={profile.uid}
          onViewedStatus={(statusId) => {
            setViewedStatusIds((prev) =>
              prev[statusId] ? prev : { ...prev, [statusId]: true }
            );
          }}
          onDeletedStatus={(statusId) => {
            setSocialRows((prev) => prev.filter((r) => r.$id !== statusId));
          }}
          onAddNewStatus={() => setComposingStatus(true)}
          onClose={() => setViewingStatusUserId(null)}
        />
      )}

      {viewingServerForIcon && (
        <ProfileAvatarViewerModal
          imageUrl={viewingServerForIcon.iconUrl || null}
          displayName={viewingServerForIcon.name}
          subtitle="Icono del servidor"
          fallbackInitials={getServerInitials(viewingServerForIcon.name)}
          emptyNotice="Este servidor no tiene un icono personalizado subido."
          onClose={() => setViewingServerForIcon(null)}
        />
      )}

      {viewingFriendNote && (
        <FriendNoteViewerModal
          user={viewingFriendNote.user}
          note={viewingFriendNote.note}
          onOpenDm={(peer) => {
            setViewingFriendNote(null);
            handleSelectDm(peer);
          }}
          onOpenProfile={(peer) => {
            setViewingFriendNote(null);
            handleOpenProfileCard(peer);
          }}
          onClose={() => setViewingFriendNote(null)}
        />
      )}

      {appSettingsOpen && (
        <AppSettingsModal
          settings={appSettings}
          onUpdateSettings={onUpdateAppSettings}
          onClearLocalReadCache={handleClearLocalReadCache}
          onClose={() => setAppSettingsOpen(false)}
        />
      )}

      {previewImageUrl && (
        <ProfileAvatarViewerModal
          imageUrl={previewImageUrl}
          displayName="Imagen del chat"
          subtitle="Adjunto en la conversación"
          onClose={() => setPreviewImageUrl(null)}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
