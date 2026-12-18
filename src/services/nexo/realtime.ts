import type { RealtimeResponseEvent } from 'appwrite';
import {
  APPWRITE_CONFIG,
  Channel,
  client,
  isChannelsTableConfigured,
} from '../../lib/appwrite';
import type {
  ChannelRow,
  FriendshipRow,
  MemberRow,
  MessageRow,
  RealtimeStatus,
  ServerChannelRow,
  ServerRow,
  SocialRow,
} from '../../types/nexochat';

type AnyRealtimeRow =
  | MessageRow
  | ChannelRow
  | ServerRow
  | ServerChannelRow
  | MemberRow
  | FriendshipRow
  | SocialRow;

export interface RealtimeSubscriber {
  onMessageEvent: (event: RealtimeResponseEvent<MessageRow>) => void;
  onChannelEvent?: (event: RealtimeResponseEvent<ChannelRow>) => void;
  onServerEvent?: (event: RealtimeResponseEvent<ServerRow>) => void;
  onServerChannelEvent?: (event: RealtimeResponseEvent<ServerChannelRow>) => void;
  onMemberEvent?: (event: RealtimeResponseEvent<MemberRow>) => void;
  onFriendshipEvent?: (event: RealtimeResponseEvent<FriendshipRow>) => void;
  onSocialEvent?: (event: RealtimeResponseEvent<SocialRow>) => void;
  onStatusChange?: (status: RealtimeStatus) => void;
}

const realtimeSubscribers = new Set<RealtimeSubscriber>();
let realtimeSocket: WebSocket | null = null;
let realtimeAppConnected = false;
let realtimeHasOpenedOnce = false;
let realtimeReconnectAttempts = 0;
let realtimeHeartbeatTimer: number | null = null;
let realtimeReconnectTimer: number | null = null;
let realtimeCurrentStatus: RealtimeStatus = 'connecting';
const REALTIME_SUBSCRIPTION_ID = 'nexochat_main';
const REALTIME_HEARTBEAT_MS = 20000;

function notifyRealtimeStatus(next: RealtimeStatus): void {
  realtimeCurrentStatus = next;
  realtimeSubscribers.forEach((sub) => {
    try {
      sub.onStatusChange?.(next);
    } catch {
      // Ignore listener errors
    }
  });
}

function stopRealtimeHeartbeat(): void {
  if (realtimeHeartbeatTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(realtimeHeartbeatTimer);
    realtimeHeartbeatTimer = null;
  }
}

function clearRealtimeReconnectTimer(): void {
  if (realtimeReconnectTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(realtimeReconnectTimer);
    realtimeReconnectTimer = null;
  }
}

function startRealtimeHeartbeat(socket: WebSocket): void {
  stopRealtimeHeartbeat();
  if (typeof window === 'undefined') return;
  realtimeHeartbeatTimer = window.setInterval(() => {
    if (realtimeSocket === socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify({ type: 'ping' }));
      } catch {
        // Ignore transient send errors
      }
    }
  }, REALTIME_HEARTBEAT_MS);
}

function buildRealtimeChannels(): string[] {
  const channels = [
    Channel.tablesdb(APPWRITE_CONFIG.databaseId)
      .table(APPWRITE_CONFIG.tables.messages)
      .row()
      .toString(),
    Channel.tablesdb(APPWRITE_CONFIG.databaseId)
      .table(APPWRITE_CONFIG.tables.servers)
      .row()
      .toString(),
    Channel.tablesdb(APPWRITE_CONFIG.databaseId)
      .table(APPWRITE_CONFIG.tables.serverChannels)
      .row()
      .toString(),
    Channel.tablesdb(APPWRITE_CONFIG.databaseId)
      .table(APPWRITE_CONFIG.tables.members)
      .row()
      .toString(),
    Channel.tablesdb(APPWRITE_CONFIG.databaseId)
      .table(APPWRITE_CONFIG.tables.friendships)
      .row()
      .toString(),
    Channel.tablesdb(APPWRITE_CONFIG.databaseId)
      .table(APPWRITE_CONFIG.tables.social)
      .row()
      .toString(),
  ];

  if (isChannelsTableConfigured()) {
    channels.push(
      Channel.tablesdb(APPWRITE_CONFIG.databaseId)
        .table(APPWRITE_CONFIG.tables.channels)
        .row()
        .toString()
    );
  }

  return channels;
}

