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
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Hash,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Smile,
  Sun,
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
import {
  acceptFriendRequest,
  buildDmChatId,
  buildLegacyDmChatId,
  buildServerChannelChatId,
  deleteChannel,
  deleteFriendshipRow,
  deleteMessageRow,
  deleteServerChannel,
  findUserByExactUsername,
  getChannelChatId,
  getServerInviteCode,
  isDmMessageBetween,
  leaveServerMembership,
  listChannels,
  listMessagesByChat,
  listServerChannels,
  listUserFriendshipsWithProfiles,
  listUserServers,
  normalizeUsername,
  sendDirectMessage,
  sendFriendRequest,
  sendMessage,
  subscribeToRealtime,
  validateUsernameFormat,
} from '../services/nexoService';
import type {
  ActiveConversation,
  ChannelRow,
  FriendshipEntry,
  MessageRow,
  RealtimeStatus,
  ServerChannelRow,
  ServerMembership,
  ServerRow,
  UserProfileRow,
} from '../types/nexochat';
import { AddContactModal } from './AddContactModal';
import { BrandMark, UserAvatar } from './BrandMark';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateServerChannelModal } from './CreateServerChannelModal';
import { ErrorBanner } from './ErrorBanner';
import { ProfileSettingsView } from './ProfileSettingsView';
import { ServerModal } from './ServerModal';
import { ServerSettingsView } from './ServerSettingsView';

interface ChatWorkspaceProps {
  accountUser: Models.User<Models.Preferences>;
  profile: UserProfileRow;
  onProfileUpdated: (profile: UserProfileRow) => void;
  onSignOut: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

type HomeTab = 'chats' | 'channels';
type FriendsTab = 'all' | 'pending' | 'add';
type WorkspaceScope =
  | { mode: 'home'; tab: HomeTab }
  | { mode: 'server'; serverId: string };

const QUICK_EMOJIS = ['👋', '🔥', '😂', '❤️', '🎉', '👍', '🚀', '☕', '🎮', '🎧', '✨', '🙌'];

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMessageDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const isToday =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();

  if (isToday) return 'Hoy';
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  });
}

function formatChannelDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
  });
}

function getServerInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'SV';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function ServerRailButton({
  server,
  isActive,
  onClick,
}: {
  server: ServerRow;
  isActive: boolean;
  onClick: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const cleanIcon = server.iconUrl?.trim();
  const showImage = Boolean(cleanIcon && !imgFailed);

  return (
    <div className="relative flex w-full items-center justify-center">
      <span
        aria-hidden="true"
        className={`absolute left-0 rounded-r-full bg-white transition-all duration-150 ${
          isActive ? 'h-8 w-1 opacity-100' : 'h-0 w-1 opacity-0'
        }`}
      />
      <button
        type="button"
        onClick={onClick}
        title={server.name}
        aria-label={`Servidor ${server.name}`}
        className={`flex h-11 w-11 items-center justify-center overflow-hidden font-display text-xs font-bold transition-all duration-150 ${
          isActive
            ? 'rounded-xl bg-blue-600 text-white ring-2 ring-blue-400/40'
            : 'rounded-2xl bg-slate-800 text-slate-200 hover:rounded-xl hover:bg-blue-600 hover:text-white'
        }`}
      >
        {showImage ? (
          <img
            src={cleanIcon!}
            alt={server.name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{getServerInitials(server.name)}</span>
        )}
      </button>
    </div>
  );
}

export function ChatWorkspace({
  accountUser,
  profile,
  onProfileUpdated,
  onSignOut,
  isDark,
  onToggleTheme,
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
  const [editingProfile, setEditingProfile] = useState(false);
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

  // Real-time Unread DM tracking (uid -> count)
  const [unreadByUid, setUnreadByUid] = useState<Record<string, number>>({});

  // Public User Channels (Canales table)
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] =
    useState<FormattedAppwriteError | null>(null);
  const [deletingChannelId, setDeletingChannelId] = useState<string | null>(null);

  // Discord-style Servers & Server Channels
  const [servers, setServers] = useState<ServerMembership[]>([]);
  const [serversLoading, setServersLoading] = useState(true);
  const [serversError, setServersError] =
    useState<FormattedAppwriteError | null>(null);
  const [serverChannels, setServerChannels] = useState<ServerChannelRow[]>([]);
  const [serverChannelsLoading, setServerChannelsLoading] = useState(false);
  const [serverChannelsError, setServerChannelsError] =
    useState<FormattedAppwriteError | null>(null);
  const [deletingServerChannelId, setDeletingServerChannelId] = useState<
    string | null
  >(null);
  const [leavingServerId, setLeavingServerId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');

  // Messages (Mensajes)
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] =
    useState<FormattedAppwriteError | null>(null);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<FormattedAppwriteError | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);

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

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const seenRealtimeMsgIdsRef = useRef<Set<string>>(new Set());
  const sessionBootIsoRef = useRef<string>(new Date().toISOString());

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

  const profilesByUid = useMemo(() => {
    const map = new Map<string, UserProfileRow>();
    map.set(profile.uid, profile);
    for (const f of friendships) {
      map.set(f.peer.uid, f.peer);
    }
    return map;
  }, [friendships, profile]);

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
        if (activeServerIdRef.current === server.$id) {
          setServerChannels(list);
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
    []
  );

  const loadMessages = useCallback(
    async (chatId: string, legacyChatId?: string, silent = false) => {
      if (!silent) {
        setMessagesLoading(true);
        setMessagesError(null);
      }
      try {
        const rows = await listMessagesByChat(chatId, legacyChatId);
        if (activeChatIdRef.current === chatId) {
          for (const r of rows) {
            seenRealtimeMsgIdsRef.current.add(r.$id);
          }
          setMessages((prev) => {
            if (
              prev.length === rows.length &&
              prev.every(
                (m, idx) =>
                  m.$id === rows[idx].$id && m.$updatedAt === rows[idx].$updatedAt
              )
            ) {
              return prev;
            }
            return rows;
          });
        }
      } catch (err) {
        if (!silent && activeChatIdRef.current === chatId) {
          setMessagesError(
            formatAppwriteError(err, 'No se pudieron cargar los mensajes')
          );
        }
      } finally {
        if (!silent && activeChatIdRef.current === chatId) {
          setMessagesLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    loadFriendships();
    loadChannels();
    loadServers();
  }, [loadFriendships, loadChannels, loadServers]);

  useEffect(() => {
    setSendError(null);
    setEmojiOpen(false);
    if (activeChatId) {
      loadMessages(activeChatId, activeLegacyDmId);
    } else {
      setMessages([]);
      setMessagesLoading(false);
      setMessagesError(null);
    }
  }, [activeChatId, activeLegacyDmId, loadMessages]);

  // Clear unread counter whenever an accepted DM becomes active
  useEffect(() => {
    if (activeConversation?.type === 'dm') {
      const peerUid = activeConversation.peer.uid;
      setUnreadByUid((prev) => {
        if (!prev[peerUid]) return prev;
        const next = { ...prev };
        delete next[peerUid];
        return next;
      });
    }
  }, [activeConversation]);

  // Subscribe to Appwrite Realtime across Mensajes, Amistades, Canales, Servidores, Canales_Servidor, Miembros
  useEffect(() => {
    const unsubscribe = subscribeToRealtime({
      onMessageEvent: (event) => {
        const row = event.payload;
        if (!row) return;

        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        const isUpdate = event.events.some((ev) => ev.endsWith('.update'));

        // Real-time DM detection for unread badge (strictly for accepted friends)
        const isDmForMe =
          Boolean(row.senderId) &&
          row.senderId !== profile.uid &&
          acceptedFriendUidsRef.current.has(row.senderId) &&
          isDmMessageBetween(row.chatId, profile.uid, row.senderId);

        if (isDmForMe && !isDelete && !isUpdate) {
          const isViewingThisDm =
            activeChatIdRef.current !== null &&
            isDmMessageBetween(
              activeChatIdRef.current,
              profile.uid,
              row.senderId
            );

          if (!isViewingThisDm && !seenRealtimeMsgIdsRef.current.has(row.$id)) {
            seenRealtimeMsgIdsRef.current.add(row.$id);
            setUnreadByUid((prev) => ({
              ...prev,
              [row.senderId]: (prev[row.senderId] || 0) + 1,
            }));
          }
        }

        const matchesActiveChat =
          activeChatIdRef.current !== null &&
          (row.chatId === activeChatIdRef.current ||
            (activeLegacyDmIdRef.current !== undefined &&
              row.chatId === activeLegacyDmIdRef.current));

        if (!matchesActiveChat) return;

        seenRealtimeMsgIdsRef.current.add(row.$id);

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
          if (activeServerIdRef.current === srv.$id) {
            setServerChannels([]);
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
        if (activeServerIdRef.current !== sc.serverId) return;

        const isDelete = event.events.some((ev) => ev.endsWith('.delete'));
        if (isDelete) {
          setServerChannels((prev) => prev.filter((ch) => ch.$id !== sc.$id));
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
          setServerChannels((prev) =>
            prev.map((ch) => (ch.$id === sc.$id ? sc : ch))
          );
          setActiveConversation((prev) =>
            prev?.type === 'server-channel' && prev.channel.$id === sc.$id
              ? { ...prev, channel: sc }
              : prev
          );
          return;
        }

        setServerChannels((prev) => {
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
          setServerChannels([]);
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
      onStatusChange: (status) => setRealtimeStatus(status),
    });

    return unsubscribe;
  }, [profile.uid, loadFriendships, loadServers]);

  // Silent polling fallback when WebSocket Realtime is unavailable
  useEffect(() => {
    if (realtimeStatus !== 'error' && realtimeStatus !== 'disconnected') {
      return;
    }
    let tick = 0;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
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
          .then((list) => setFriendships(list))
          .catch(() => {});
        listChannels()
          .then((list) => setChannels(list))
          .catch(() => {});
        listUserServers(profile.uid)
          .then((list) => setServers(list))
          .catch(() => {});
        if (activeServerIdRef.current) {
          listServerChannels(activeServerIdRef.current)
            .then((list) => setServerChannels(list))
            .catch(() => {});
        }
        // Check recent DM messages for accepted friends to update unread badges even without WS
        acceptedFriendships.slice(0, 6).forEach(({ peer }) => {
          const dmId = buildDmChatId(profile.uid, peer.uid);
          if (activeChatIdRef.current === dmId) return;
          listMessagesByChat(dmId)
            .then((rows) => {
              const newOnes = rows.filter(
                (r) =>
                  r.senderId === peer.uid &&
                  !seenRealtimeMsgIdsRef.current.has(r.$id) &&
                  (r.createdAt || r.$createdAt) > sessionBootIsoRef.current
              );
              if (newOnes.length > 0) {
                newOnes.forEach((r) => seenRealtimeMsgIdsRef.current.add(r.$id));
                setUnreadByUid((prev) => ({
                  ...prev,
                  [peer.uid]: (prev[peer.uid] || 0) + newOnes.length,
                }));
              }
            })
            .catch(() => {});
        });
      }
    }, 4000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [realtimeStatus, loadMessages, profile.uid, acceptedFriendships]);

  useEffect(() => {
    if (!messagesLoading && activeChatId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, messagesLoading, activeChatId]);

  const handleCopyMyUsername = async () => {
    const handle = `@${profile.username}`;
    try {
      await navigator.clipboard.writeText(handle);
      setCopiedUsername(true);
      window.setTimeout(() => setCopiedUsername(false), 2000);
    } catch {
      setCopiedUsername(false);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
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
    setUnreadByUid((prev) => {
      if (!prev[peer.uid]) return prev;
      const next = { ...prev };
      delete next[peer.uid];
      return next;
    });
    setActiveConversation({ type: 'dm', chatId, peer });
    setMobileShowChat(true);
  };

  const handleSelectChannel = (channel: ChannelRow) => {
    setWorkspaceScope({ mode: 'home', tab: 'channels' });
    setActiveConversation({ type: 'channel', channel });
    setMobileShowChat(true);
  };

  const handleSelectServerChannel = (
    server: ServerRow,
    channel: ServerChannelRow
  ) => {
    setActiveConversation({ type: 'server-channel', server, channel });
    setMobileShowChat(true);
  };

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
      setServerChannels((prev) => prev.filter((ch) => ch.$id !== channel.$id));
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

  const submitMessage = async () => {
    const text = composerText.trim();
    if (!text || sending || !activeChatId || !activeConversation) return;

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

    setSending(true);
    setSendError(null);
    setEmojiOpen(false);
    try {
      const created =
        activeConversation.type === 'dm'
          ? await sendDirectMessage({
              chatId: activeChatId,
              senderId: profile.uid,
              senderUsername: profile.username,
              receiverId: activeConversation.peer.uid,
              text,
            })
          : await sendMessage({
              chatId: activeChatId,
              senderId: profile.uid,
              senderUsername: profile.username,
              text,
            });

      seenRealtimeMsgIdsRef.current.add(created.$id);

      setComposerText('');
      setMessages((prev) => {
        if (prev.some((m) => m.$id === created.$id)) return prev;
        return [...prev, created];
      });
      textareaRef.current?.focus();
    } catch (err) {
      setSendError(formatAppwriteError(err, 'No se pudo enviar el mensaje'));
    } finally {
      setSending(false);
    }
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

  const handleDeleteMessage = async (rowId: string) => {
    setDeletingId(rowId);
    setSendError(null);
    try {
      await deleteMessageRow(rowId);
      setMessages((prev) => prev.filter((m) => m.$id !== rowId));
    } catch (err) {
      setSendError(formatAppwriteError(err, 'No se pudo eliminar el mensaje'));
    } finally {
      setDeletingId(null);
    }
  };

  const insertEmoji = (emoji: string) => {
    setComposerText((prev) => `${prev}${emoji}`);
    textareaRef.current?.focus();
  };

  const totalUnreadDms = unreadFriendsList.reduce(
    (sum, item) => sum + item.count,
    0
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 1. Far-left Discord-style vertical icon rail */}
      <nav
        aria-label="Servidores y Mensajes Directos"
        className={`${
          mobileShowChat ? 'hidden md:flex' : 'flex'
        } w-[68px] md:w-[72px] shrink-0 flex-col items-center justify-between border-r border-slate-800 bg-slate-900 py-3 text-slate-300 dark:bg-[#070B13]`}
      >
        <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-2">
          {/* Top: DMs / Inicio button */}
          <div className="relative flex w-full items-center justify-center">
            <span
              aria-hidden="true"
              className={`absolute left-0 rounded-r-full bg-white transition-all duration-150 ${
                workspaceScope.mode === 'home'
                  ? 'h-8 w-1 opacity-100'
                  : 'h-0 w-1 opacity-0'
              }`}
            />
            <button
              type="button"
              onClick={() => handleSelectHome()}
              title="Chats privados (DMs) e Inicio"
              aria-label="Chats privados (DMs) e Inicio"
              className={`relative flex h-11 w-11 items-center justify-center transition-all duration-150 ${
                workspaceScope.mode === 'home'
                  ? 'rounded-xl bg-blue-600 text-white'
                  : 'rounded-2xl bg-slate-800 text-slate-200 hover:rounded-xl hover:bg-blue-600 hover:text-white'
              }`}
            >
              <MessageCircle className="h-5 w-5" />
              {totalUnreadDms > 0 && (
                <span
                  aria-label={`${totalUnreadDms} mensajes sin leer`}
                  className="absolute -bottom-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white ring-2 ring-slate-900 dark:ring-[#070B13]"
                >
                  {totalUnreadDms > 99 ? '99+' : totalUnreadDms}
                </span>
              )}
            </button>
          </div>

          {/* Unread DM friend avatars directly below DMs/Inicio icon */}
          {unreadFriendsList.length > 0 && (
            <div className="flex w-full flex-col items-center gap-2 pt-0.5">
              {unreadFriendsList.map(({ uid, count, peer }) => (
                <div
                  key={uid}
                  className="relative flex w-full items-center justify-center"
                >
                  <span
                    aria-hidden="true"
                    className="absolute left-0 h-2.5 w-1 rounded-r-full bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleSelectDm(peer)}
                    title={`Mensaje nuevo de @${peer.username} (${count})`}
                    aria-label={`Abrir chat con @${peer.username}, ${count} mensajes nuevos`}
                    className="relative rounded-2xl transition-transform hover:scale-105"
                  >
                    <UserAvatar
                      name={peer.displayName || peer.username}
                      avatarUrl={peer.avatarUrl}
                      size="md"
                    />
                    <span className="absolute -bottom-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white ring-2 ring-slate-900 dark:ring-[#070B13]">
                      {count > 99 ? '99+' : count}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Horizontal Divider */}
          <div className="my-1 h-0.5 w-8 shrink-0 rounded-full bg-slate-800" />

          {/* User's Servers list + "+" Create/Join Server button */}
          <div className="nexo-scroll flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto py-0.5">
            {serversLoading && servers.length === 0 ? (
              <div className="flex flex-col items-center gap-2">
                <div className="h-11 w-11 rounded-2xl bg-slate-800 animate-pulse" />
              </div>
            ) : (
              servers.map((membership) => (
                <ServerRailButton
                  key={membership.server.$id}
                  server={membership.server}
                  isActive={
                    workspaceScope.mode === 'server' &&
                    workspaceScope.serverId === membership.server.$id
                  }
                  onClick={() => handleSelectServer(membership)}
                />
              ))
            )}

            <button
              type="button"
              onClick={() => setServerModalOpen(true)}
              title="Crear servidor o unirse con código"
              aria-label="Crear servidor o unirse con código"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-800/50 text-emerald-400 transition-all duration-150 hover:rounded-xl hover:border-emerald-500 hover:bg-emerald-600 hover:text-white"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Bottom rail actions */}
        <div className="mt-2 flex shrink-0 flex-col items-center gap-2 border-t border-slate-800 pt-2.5">
          <button
            type="button"
            onClick={() => setAddingContact(true)}
            title="Agregar amigo por @usuario exacto"
            aria-label="Agregar amigo por @usuario exacto"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <UserPlus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setEditingProfile(true)}
            title={`Editar perfil (@${profile.username})`}
            aria-label="Editar perfil"
            className="rounded-xl p-0.5 ring-2 ring-transparent transition-all hover:ring-blue-500"
          >
            <UserAvatar
              name={profile.displayName || profile.username}
              avatarUrl={profile.avatarUrl}
              size="md"
            />
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-950/60 hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </nav>

      {/* 2. Contextual Secondary Sidebar (Home DMs/Canales OR Selected Server Panel) */}
      <aside
        className={`${
          mobileShowChat ? 'hidden md:flex' : 'flex'
        } min-w-0 flex-1 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:w-[300px] md:flex-none`}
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
                <div className="border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                        {activeServerMembership.server.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {serverRoleLabel}
                      </p>
                    </div>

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

                  {/* Server InviteCode + Copy button */}
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-slate-400" />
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
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      {copiedInvite ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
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
                    <div className="mx-1 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-950">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Este servidor aún no tiene canales.
                      </p>
                      {isServerManager && (
                        <button
                          type="button"
                          onClick={() => setCreatingServerChannel(true)}
                          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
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

                        return (
                          <div
                            key={ch.$id}
                            className={`group flex items-center gap-1 rounded-lg pr-1 transition-colors ${
                              isActive
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectServerChannel(
                                  activeServerMembership.server,
                                  ch
                                )
                              }
                              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-sm font-medium"
                            >
                              {isAnnouncements ? (
                                <Megaphone
                                  className={`h-4 w-4 shrink-0 ${
                                    isActive
                                      ? 'text-blue-100'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                />
                              ) : (
                                <Hash
                                  className={`h-4 w-4 shrink-0 ${
                                    isActive
                                      ? 'text-blue-100'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                />
                              )}
                              <span className="truncate">{ch.name}</span>
                            </button>

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteServerChannel(ch)}
                                disabled={deletingServerChannelId === ch.$id}
                                title={`Borrar #${ch.name}`}
                                aria-label={`Borrar canal ${ch.name}`}
                                className={`shrink-0 rounded-md p-1 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 disabled:opacity-50 ${
                                  isActive
                                    ? 'text-blue-100 hover:bg-blue-500 hover:text-white'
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
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandMark className="h-7 w-7 shrink-0" />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                    {workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'channels'
                      ? 'Canales públicos'
                      : 'Amigos'}
                  </h2>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'channels'
                      ? 'Salas abiertas por usuarios'
                      : 'Solicitudes y DMs privados'}
                  </p>
                </div>
              </div>

              {workspaceScope.mode === 'home' &&
              workspaceScope.tab === 'channels' ? (
                <button
                  type="button"
                  onClick={() => setCreatingChannel(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Canal</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceScope({ mode: 'home', tab: 'chats' });
                    setFriendsTab('add');
                    setFriendsNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Añadir amigo</span>
                </button>
              )}
            </div>

            {/* Shareable @usuario bar */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tu usuario:{' '}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                  @{profile.username}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyMyUsername}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {copiedUsername ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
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
            <div className="space-y-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => handleSelectHome('chats')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'chats'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Amigos</span>
                  {incomingPending.length > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white">
                      {incomingPending.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectHome('channels')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    workspaceScope.mode === 'home' &&
                    workspaceScope.tab === 'channels'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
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
                    className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/60"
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
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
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
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      <span>Pendientes</span>
                      {incomingPending.length > 0 && (
                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white">
                          {incomingPending.length}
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
                          ? 'bg-blue-600 text-white'
                          : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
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
                        className="w-full appearance-none rounded-lg border border-slate-200 bg-slate-100 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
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
                    className="w-full appearance-none rounded-lg border border-slate-200 bg-slate-100 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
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

                  {/* TAB 1: TODOS (accepted friends only) */}
                  {friendsTab === 'all' && (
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
                        <div className="mx-1 mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-950">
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
                              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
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
                            const unreadCount = unreadByUid[peer.uid] || 0;
                            const busy = friendshipBusyId === friendship.$id;

                            return (
                              <div
                                key={friendship.$id}
                                className={`group flex items-center gap-1 rounded-xl pr-1.5 transition-colors ${
                                  isActive
                                    ? 'bg-blue-600 text-white'
                                    : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectDm(peer)}
                                  className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2.5 text-left"
                                >
                                  <UserAvatar
                                    name={peer.displayName || peer.username}
                                    avatarUrl={peer.avatarUrl}
                                    size="md"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <p className="truncate text-sm font-semibold">
                                        {peer.displayName || peer.username}
                                      </p>
                                      {unreadCount > 0 && !isActive ? (
                                        <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-white">
                                          {unreadCount}
                                        </span>
                                      ) : (
                                        <span
                                          className={`shrink-0 font-mono text-[11px] ${
                                            isActive
                                              ? 'text-blue-100'
                                              : 'text-slate-400 dark:text-slate-500'
                                          }`}
                                        >
                                          @{peer.username}
                                        </span>
                                      )}
                                    </div>
                                    <p
                                      className={`truncate text-xs ${
                                        isActive
                                          ? 'text-blue-100'
                                          : unreadCount > 0
                                            ? 'font-medium text-slate-900 dark:text-white'
                                            : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {unreadCount > 0
                                        ? `${unreadCount} ${
                                            unreadCount === 1
                                              ? 'mensaje nuevo'
                                              : 'mensajes nuevos'
                                          }`
                                        : peer.bio?.trim() || 'Chat privado'}
                                    </p>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteFriendship(entry)}
                                  disabled={busy}
                                  title={`Eliminar a @${peer.username} de amigos`}
                                  aria-label={`Eliminar amigo ${peer.username}`}
                                  className={`shrink-0 rounded-lg p-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 disabled:opacity-50 ${
                                    isActive
                                      ? 'text-blue-100 hover:bg-blue-500 hover:text-white'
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
                                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                                >
                                  <div className="flex items-center gap-2.5">
                                    <UserAvatar
                                      name={peer.displayName || peer.username}
                                      avatarUrl={peer.avatarUrl}
                                      size="sm"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                        {peer.displayName || peer.username}
                                      </p>
                                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        @{peer.username} · Solicitud recibida
                                      </p>
                                    </div>
                                  </div>

                                  <div className="mt-2.5 flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleAcceptFriend(entry)}
                                      disabled={busy}
                                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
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
                                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <UserAvatar
                                        name={peer.displayName || peer.username}
                                        avatarUrl={peer.avatarUrl}
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                          {peer.displayName || peer.username}
                                        </p>
                                        <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                          @{peer.username}
                                        </p>
                                      </div>
                                    </div>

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
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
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
                              className="w-full appearance-none rounded-lg border border-slate-300 bg-slate-100 py-2 pl-7 pr-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={
                              addFriendSearching || !addFriendInput.trim()
                            }
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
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
                        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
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
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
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
                                  <p className="truncate font-mono text-xs text-blue-600 dark:text-blue-400">
                                    @{addFriendFound.username}
                                  </p>
                                </div>
                              </div>

                              <div className="mt-3">
                                {existingRel?.friendship.status ===
                                'accepted' ? (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                      <UserCheck className="h-3.5 w-3.5" />
                                      <span>Ya es tu amigo</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSelectDm(addFriendFound)
                                      }
                                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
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
                                      className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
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
                                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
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
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Crear canal</span>
                      </button>
                    </div>

                    {myChannels.length === 0 ? (
                      <div className="mx-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3 text-center dark:border-slate-800 dark:bg-slate-950/50">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Aún no has creado ningún canal propio.
                        </p>
                        <button
                          type="button"
                          onClick={() => setCreatingChannel(true)}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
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
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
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
                                      ? 'bg-blue-500 text-white'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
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
                                            ? 'text-blue-100'
                                            : 'text-slate-400 dark:text-slate-500'
                                        }`}
                                      >
                                        {createdDate}
                                      </span>
                                    )}
                                  </div>
                                  {ch.description && (
                                    <p
                                      className={`truncate text-xs ${
                                        isActive
                                          ? 'text-blue-100'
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
                                    ? 'text-blue-100 hover:bg-blue-500 hover:text-white'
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
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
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
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                              }`}
                            >
                              <div
                                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                  isActive
                                    ? 'bg-blue-500 text-white'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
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
                                        ? 'text-blue-100'
                                        : 'text-slate-400 dark:text-slate-500'
                                    }`}
                                  >
                                    @{ch.ownerUsername}
                                  </span>
                                </div>
                                <div
                                  className={`flex items-center justify-between gap-2 text-xs ${
                                    isActive
                                      ? 'text-blue-100'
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

        {/* Current User Footer Bar in Secondary Sidebar */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-2.5">
            <UserAvatar
              name={profile.displayName || profile.username}
              avatarUrl={profile.avatarUrl}
              size="sm"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {profile.displayName}
              </p>
              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                @{profile.username}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditingProfile(true)}
            aria-label="Editar perfil"
            title="Editar perfil"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* 3. Main Chat Pane */}
      <main
        className={`${
          mobileShowChat ? 'flex' : 'hidden md:flex'
        } min-w-0 flex-1 flex-col bg-slate-50 dark:bg-[#0B101B]`}
      >
        {!activeConversation ? (
          /* Empty Selection State */
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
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
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Agregar amigo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setServerModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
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
            <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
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
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                      {activeConversation.channel.type === 'announcements' ? (
                        <Megaphone className="h-4 w-4" />
                      ) : (
                        <Hash className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {activeConversation.channel.name}
                        </h1>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {activeConversation.server.name} ·{' '}
                          {activeConversation.channel.type === 'announcements'
                            ? 'Anuncios'
                            : 'Canal de servidor'}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : activeConversation.type === 'channel' ? (
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                      <Hash className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {activeConversation.channel.name}
                        </h1>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Canal · por{' '}
                          <span className="font-mono text-slate-700 dark:text-slate-300">
                            @{activeConversation.channel.ownerUsername}
                          </span>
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
                  <div className="flex min-w-0 items-center gap-3">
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
                        <h1 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {activeConversation.peer.displayName}
                        </h1>
                        <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                          @{activeConversation.peer.username}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {activeConversation.peer.bio?.trim() ||
                          'Chat privado 1 a 1'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="hidden items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 sm:flex whitespace-nowrap">
                  {realtimeStatus === 'connected' ? (
                    <>
                      <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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

            {/* Message Feed */}
            <div
              className="nexo-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6"
              style={{
                backgroundImage: isDark
                  ? 'radial-gradient(rgba(148, 163, 184, 0.08) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(15, 23, 42, 0.06) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              <div className="mx-auto max-w-4xl">
                <ErrorBanner
                  error={messagesError}
                  onRetry={() =>
                    activeChatId &&
                    loadMessages(activeChatId, activeLegacyDmId)
                  }
                  onDismiss={() => setMessagesError(null)}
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
                    <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 dark:border-slate-800 dark:bg-slate-900">
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {activeConversation.type === 'dm'
                          ? `Chat privado con @${activeConversation.peer.username}`
                          : activeConversation.type === 'server-channel'
                            ? `Te damos la bienvenida a #${activeConversation.channel.name}`
                            : `Canal #${activeConversation.channel.name}`}
                      </h2>
                      <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                        {activeConversation.type === 'dm'
                          ? 'Envía el primer mensaje para iniciar esta conversación.'
                          : activeConversation.type === 'server-channel'
                            ? `Este es el inicio del canal #${activeConversation.channel.name} en ${activeConversation.server.name}.`
                            : 'Sé la primera persona en escribir en este canal.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {messages.map((msg, index) => {
                      const prev = index > 0 ? messages[index - 1] : null;
                      const msgDate = msg.createdAt || msg.$createdAt;
                      const prevDate = prev
                        ? prev.createdAt || prev.$createdAt
                        : null;

                      const dayLabel = formatMessageDay(msgDate);
                      const prevDayLabel = prevDate
                        ? formatMessageDay(prevDate)
                        : null;
                      const showDayDivider =
                        dayLabel && dayLabel !== prevDayLabel;

                      const isSameSender =
                        prev &&
                        prev.senderId === msg.senderId &&
                        !showDayDivider &&
                        Math.abs(
                          new Date(msgDate).getTime() -
                            new Date(prevDate!).getTime()
                        ) <
                          5 * 60 * 1000;

                      const isOwn = msg.senderId === profile.uid;
                      const senderProfile = profilesByUid.get(msg.senderId);
                      const senderDisplayName =
                        senderProfile?.displayName || `@${msg.senderUsername}`;
                      const isChannelFeed = activeConversation.type !== 'dm';

                      return (
                        <div key={msg.$id}>
                          {showDayDivider && (
                            <div className="my-5 flex justify-center">
                              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-mono text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                                {dayLabel}
                              </span>
                            </div>
                          )}

                          {isOwn ? (
                            <div
                              className={`group flex items-end justify-end gap-2 ${
                                isSameSender ? 'mt-0.5' : 'mt-3'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg.$id)}
                                disabled={deletingId === msg.$id}
                                title="Eliminar mensaje"
                                aria-label="Eliminar mensaje"
                                className="mb-1 rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 focus:opacity-100 group-hover:opacity-100 disabled:opacity-50 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                {deletingId === msg.$id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>

                              <div className="max-w-[78%] rounded-2xl rounded-tr-sm bg-blue-600 px-3.5 py-2 text-white sm:max-w-[65%]">
                                <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                                  {msg.text}
                                </p>
                                <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-blue-100">
                                  <time
                                    dateTime={msgDate}
                                    className="font-mono tabular-nums"
                                  >
                                    {formatMessageTime(msgDate)}
                                  </time>
                                  {activeConversation.type === 'dm' && (
                                    <CheckCheck className="h-3.5 w-3.5" />
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`flex items-start gap-2.5 ${
                                isSameSender ? 'mt-0.5' : 'mt-3'
                              }`}
                            >
                              {isChannelFeed && !isSameSender ? (
                                <div className="mt-0.5 shrink-0">
                                  <UserAvatar
                                    name={senderDisplayName}
                                    avatarUrl={senderProfile?.avatarUrl}
                                    size="sm"
                                  />
                                </div>
                              ) : isChannelFeed ? (
                                <div className="w-8 shrink-0" />
                              ) : null}

                              <div className="max-w-[78%] rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:max-w-[65%]">
                                {isChannelFeed && !isSameSender && (
                                  <div className="mb-0.5 flex flex-wrap items-baseline gap-1.5">
                                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                      {senderDisplayName}
                                    </span>
                                    <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                                      @{msg.senderUsername}
                                    </span>
                                  </div>
                                )}
                                <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
                                  {msg.text}
                                </p>
                                <div className="mt-1 flex justify-end">
                                  <time
                                    dateTime={msgDate}
                                    className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500"
                                  >
                                    {formatMessageTime(msgDate)}
                                  </time>
                                </div>
                              </div>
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

            {/* Bottom Composer */}
            <footer className="relative border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
              <div className="mx-auto max-w-4xl">
                <ErrorBanner
                  error={sendError}
                  onDismiss={() => setSendError(null)}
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
                          : `Solo puedes enviar mensajes privados a usuarios con amistad aceptada.`}
                      </span>
                    </div>
                    {activeDmRelation?.friendship.status === 'pending' &&
                      activeDmRelation.direction === 'incoming' && (
                        <button
                          type="button"
                          onClick={() => handleAcceptFriend(activeDmRelation)}
                          disabled={
                            friendshipBusyId === activeDmRelation.friendship.$id
                          }
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Aceptar solicitud
                        </button>
                      )}
                  </div>
                ) : (
                  <>
                    {emojiOpen && (
                      <div className="mb-2.5 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-950">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => insertEmoji(emoji)}
                            className="rounded-lg px-2 py-1 text-lg transition-colors hover:bg-slate-200 dark:hover:bg-slate-800"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={handleComposerSubmit}
                      className="flex items-end gap-2"
                    >
                      <div className="flex flex-1 items-end gap-2 rounded-2xl border border-slate-300 bg-slate-100 px-3 py-2 outline-none transition-colors focus-within:border-blue-500 focus-within:bg-slate-100 focus-within:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:focus-within:border-blue-500 dark:focus-within:bg-[#0f172a]">
                        <button
                          type="button"
                          onClick={() => setEmojiOpen((prev) => !prev)}
                          aria-label="Insertar emoji"
                          className="mb-0.5 rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Smile className="h-5 w-5" />
                        </button>

                        <textarea
                          ref={textareaRef}
                          rows={1}
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          onKeyDown={handleComposerKeyDown}
                          maxLength={2000}
                          placeholder={
                            activeConversation.type === 'dm'
                              ? `Mensaje para @${activeConversation.peer.username}...`
                              : `Escribe en #${activeConversation.channel.name}...`
                          }
                          aria-label="Escribir mensaje"
                          className="max-h-32 min-h-[24px] flex-1 resize-none appearance-none border-0 bg-transparent py-1 text-sm text-slate-900 caret-blue-600 placeholder:text-slate-400 focus:bg-transparent focus:outline-none focus:ring-0 dark:bg-transparent dark:text-white dark:caret-blue-400 dark:placeholder:text-slate-400 dark:focus:bg-transparent"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={!composerText.trim() || sending}
                        aria-label="Enviar mensaje"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500"
                      >
                        {sending ? (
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
            setServerChannels([defaultChannel]);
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
            setServerChannels((prev) => {
              if (prev.some((ch) => ch.$id === newChannel.$id)) return prev;
              return [...prev, newChannel];
            });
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
          currentUserRole={activeServerMembership.role}
          channels={serverChannels}
          onClose={() => setServerSettingsOpen(false)}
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
            setServerChannels(nextChannels);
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
            setServerChannels([]);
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
          onSignOut={() => {
            setEditingProfile(false);
            onSignOut();
          }}
          onProfileUpdated={(updated) => {
            onProfileUpdated(updated);
          }}
        />
      )}
    </div>
  );
}
