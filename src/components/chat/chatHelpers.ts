import type { MessageRow, SocialRow, UserProfileRow } from '../../types/nexochat';

export type HomeTab = 'chats' | 'channels';
export type FriendsTab = 'all' | 'pending' | 'add';
export type WorkspaceScope =
  | { mode: 'home'; tab: HomeTab }
  | { mode: 'server'; serverId: string };

export type FriendSocialTrayItem =
  | {
      kind: 'status';
      user: UserProfileRow;
      statuses: SocialRow[];
      latestAt: number;
    }
  | {
      kind: 'note';
      user: UserProfileRow;
      note: SocialRow;
      latestAt: number;
    };

export const QUICK_EMOJIS = [
  '👋',
  '🔥',
  '😂',
  '❤️',
  '🎉',
  '👍',
  '🚀',
  '☕',
  '🎮',
  '🎧',
  '✨',
  '🙌',
];

export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMessageDay(iso: string): string {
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

export function formatChannelDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
  });
}

export function cleanNameForCompare(val?: string | null): string {
  if (!val) return '';
  return val.replace(/^@+/, '').trim().toLowerCase();
}

export function resolveSenderNameDisplay(
  senderProfile?: UserProfileRow | null,
  fallbackUsername?: string
): {
  displayName: string;
  username: string;
} {
  const rawUsername = (senderProfile?.username || fallbackUsername || '')
    .replace(/^@+/, '')
    .trim();
  const rawDisplayName = senderProfile?.displayName?.trim() || null;

  return {
    displayName: rawDisplayName || rawUsername || 'Usuario',
    username: rawUsername || 'usuario',
  };
}

export function getServerInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'SV';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export type LastReadMap = Record<string, number>;

const MAX_LAST_READ_JSON_LENGTH = 15000;

export function getLastReadStorageKey(userId: string): string {
  return `nexochat_last_read_${userId}`;
}

function parseLastReadTimestampValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms) && ms >= 0) {
      return ms;
    }
  }
  return null;
}

export function parseLastReadJson(raw?: string | null): LastReadMap {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: LastReadMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      const ts = parseLastReadTimestampValue(v);
      if (k && ts !== null && ts > 0) {
        clean[k] = ts;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function mergeLastReadMaps(a: LastReadMap, b: LastReadMap): LastReadMap {
  const merged: LastReadMap = {};
  for (const [k, v] of Object.entries(a)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      merged[k] = v;
    }
  }
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      const prev = merged[k] ?? 0;
      if (v > prev) {
        merged[k] = v;
      }
    }
  }
  return merged;
}

export function serializeLastReadMapToIsoJson(map: LastReadMap): string {
  const entries = Object.entries(map)
    .filter(([k, v]) => Boolean(k) && typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort(([kA], [kB]) => kA.localeCompare(kB));

  if (entries.length === 0) return '{}';

  const buildJson = (items: Array<[string, number]>): string => {
    const obj: Record<string, string> = {};
    for (const [k, v] of items) {
      obj[k] = new Date(v).toISOString();
    }
    return JSON.stringify(obj);
  };

  let serialized = buildJson(entries);
  if (serialized.length <= MAX_LAST_READ_JSON_LENGTH) {
    return serialized;
  }

  // If map grows very large, keep the most recent timestamps to fit Appwrite Text limits
  const byRecency = [...entries].sort((a, b) => b[1] - a[1]);
  while (byRecency.length > 0) {
    byRecency.pop();
    const sortedKeys = [...byRecency].sort(([kA], [kB]) => kA.localeCompare(kB));
    serialized = buildJson(sortedKeys);
    if (serialized.length <= MAX_LAST_READ_JSON_LENGTH) {
      return serialized;
    }
  }
  return '{}';
}

export function loadLastReadMap(userId: string): LastReadMap {
  if (!userId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getLastReadStorageKey(userId));
    return parseLastReadJson(raw);
  } catch {
    return {};
  }
}

export function saveLastReadMap(userId: string, map: LastReadMap): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getLastReadStorageKey(userId),
      serializeLastReadMapToIsoJson(map)
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function getMessageTimestampMs(
  row: Pick<MessageRow, 'createdAt' | '$createdAt'>
): number {
  const iso = row.createdAt || row.$createdAt;
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function formatUnreadBadge(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export interface ReplyQuote {
  username: string;
  snippet: string;
}

export interface ParsedMessageContent {
  reply: ReplyQuote | null;
  imageUrls: string[];
  body: string;
}

const REPLY_LINE_REGEX = /^>\s*@([a-z0-9._-]+):\s*(.+)$/i;
const IMAGE_URL_REGEX =
  /^https?:\/\/\S+(?:\/storage\/buckets\/[^/\s]+\/files\/[^/\s]+\/(?:view|preview)\?[^\s]+|\.(?:png|jpe?g|webp|gif)(?:\?[^\s]*)?)$/i;

export function parseMessageContent(rawText: string): ParsedMessageContent {
  const lines = (rawText || '').replace(/\r\n/g, '\n').split('\n');
  let reply: ReplyQuote | null = null;
  let startIdx = 0;

  if (lines.length > 0) {
    const match = lines[0].match(REPLY_LINE_REGEX);
    if (match) {
      reply = {
        username: match[1],
        snippet: match[2].trim(),
      };
      startIdx = 1;
      if (lines[startIdx] !== undefined && lines[startIdx].trim() === '') {
        startIdx += 1;
      }
    }
  }

  const imageUrls: string[] = [];
  const bodyLines: string[] = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed && IMAGE_URL_REGEX.test(trimmed)) {
      imageUrls.push(trimmed);
    } else {
      bodyLines.push(line);
    }
  }

  return {
    reply,
    imageUrls,
    body: bodyLines.join('\n').trim(),
  };
}

export function composeMessageWithExtras(input: {
  text: string;
  reply?: ReplyQuote | null;
  imageUrl?: string | null;
}): string {
  const parts: string[] = [];
  if (input.reply) {
    const cleanSnippet = input.reply.snippet
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    parts.push(`> @${input.reply.username}: ${cleanSnippet}`);
  }
  const cleanText = input.text.trim();
  if (cleanText) {
    parts.push(cleanText);
  }
  if (input.imageUrl?.trim()) {
    parts.push(input.imageUrl.trim());
  }
  return parts.join('\n\n').trim();
}

export function getMessagePlainSnippet(rawText: string): string {
  const parsed = parseMessageContent(rawText);
  if (parsed.body) {
    const compact = parsed.body.replace(/\s+/g, ' ').trim();
    return compact.length > 90 ? `${compact.slice(0, 90)}…` : compact;
  }
  if (parsed.imageUrls.length > 0) {
    return '[Imagen adjunta]';
  }
  return 'Mensaje';
}

export function isMessageEdited(
  row: Pick<MessageRow, '$createdAt' | '$updatedAt'>
): boolean {
  if (!row.$createdAt || !row.$updatedAt) return false;
  const created = new Date(row.$createdAt).getTime();
  const updated = new Date(row.$updatedAt).getTime();
  if (!Number.isFinite(created) || !Number.isFinite(updated)) return false;
  return updated - created > 2000;
}