function readRealtimeSessionToken(): string | undefined {
  const configSession = (client as unknown as { config?: { session?: string } })
    ?.config?.session;
  if (configSession) return configSession;
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem('cookieFallback');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, string> | null;
    if (!parsed) return undefined;
    return parsed[`a_session_${APPWRITE_CONFIG.projectId}`];
  } catch {
    return undefined;
  }
}

function dispatchRealtimeEvent(event: RealtimeResponseEvent<AnyRealtimeRow>): void {
  const payload = event.payload;
  if (!payload) return;

  realtimeSubscribers.forEach((sub) => {
    try {
      switch (payload.$tableId) {
        case APPWRITE_CONFIG.tables.channels:
          sub.onChannelEvent?.(event as RealtimeResponseEvent<ChannelRow>);
          break;
        case APPWRITE_CONFIG.tables.servers:
          sub.onServerEvent?.(event as RealtimeResponseEvent<ServerRow>);
          break;
        case APPWRITE_CONFIG.tables.serverChannels:
          sub.onServerChannelEvent?.(
            event as RealtimeResponseEvent<ServerChannelRow>
          );
          break;
        case APPWRITE_CONFIG.tables.members:
          sub.onMemberEvent?.(event as RealtimeResponseEvent<MemberRow>);
          break;
        case APPWRITE_CONFIG.tables.friendships:
          sub.onFriendshipEvent?.(
            event as RealtimeResponseEvent<FriendshipRow>
          );
          break;
        case APPWRITE_CONFIG.tables.social:
          sub.onSocialEvent?.(event as RealtimeResponseEvent<SocialRow>);
          break;
        default:
          sub.onMessageEvent(event as RealtimeResponseEvent<MessageRow>);
          break;
      }
    } catch {
      // Keep other subscribers unaffected
    }
  });
}

function closeRealtimeSocketSafely(): void {
  stopRealtimeHeartbeat();
  clearRealtimeReconnectTimer();
  const socket = realtimeSocket;
  realtimeAppConnected = false;
  if (!socket) return;

  if (socket.readyState === WebSocket.OPEN) {
    realtimeSocket = null;
    try {
      socket.send(
        JSON.stringify({
          type: 'unsubscribe',
          data: [{ subscriptionId: REALTIME_SUBSCRIPTION_ID }],
        })
      );
    } catch {
      // Ignore send errors during teardown
    }
    try {
      socket.close(1000);
    } catch {
      // Ignore close errors
    }
  } else if (socket.readyState === WebSocket.CONNECTING) {
    socket.addEventListener(
      'open',
      () => {
        if (realtimeSubscribers.size === 0) {
          if (realtimeSocket === socket) {
            realtimeSocket = null;
          }
          try {
            socket.close(1000);
          } catch {
            // Ignore close errors
          }
        }
      },
      { once: true }
    );
  } else {
    realtimeSocket = null;
  }
}

function scheduleRealtimeReconnect(): void {
  if (typeof window === 'undefined') return;
  if (realtimeSubscribers.size === 0 || realtimeReconnectTimer !== null) return;
  if (!realtimeHasOpenedOnce) return;

  const delayMs =
    realtimeReconnectAttempts < 3
      ? 2000
      : realtimeReconnectAttempts < 8
        ? 5000
        : 15000;
  realtimeReconnectAttempts += 1;

  realtimeReconnectTimer = window.setTimeout(() => {
    realtimeReconnectTimer = null;
    if (realtimeSubscribers.size > 0) {
      openRealtimeSocket();
    }
  }, delayMs);
}

