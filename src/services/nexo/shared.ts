import { AppwriteException } from '../../lib/appwrite';
import type { ServerRow } from '../../types/nexochat';

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsernameFormat(raw: string): {
  valid: boolean;
  clean: string;
  error?: string;
} {
  const clean = normalizeUsername(raw);
  if (!clean) {
    return { valid: false, clean, error: 'Ingresa un @usuario.' };
  }
  if (clean.length < 3) {
    return {
      valid: false,
      clean,
      error: 'El @usuario debe tener al menos 3 caracteres.',
    };
  }
  if (clean.length > 24) {
    return {
      valid: false,
      clean,
      error: 'El @usuario no puede superar los 24 caracteres.',
    };
  }
  if (!/^[a-z0-9._]+$/.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'Usa solo letras minúsculas, números, puntos (.) o guiones bajos (_).',
    };
  }
  if (/^[._]|[._]$/.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'No puede empezar ni terminar con punto o guion bajo.',
    };
  }
  if (/[._]{2,}/.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'No uses puntos o guiones bajos consecutivos.',
    };
  }
  return { valid: true, clean };
}

function hashCompact(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function buildDmChatId(uidA: string, uidB: string): string {
  return `dm:${[uidA, uidB].sort().join('_')}`;
}

export function buildLegacyDmChatId(uidA: string, uidB: string): string {
  return `dm_${hashCompact([uidA, uidB].sort().join(':'))}`;
}

export function isDmMessageBetween(
  chatId: string,
  uidA: string,
  uidB: string
): boolean {
  return (
    chatId === buildDmChatId(uidA, uidB) ||
    chatId === buildLegacyDmChatId(uidA, uidB)
  );
}

export function buildServerChannelChatId(
  serverId: string,
  channelId: string
): string {
  return `srv:${serverId}:${channelId}`;
}

export function getPrivateContactsChatId(uid: string): string {
  return `ct_${hashCompact(`contacts:${uid}`)}`;
}

export function getPrivateInboxChatId(uid: string): string {
  return `ib_${hashCompact(`inbox:${uid}`)}`;
}

export function getChannelChatId(channelId: string): string {
  return `channel:${channelId}`;
}

export function getServerInviteCode(server: ServerRow): string {
  return (server.inviteCode ?? '').trim();
}

export function generateRandomInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return code;
}

export function stripAvatarCacheBust(url: string): string {
  const clean = url.trim();
  if (!clean) return '';
  return clean
    .replace(/([?&])t=\d+(&?)/g, (_, prefix: string, trailing: string) =>
      prefix === '?' && trailing ? '?' : trailing ? prefix : ''
    )
    .replace(/[?&]$/, '');
}

export function withAvatarCacheBust(url: string, stamp = Date.now()): string {
  const clean = stripAvatarCacheBust(url);
  if (!clean) return '';
  const separator = clean.includes('?') ? '&' : '?';
  return `${clean}${separator}t=${stamp}`;
}

export function isUnknownAttributeError(err: unknown, attrName?: string): boolean {
  if (!(err instanceof AppwriteException)) return false;
  if (err.code !== 400) return false;
  const msg = (err.message || '').toLowerCase();
  const isAttrErr =
    msg.includes('unknown attribute') ||
    msg.includes('attribute not found') ||
    err.type === 'document_invalid_structure';
  if (!isAttrErr) return false;
  return attrName ? msg.includes(attrName.toLowerCase()) : true;
}