function openRealtimeSocket(): void {
  if (typeof WebSocket === 'undefined') {
    notifyRealtimeStatus('error');
    return;
  }
  if (realtimeSubscribers.size === 0) return;

  if (
    realtimeSocket &&
    (realtimeSocket.readyState === WebSocket.OPEN ||
      realtimeSocket.readyState === WebSocket.CONNECTING)
  ) {
    if (realtimeAppConnected) {
      notifyRealtimeStatus('connected');
    }
    return;
  }

  clearRealtimeReconnectTimer();
  notifyRealtimeStatus('connecting');

  const endpoint = (APPWRITE_CONFIG.endpointRealtime || APPWRITE_CONFIG.endpoint)
    .replace('https://', 'wss://')
    .replace('http://', 'ws://');
  const url = `${endpoint}/realtime?project=${encodeURIComponent(APPWRITE_CONFIG.projectId)}`;

  let socket: WebSocket;
  try {
    socket = new WebSocket(url);
  } catch {
    notifyRealtimeStatus('error');
    return;
  }

  realtimeSocket = socket;
  let socketFailed = false;

  socket.addEventListener('open', () => {
    if (realtimeSocket !== socket) return;
    if (realtimeSubscribers.size === 0) {
      closeRealtimeSocketSafely();
      return;
    }
    realtimeHasOpenedOnce = true;
    realtimeReconnectAttempts = 0;
    startRealtimeHeartbeat(socket);
  });

  socket.addEventListener('message', (rawEvent) => {
    if (realtimeSocket !== socket) return;
    try {
      const msg = JSON.parse(String(rawEvent.data)) as {
        type?: string;
        data?: {
          user?: unknown;
          events?: string[];
          channels?: string[];
          timestamp?: string;
          payload?: AnyRealtimeRow;
          subscriptions?: string[];
        };
      };

      if (!msg?.type) return;

      if (msg.type === 'connected') {
        const session = readRealtimeSessionToken();
        if (session && !msg.data?.user && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: 'authentication',
              data: { session },
            })
          );
        }
        realtimeAppConnected = true;
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: 'subscribe',
              data: [
                {
                  subscriptionId: REALTIME_SUBSCRIPTION_ID,
                  channels: buildRealtimeChannels(),
                  queries: [],
                },
              ],
            })
          );
        }
        notifyRealtimeStatus('connected');
      } else if (msg.type === 'event' && msg.data?.payload) {
        notifyRealtimeStatus('connected');
        dispatchRealtimeEvent({
          events: msg.data.events ?? [],
          channels: msg.data.channels ?? [],
          timestamp: msg.data.timestamp ?? new Date().toISOString(),
          payload: msg.data.payload,
          subscriptions: msg.data.subscriptions ?? [REALTIME_SUBSCRIPTION_ID],
        });
      }
    } catch {
      // Ignore malformed frames
    }
  });

  socket.addEventListener('error', () => {
    if (realtimeSocket !== socket) return;
    socketFailed = true;
    realtimeAppConnected = false;
    stopRealtimeHeartbeat();
    notifyRealtimeStatus('error');
  });

  socket.addEventListener('close', (closeEvent) => {
    if (realtimeSocket !== socket) return;
    realtimeSocket = null;
    realtimeAppConnected = false;
    stopRealtimeHeartbeat();

    if (realtimeSubscribers.size === 0) return;

    notifyRealtimeStatus(
      socketFailed || !realtimeHasOpenedOnce ? 'error' : 'disconnected'
    );

    if (closeEvent.code !== 1000 && closeEvent.code !== 1008) {
      scheduleRealtimeReconnect();
    }
  });
}

export function subscribeToRealtime(params: RealtimeSubscriber): () => void {
  realtimeSubscribers.add(params);

  if (
    realtimeSocket &&
    realtimeSocket.readyState === WebSocket.OPEN &&
    realtimeAppConnected
  ) {
    params.onStatusChange?.('connected');
  } else {
    params.onStatusChange?.(realtimeCurrentStatus);
    openRealtimeSocket();
  }

  return () => {
    realtimeSubscribers.delete(params);
    if (realtimeSubscribers.size === 0) {
      closeRealtimeSocketSafely();
    }
  };
}
