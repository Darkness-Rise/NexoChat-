import type { Models, RealtimeResponseEvent } from 'appwrite';
import {
  account,
  APPWRITE_CONFIG,
  AppwriteException,
  Channel,
  client,
  ID,
  isChannelsTableConfigured,
  Query,
  storage,
  tablesDB,
} from '../lib/appwrite';
import type {
  ChannelRow,
  FriendshipEntry,
  FriendshipRow,
  MemberRow,
  MessageRow,
  RealtimeStatus,
  ServerChannelRow,
  ServerMembership,
  ServerMemberWithProfile,
  ServerRole,
  ServerRow,
  SocialRow,
  UserProfileRow,
} from '../types/nexochat';

// --- Username & Chat ID helpers ---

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
    return { valid: false, clean, error: 'El @usuario debe tener al menos 3 caracteres.' };
  }
  if (clean.length > 24) {
    return { valid: false, clean, error: 'El @usuario no puede superar los 24 caracteres.' };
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
  return (server.InviteCode ?? server.inviteCode ?? '').trim();
}

export function generateRandomInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return code;
}

function isUnknownAttributeError(err: unknown, attrName?: string): boolean {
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

function isQueryIndexError(err: unknown): boolean {
  if (!(err instanceof AppwriteException)) return false;
  if (err.code !== 400) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    msg.includes('index') ||
    msg.includes('query') ||
    err.type === 'general_query_invalid'
  );
}

// --- Appwrite Account Authentication ---

export async function getCurrentAccount(): Promise<Models.User<Models.Preferences> | null> {
  try {
    return await account.get();
  } catch (err) {
    if (err instanceof AppwriteException && err.code === 401) {
      return null;
    }
    throw err;
  }
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<Models.User<Models.Preferences>> {
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  return await account.get();
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<Models.User<Models.Preferences>> {
  await account.create({
    userId: ID.unique(),
    email: email.trim(),
    password,
    name: name.trim(),
  });
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  return await account.get();
}

export async function signOutCurrent(): Promise<void> {
  await account.deleteSession({ sessionId: 'current' });
}

// --- Appwrite TablesDB: @Usuarios (6b2339e0003e3025c806) ---

export async function getProfileByUid(uid: string): Promise<UserProfileRow | null> {
  try {
    const res = await tablesDB.listRows<UserProfileRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.users,
      queries: [Query.equal('uid', uid), Query.limit(1)],
    });
    return res.rows[0] ?? null;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<UserProfileRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.users,
        queries: [Query.limit(100)],
      });
      return res.rows.find((row) => row.uid === uid) ?? null;
    }
    throw err;
  }
}

export async function checkUsernameAvailability(
  rawUsername: string,
  currentUid?: string
): Promise<{ available: boolean; clean: string; conflictUid?: string }> {
  const { valid, clean } = validateUsernameFormat(rawUsername);
  if (!valid) {
    return { available: false, clean };
  }

  let rows: UserProfileRow[] = [];
  try {
    const res = await tablesDB.listRows<UserProfileRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.users,
      queries: [Query.equal('username', clean), Query.limit(5)],
    });
    rows = res.rows;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<UserProfileRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.users,
        queries: [Query.limit(100)],
      });
      rows = res.rows.filter(
        (row) => normalizeUsername(row.username || '') === clean
      );
    } else {
      throw err;
    }
  }

  const conflict = rows.find((row) => row.uid !== currentUid);
  return {
    available: !conflict,
    clean,
    conflictUid: conflict?.uid,
  };
}

export interface SaveProfileInput {
  uid: string;
  existingRowId?: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  bannerUrl?: string;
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

export async function saveUserProfile(input: SaveProfileInput): Promise<UserProfileRow> {
  const validation = validateUsernameFormat(input.username);
  if (!validation.valid) {
    throw new Error(validation.error || 'El @usuario no es válido.');
  }

  const displayName = input.displayName.trim();
  if (displayName.length < 2) {
    throw new Error('El nombre visible debe tener al menos 2 caracteres.');
  }

  const availability = await checkUsernameAvailability(validation.clean, input.uid);
  if (!availability.available) {
    throw new Error(`El usuario @${validation.clean} ya está ocupado por otra cuenta.`);
  }

  const cleanAvatar = stripAvatarCacheBust(input.avatarUrl);
  if (cleanAvatar && !/^https?:\/\/.+/i.test(cleanAvatar)) {
    throw new Error('La URL del avatar debe empezar por http:// o https://.');
  }

  const cleanBanner = stripAvatarCacheBust(input.bannerUrl || '');
  if (cleanBanner && !/^https?:\/\/.+/i.test(cleanBanner)) {
    throw new Error('La URL del banner debe empezar por http:// o https://.');
  }

  const baseData = {
    username: validation.clean,
    displayName,
    bio: input.bio.trim(),
    profileCompleted: true,
    ...(cleanAvatar
      ? { avatarUrl: cleanAvatar }
      : input.existingRowId
        ? { avatarUrl: null }
        : {}),
    ...(cleanBanner
      ? { bannerUrl: cleanBanner }
      : input.existingRowId
        ? { bannerUrl: null }
        : {}),
  };

  if (input.existingRowId) {
    return await tablesDB.updateRow<UserProfileRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.users,
      rowId: input.existingRowId,
      data: baseData,
    });
  }

  return await tablesDB.createRow<UserProfileRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.users,
    rowId: ID.unique(),
    data: {
      uid: input.uid,
      ...baseData,
    },
  });
}

// Privacy-safe exact @usuario lookup (never exposes a public list of all users)
export async function findUserByExactUsername(
  rawUsername: string
): Promise<UserProfileRow | null> {
  const clean = normalizeUsername(rawUsername);
  if (!clean) return null;

  try {
    const res = await tablesDB.listRows<UserProfileRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.users,
      queries: [Query.equal('username', clean), Query.limit(1)],
    });
    return res.rows[0] ?? null;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<UserProfileRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.users,
        queries: [Query.limit(100)],
      });
      return (
        res.rows.find((row) => normalizeUsername(row.username || '') === clean) ??
        null
      );
    }
    throw err;
  }
}

// --- Appwrite TablesDB: Amistades (6b2438ab00259208e396) ---

async function listUserFriendshipRows(myUid: string): Promise<FriendshipRow[]> {
  try {
    const [sentRes, receivedRes] = await Promise.all([
      tablesDB.listRows<FriendshipRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.friendships,
        queries: [Query.equal('senderId', myUid), Query.limit(100)],
      }),
      tablesDB.listRows<FriendshipRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.friendships,
        queries: [Query.equal('receiverId', myUid), Query.limit(100)],
      }),
    ]);

    const byId = new Map<string, FriendshipRow>();
    for (const row of [...sentRes.rows, ...receivedRes.rows]) {
      byId.set(row.$id, row);
    }
    return Array.from(byId.values());
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<FriendshipRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.friendships,
        queries: [Query.limit(100)],
      });
      return res.rows.filter(
        (row) => row.senderId === myUid || row.receiverId === myUid
      );
    }
    throw err;
  }
}

async function fetchProfilesMapByUids(
  uids: string[]
): Promise<Map<string, UserProfileRow>> {
  const map = new Map<string, UserProfileRow>();
  const uniqueUids = Array.from(new Set(uids.filter(Boolean)));
  if (uniqueUids.length === 0) return map;

  try {
    const res = await tablesDB.listRows<UserProfileRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.users,
      queries: [Query.equal('uid', uniqueUids), Query.limit(100)],
    });
    for (const p of res.rows) {
      map.set(p.uid, p);
    }
  } catch {
    const fetched = await Promise.all(
      uniqueUids.map((uid) => getProfileByUid(uid).catch(() => null))
    );
    for (const p of fetched) {
      if (p) map.set(p.uid, p);
    }
  }

  return map;
}

function buildFallbackPeerProfile(peerUid: string): UserProfileRow {
  return {
    $id: peerUid,
    $sequence: '0',
    $tableId: APPWRITE_CONFIG.tables.users,
    $databaseId: APPWRITE_CONFIG.databaseId,
    $createdAt: '',
    $updatedAt: '',
    $permissions: [],
    uid: peerUid,
    username: 'usuario',
    displayName: 'Usuario de NexoChat',
    profileCompleted: true,
  };
}

export async function listUserFriendshipsWithProfiles(
  myUid: string
): Promise<FriendshipEntry[]> {
  const rows = await listUserFriendshipRows(myUid);
  if (rows.length === 0) return [];

  const peerUids = rows
    .map((r) => (r.senderId === myUid ? r.receiverId : r.senderId))
    .filter((uid) => Boolean(uid) && uid !== myUid);

  const profileMap = await fetchProfilesMapByUids(peerUids);

  const entries: FriendshipEntry[] = [];
  for (const row of rows) {
    const isOutgoing = row.senderId === myUid;
    const peerUid = isOutgoing ? row.receiverId : row.senderId;
    if (!peerUid || peerUid === myUid) continue;

    entries.push({
      friendship: row,
      peer: profileMap.get(peerUid) ?? buildFallbackPeerProfile(peerUid),
      direction: isOutgoing ? 'outgoing' : 'incoming',
    });
  }

  return entries.sort((a, b) =>
    (a.peer.displayName || a.peer.username).localeCompare(
      b.peer.displayName || b.peer.username,
      'es'
    )
  );
}

export async function findExistingFriendshipBetween(
  uidA: string,
  uidB: string
): Promise<FriendshipRow | null> {
  const rows = await listUserFriendshipRows(uidA);
  const matches = rows.filter(
    (r) =>
      (r.senderId === uidA && r.receiverId === uidB) ||
      (r.senderId === uidB && r.receiverId === uidA)
  );
  if (matches.length === 0) return null;

  return (
    matches.find((r) => r.status === 'accepted') ??
    matches.find((r) => r.status === 'pending') ??
    matches[0]
  );
}

export async function sendFriendRequest(
  senderUid: string,
  receiverProfile: UserProfileRow
): Promise<FriendshipEntry> {
  if (!receiverProfile.uid || receiverProfile.uid === senderUid) {
    throw new Error('No puedes enviarte una solicitud de amistad a ti mismo.');
  }

  const existing = await findExistingFriendshipBetween(
    senderUid,
    receiverProfile.uid
  );

  if (existing) {
    if (existing.status === 'accepted') {
      throw new Error(
        `@${receiverProfile.username} ya está en tu lista de amigos.`
      );
    }
    if (existing.status === 'pending') {
      if (existing.senderId === senderUid) {
        throw new Error(
          `Ya enviaste una solicitud de amistad a @${receiverProfile.username}. Espera a que la acepte.`
        );
      }
      throw new Error(
        `@${receiverProfile.username} ya te envió una solicitud. Acéptala en la pestaña Pendientes.`
      );
    }
    if (existing.status === 'blocked') {
      throw new Error(
        `No es posible enviar una solicitud de amistad a @${receiverProfile.username}.`
      );
    }
  }

  const created = await tablesDB.createRow<FriendshipRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.friendships,
    rowId: ID.unique(),
    data: {
      senderId: senderUid,
      receiverId: receiverProfile.uid,
      status: 'pending',
    },
  });

  return {
    friendship: created,
    peer: receiverProfile,
    direction: 'outgoing',
  };
}

export async function acceptFriendRequest(
  friendshipRowId: string
): Promise<FriendshipRow> {
  return await tablesDB.updateRow<FriendshipRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.friendships,
    rowId: friendshipRowId,
    data: {
      status: 'accepted',
    },
  });
}

export async function deleteFriendshipRow(
  friendshipRowId: string
): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.friendships,
    rowId: friendshipRowId,
  });
}

// --- Appwrite TablesDB: Servidores, Canales_Servidor & Miembros ---

async function listMemberRowsForUser(userId: string): Promise<MemberRow[]> {
  try {
    const res = await tablesDB.listRows<MemberRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.members,
      queries: [Query.equal('userId', userId), Query.limit(100)],
    });
    return res.rows;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<MemberRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.members,
        queries: [Query.limit(100)],
      });
      return res.rows.filter((row) => row.userId === userId);
    }
    throw err;
  }
}

async function fetchServersByIds(serverIds: string[]): Promise<Map<string, ServerRow>> {
  const map = new Map<string, ServerRow>();
  if (serverIds.length === 0) return map;

  try {
    const res = await tablesDB.listRows<ServerRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.servers,
      queries: [Query.equal('$id', serverIds), Query.limit(100)],
    });
    for (const s of res.rows) {
      map.set(s.$id, s);
    }
    return map;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const fetched = await Promise.all(
        serverIds.map((id) =>
          tablesDB
            .getRow<ServerRow>({
              databaseId: APPWRITE_CONFIG.databaseId,
              tableId: APPWRITE_CONFIG.tables.servers,
              rowId: id,
            })
            .catch(() => null)
        )
      );
      for (const s of fetched) {
        if (s) map.set(s.$id, s);
      }
      return map;
    }
    throw err;
  }
}

export async function listUserServers(userId: string): Promise<ServerMembership[]> {
  const memberRows = await listMemberRowsForUser(userId);
  if (memberRows.length === 0) return [];

  const uniqueByServer = new Map<string, MemberRow>();
  for (const m of memberRows) {
    if (m.serverId && !uniqueByServer.has(m.serverId)) {
      uniqueByServer.set(m.serverId, m);
    }
  }

  const serverIds = Array.from(uniqueByServer.keys());
  const serversById = await fetchServersByIds(serverIds);

  const memberships: ServerMembership[] = [];
  for (const [serverId, member] of uniqueByServer.entries()) {
    const server = serversById.get(serverId);
    if (server) {
      memberships.push({
        server,
        role: member.role || 'member',
        memberRowId: member.$id,
      });
    }
  }

  return memberships.sort((a, b) =>
    new Date(a.server.$createdAt || 0).getTime() -
    new Date(b.server.$createdAt || 0).getTime()
  );
}

export interface CreateServerInput {
  name: string;
  iconUrl?: string;
  ownerId: string;
}

export async function createServer(input: CreateServerInput): Promise<{
  membership: ServerMembership;
  defaultChannel: ServerChannelRow;
}> {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    throw new Error('El nombre del servidor debe tener al menos 2 caracteres.');
  }
  if (cleanName.length > 64) {
    throw new Error('El nombre del servidor no puede superar los 64 caracteres.');
  }

  const cleanIconUrl = (input.iconUrl || '').trim();
  if (cleanIconUrl && !/^https?:\/\/.+/i.test(cleanIconUrl)) {
    throw new Error('La URL del icono debe empezar por http:// o https://.');
  }

  const inviteCode = generateRandomInviteCode();
  const basePayload = {
    name: cleanName,
    ownerId: input.ownerId,
    ...(cleanIconUrl ? { iconUrl: cleanIconUrl } : {}),
  };

  // 1. Create row in Servidores (primary field InviteCode, fallback inviteCode)
  let server: ServerRow;
  try {
    server = await tablesDB.createRow<ServerRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.servers,
      rowId: ID.unique(),
      data: { ...basePayload, InviteCode: inviteCode },
    });
  } catch (err) {
    if (isUnknownAttributeError(err, 'InviteCode')) {
      server = await tablesDB.createRow<ServerRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.servers,
        rowId: ID.unique(),
        data: { ...basePayload, inviteCode },
      });
    } else {
      throw err;
    }
  }

  // 2. Create row in Miembros with role = "owner"
  const member = await tablesDB.createRow<MemberRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.members,
    rowId: ID.unique(),
    data: {
      serverId: server.$id,
      userId: input.ownerId,
      role: 'owner',
    },
  });

  // 3. Auto-create "general" channel of type "text" in Canales_Servidor
  const defaultChannel = await tablesDB.createRow<ServerChannelRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.serverChannels,
    rowId: ID.unique(),
    data: {
      serverId: server.$id,
      name: 'general',
      type: 'text',
    },
  });

  return {
    membership: {
      server,
      role: 'owner',
      memberRowId: member.$id,
    },
    defaultChannel,
  };
}

async function findServersByInviteCode(cleanCode: string): Promise<ServerRow[]> {
  try {
    const res = await tablesDB.listRows<ServerRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.servers,
      queries: [Query.equal('InviteCode', cleanCode), Query.limit(5)],
    });
    return res.rows;
  } catch (err) {
    if (isQueryIndexError(err) || isUnknownAttributeError(err)) {
      try {
        const res = await tablesDB.listRows<ServerRow>({
          databaseId: APPWRITE_CONFIG.databaseId,
          tableId: APPWRITE_CONFIG.tables.servers,
          queries: [Query.equal('inviteCode', cleanCode), Query.limit(5)],
        });
        return res.rows;
      } catch (innerErr) {
        if (isQueryIndexError(innerErr) || isUnknownAttributeError(innerErr)) {
          const res = await tablesDB.listRows<ServerRow>({
            databaseId: APPWRITE_CONFIG.databaseId,
            tableId: APPWRITE_CONFIG.tables.servers,
            queries: [Query.limit(100)],
          });
          return res.rows.filter(
            (s) => normalizeInviteCode(getServerInviteCode(s)) === cleanCode
          );
        }
        throw innerErr;
      }
    }
    throw err;
  }
}

export async function joinServerByInviteCode(input: {
  inviteCode: string;
  userId: string;
}): Promise<ServerMembership> {
  const cleanCode = input.inviteCode.trim().toUpperCase();
  if (!cleanCode) {
    throw new Error('Ingresa un código de invitación válido.');
  }

  const matched = await findServersByInviteCode(cleanCode);
  const matchedServer = matched[0] ?? null;

  if (!matchedServer) {
    throw new Error(`No existe ningún servidor con el código "${cleanCode}".`);
  }

  // Check existing membership
  const myMemberships = await listMemberRowsForUser(input.userId);
  const existing = myMemberships.find((m) => m.serverId === matchedServer!.$id);
  if (existing) {
    return {
      server: matchedServer,
      role: existing.role || 'member',
      memberRowId: existing.$id,
    };
  }

  const createdMember = await tablesDB.createRow<MemberRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.members,
    rowId: ID.unique(),
    data: {
      serverId: matchedServer.$id,
      userId: input.userId,
      role: 'member',
    },
  });

  return {
    server: matchedServer,
    role: createdMember.role || 'member',
    memberRowId: createdMember.$id,
  };
}

export async function leaveServerMembership(memberRowId: string): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.members,
    rowId: memberRowId,
  });
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function validateInviteCodeFormat(raw: string): {
  valid: boolean;
  clean: string;
  error?: string;
} {
  const clean = normalizeInviteCode(raw);
  if (!clean) {
    return { valid: false, clean, error: 'Ingresa un código de invitación.' };
  }
  if (clean.length < 4) {
    return {
      valid: false,
      clean,
      error: 'El código debe tener al menos 4 caracteres.',
    };
  }
  if (clean.length > 24) {
    return {
      valid: false,
      clean,
      error: 'El código no puede superar los 24 caracteres.',
    };
  }
  if (!/^[A-Z0-9-]+$/.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'Usa solo letras, números o guiones (-), sin espacios.',
    };
  }
  return { valid: true, clean };
}

export async function checkInviteCodeAvailability(
  rawCode: string,
  currentServerId?: string
): Promise<{ available: boolean; clean: string }> {
  const validation = validateInviteCodeFormat(rawCode);
  if (!validation.valid) {
    return { available: false, clean: validation.clean };
  }

  const rows = await findServersByInviteCode(validation.clean);
  const conflict = rows.find((s) => s.$id !== currentServerId);
  return {
    available: !conflict,
    clean: validation.clean,
  };
}

export async function updateServerOverview(input: {
  serverId: string;
  name: string;
  iconUrl: string;
}): Promise<ServerRow> {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    throw new Error('El nombre del servidor debe tener al menos 2 caracteres.');
  }
  if (cleanName.length > 64) {
    throw new Error('El nombre del servidor no puede superar los 64 caracteres.');
  }

  const cleanIcon = input.iconUrl.trim();
  if (cleanIcon && !/^https?:\/\/.+/i.test(cleanIcon)) {
    throw new Error('La URL del icono debe empezar por http:// o https://.');
  }

  return await tablesDB.updateRow<ServerRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    rowId: input.serverId,
    data: {
      name: cleanName,
      iconUrl: cleanIcon ? cleanIcon : null,
    },
  });
}

export async function updateServerInviteCode(input: {
  serverId: string;
  inviteCode: string;
}): Promise<ServerRow> {
  const codeValidation = validateInviteCodeFormat(input.inviteCode);
  if (!codeValidation.valid) {
    throw new Error(codeValidation.error || 'El código de invitación no es válido.');
  }

  const availability = await checkInviteCodeAvailability(
    codeValidation.clean,
    input.serverId
  );
  if (!availability.available) {
    throw new Error(
      `El código de invitación "${codeValidation.clean}" ya está ocupado por otro servidor.`
    );
  }

  try {
    return await tablesDB.updateRow<ServerRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.servers,
      rowId: input.serverId,
      data: {
        InviteCode: codeValidation.clean,
      },
    });
  } catch (err) {
    if (isUnknownAttributeError(err, 'InviteCode')) {
      return await tablesDB.updateRow<ServerRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.servers,
        rowId: input.serverId,
        data: {
          inviteCode: codeValidation.clean,
        },
      });
    }
    throw err;
  }
}

export async function updateServerSettings(input: {
  serverId: string;
  name: string;
  inviteCode: string;
}): Promise<ServerRow> {
  await updateServerOverview({
    serverId: input.serverId,
    name: input.name,
    iconUrl: '',
  });
  return await updateServerInviteCode({
    serverId: input.serverId,
    inviteCode: input.inviteCode,
  });
}

async function listMembersByServer(serverId: string): Promise<MemberRow[]> {
  try {
    const res = await tablesDB.listRows<MemberRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.members,
      queries: [Query.equal('serverId', serverId), Query.limit(100)],
    });
    return res.rows;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<MemberRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.members,
        queries: [Query.limit(100)],
      });
      return res.rows.filter((m) => m.serverId === serverId);
    }
    throw err;
  }
}

export async function getServerMemberRole(
  serverId: string,
  userId: string
): Promise<ServerRole | string | null> {
  try {
    const res = await tablesDB.listRows<MemberRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.members,
      queries: [
        Query.equal('serverId', serverId),
        Query.equal('userId', userId),
        Query.limit(1),
      ],
    });
    return res.rows[0]?.role ?? null;
  } catch (err) {
    if (isQueryIndexError(err)) {
      const all = await listMembersByServer(serverId);
      const m = all.find((row) => row.userId === userId);
      return m?.role ?? null;
    }
    return null;
  }
}

const ROLE_PRIORITY: Record<string, number> = {
  owner: 0,
  admin: 1,
  moderator: 2,
  member: 3,
};

export async function listServerMembersWithProfiles(
  serverId: string
): Promise<ServerMemberWithProfile[]> {
  const members = await listMembersByServer(serverId);
  if (members.length === 0) return [];

  const uniqueUserIds = Array.from(
    new Set(members.map((m) => m.userId).filter(Boolean))
  );

  const profileMap = new Map<string, UserProfileRow>();
  if (uniqueUserIds.length > 0) {
    try {
      const res = await tablesDB.listRows<UserProfileRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.users,
        queries: [Query.equal('uid', uniqueUserIds), Query.limit(100)],
      });
      for (const p of res.rows) {
        profileMap.set(p.uid, p);
      }
    } catch {
      const fetched = await Promise.all(
        uniqueUserIds.map((uid) => getProfileByUid(uid).catch(() => null))
      );
      for (const p of fetched) {
        if (p) profileMap.set(p.uid, p);
      }
    }
  }

  return members
    .map((member) => ({
      member,
      profile: profileMap.get(member.userId) ?? null,
    }))
    .sort((a, b) => {
      const rankA = ROLE_PRIORITY[a.member.role] ?? 99;
      const rankB = ROLE_PRIORITY[b.member.role] ?? 99;
      if (rankA !== rankB) return rankA - rankB;
      const nameA = a.profile?.username || a.member.userId;
      const nameB = b.profile?.username || b.member.userId;
      return nameA.localeCompare(nameB, 'es');
    });
}

export async function updateMemberRole(
  memberRowId: string,
  role: ServerRole
): Promise<MemberRow> {
  return await tablesDB.updateRow<MemberRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.members,
    rowId: memberRowId,
    data: { role },
  });
}

export async function kickServerMember(memberRowId: string): Promise<void> {
  await leaveServerMembership(memberRowId);
}

export async function deleteServer(serverId: string): Promise<void> {
  // 1. Delete the server row first so permission errors fail cleanly
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    rowId: serverId,
  });

  // 2. Best-effort cleanup of server channels & memberships
  const [channelRows, memberRows] = await Promise.all([
    listServerChannels(serverId).catch(() => [] as ServerChannelRow[]),
    listMembersByServer(serverId).catch(() => [] as MemberRow[]),
  ]);

  await Promise.all([
    ...channelRows.map((ch) => deleteServerChannel(ch.$id).catch(() => {})),
    ...memberRows.map((m) => leaveServerMembership(m.$id).catch(() => {})),
  ]);
}

function sortServerChannels(rows: ServerChannelRow[]): ServerChannelRow[] {
  return [...rows].sort((a, b) => {
    const tA = new Date(a.$createdAt || 0).getTime();
    const tB = new Date(b.$createdAt || 0).getTime();
    return tA - tB;
  });
}

export async function listServerChannels(
  serverId: string
): Promise<ServerChannelRow[]> {
  try {
    const res = await tablesDB.listRows<ServerChannelRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.serverChannels,
      queries: [
        Query.equal('serverId', serverId),
        Query.orderAsc('$createdAt'),
        Query.limit(100),
      ],
    });
    return sortServerChannels(res.rows);
  } catch (err) {
    if (isQueryIndexError(err)) {
      try {
        const res = await tablesDB.listRows<ServerChannelRow>({
          databaseId: APPWRITE_CONFIG.databaseId,
          tableId: APPWRITE_CONFIG.tables.serverChannels,
          queries: [Query.equal('serverId', serverId), Query.limit(100)],
        });
        return sortServerChannels(res.rows);
      } catch (innerErr) {
        if (isQueryIndexError(innerErr)) {
          const res = await tablesDB.listRows<ServerChannelRow>({
            databaseId: APPWRITE_CONFIG.databaseId,
            tableId: APPWRITE_CONFIG.tables.serverChannels,
            queries: [Query.limit(100)],
          });
          return sortServerChannels(
            res.rows.filter((row) => row.serverId === serverId)
          );
        }
        throw innerErr;
      }
    }
    throw err;
  }
}

export async function listAllServerChannelsForServers(
  serverIds: string[]
): Promise<ServerChannelRow[]> {
  const uniqueIds = Array.from(new Set(serverIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  try {
    const res = await tablesDB.listRows<ServerChannelRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.serverChannels,
      queries: [
        Query.equal('serverId', uniqueIds.length > 1 ? uniqueIds : uniqueIds[0]),
        Query.orderAsc('$createdAt'),
        Query.limit(200),
      ],
    });
    return sortServerChannels(res.rows);
  } catch {
    const perServer = await Promise.all(
      uniqueIds.map((id) =>
        listServerChannels(id).catch(() => [] as ServerChannelRow[])
      )
    );
    return sortServerChannels(perServer.flat());
  }
}

export async function createServerChannel(input: {
  serverId: string;
  name: string;
  type?: 'text' | 'announcements' | string;
}): Promise<ServerChannelRow> {
  const cleanName = input.name.trim().toLowerCase().replace(/\s+/g, '-');
  if (cleanName.length < 2) {
    throw new Error('El nombre del canal debe tener al menos 2 caracteres.');
  }
  if (cleanName.length > 48) {
    throw new Error('El nombre del canal no puede superar los 48 caracteres.');
  }

  return await tablesDB.createRow<ServerChannelRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.serverChannels,
    rowId: ID.unique(),
    data: {
      serverId: input.serverId,
      name: cleanName,
      type: input.type || 'text',
    },
  });
}

export async function updateServerChannel(input: {
  channelId: string;
  name: string;
  type?: 'text' | 'announcements' | string;
}): Promise<ServerChannelRow> {
  const cleanName = input.name.trim().toLowerCase().replace(/\s+/g, '-');
  if (cleanName.length < 2) {
    throw new Error('El nombre del canal debe tener al menos 2 caracteres.');
  }
  if (cleanName.length > 48) {
    throw new Error('El nombre del canal no puede superar los 48 caracteres.');
  }

  return await tablesDB.updateRow<ServerChannelRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.serverChannels,
    rowId: input.channelId,
    data: {
      name: cleanName,
      ...(input.type ? { type: input.type } : {}),
    },
  });
}

export async function deleteServerChannel(channelId: string): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.serverChannels,
    rowId: channelId,
  });
}

// --- Appwrite TablesDB: Canales (6b23fedd001ff9e21ca0) ---

function assertChannelsTableConfigured(): void {
  if (!isChannelsTableConfigured()) {
    throw new AppwriteException(
      'Falta configurar el Table ID de Canales. Coloca el ID real en APPWRITE_CONFIG.tables.channels.',
      400,
      'channels_table_id_missing'
    );
  }
}

function sortChannelsNewestFirst(rows: ChannelRow[]): ChannelRow[] {
  return [...rows].sort((a, b) => {
    const tA = new Date(a.$createdAt || 0).getTime();
    const tB = new Date(b.$createdAt || 0).getTime();
    return tB - tA;
  });
}

export async function listChannels(): Promise<ChannelRow[]> {
  assertChannelsTableConfigured();

  try {
    const res = await tablesDB.listRows<ChannelRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.channels,
      queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
    });
    return sortChannelsNewestFirst(res.rows);
  } catch (err) {
    if (isQueryIndexError(err)) {
      const res = await tablesDB.listRows<ChannelRow>({
        databaseId: APPWRITE_CONFIG.databaseId,
        tableId: APPWRITE_CONFIG.tables.channels,
        queries: [Query.limit(100)],
      });
      return sortChannelsNewestFirst(res.rows);
    }
    throw err;
  }
}

export interface CreateChannelInput {
  name: string;
  description: string;
  ownerId: string;
  ownerUsername: string;
}

export async function createChannel(input: CreateChannelInput): Promise<ChannelRow> {
  assertChannelsTableConfigured();

  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    throw new Error('El nombre del canal debe tener al menos 2 caracteres.');
  }
  if (cleanName.length > 64) {
    throw new Error('El nombre del canal no puede superar los 64 caracteres.');
  }

  const cleanDesc = input.description.trim().slice(0, 200);
  const cleanOwnerUsername = normalizeUsername(input.ownerUsername);

  return await tablesDB.createRow<ChannelRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.channels,
    rowId: ID.unique(),
    data: {
      name: cleanName,
      description: cleanDesc,
      ownerId: input.ownerId,
      ownerUsername: cleanOwnerUsername,
    },
  });
}

export async function deleteChannel(channelId: string): Promise<void> {
  assertChannelsTableConfigured();

  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.channels,
    rowId: channelId,
  });
}

// --- Appwrite TablesDB: Mensajes (6b233a19002e8400a915) ---

function sortMessagesChronologically(rows: MessageRow[]): MessageRow[] {
  return [...rows].sort((a, b) => {
    const tA = new Date(a.createdAt || a.$createdAt).getTime();
    const tB = new Date(b.createdAt || b.$createdAt).getTime();
    return tA - tB;
  });
}

export async function listMessagesByChat(
  chatId: string,
  legacyChatId?: string
): Promise<MessageRow[]> {
  const targetIds = legacyChatId ? [chatId, legacyChatId] : [chatId];

  try {
    const res = await tablesDB.listRows<MessageRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.messages,
      queries: [
        Query.equal('chatId', targetIds.length > 1 ? targetIds : chatId),
        Query.orderAsc('createdAt'),
        Query.limit(100),
      ],
    });
    return sortMessagesChronologically(res.rows);
  } catch (err) {
    if (isQueryIndexError(err)) {
      try {
        const res = await tablesDB.listRows<MessageRow>({
          databaseId: APPWRITE_CONFIG.databaseId,
          tableId: APPWRITE_CONFIG.tables.messages,
          queries: [
            Query.equal('chatId', targetIds.length > 1 ? targetIds : chatId),
            Query.limit(100),
          ],
        });
        return sortMessagesChronologically(res.rows);
      } catch (innerErr) {
        if (isQueryIndexError(innerErr)) {
          const res = await tablesDB.listRows<MessageRow>({
            databaseId: APPWRITE_CONFIG.databaseId,
            tableId: APPWRITE_CONFIG.tables.messages,
            queries: [Query.limit(100)],
          });
          return sortMessagesChronologically(
            res.rows.filter((row) => targetIds.includes(row.chatId))
          );
        }
        throw innerErr;
      }
    }
    throw err;
  }
}

export async function listLatestMessagesByChat(
  chatId: string,
  legacyChatId?: string,
  limit = 100
): Promise<MessageRow[]> {
  const targetIds = legacyChatId ? [chatId, legacyChatId] : [chatId];

  try {
    const res = await tablesDB.listRows<MessageRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.messages,
      queries: [
        Query.equal('chatId', targetIds.length > 1 ? targetIds : chatId),
        Query.orderDesc('createdAt'),
        Query.limit(limit),
      ],
    });
    return sortMessagesChronologically(res.rows);
  } catch (err) {
    if (isQueryIndexError(err)) {
      try {
        const res = await tablesDB.listRows<MessageRow>({
          databaseId: APPWRITE_CONFIG.databaseId,
          tableId: APPWRITE_CONFIG.tables.messages,
          queries: [
            Query.equal('chatId', targetIds.length > 1 ? targetIds : chatId),
            Query.limit(limit),
          ],
        });
        return sortMessagesChronologically(res.rows);
      } catch (innerErr) {
        if (isQueryIndexError(innerErr)) {
          const res = await tablesDB.listRows<MessageRow>({
            databaseId: APPWRITE_CONFIG.databaseId,
            tableId: APPWRITE_CONFIG.tables.messages,
            queries: [Query.limit(100)],
          });
          return sortMessagesChronologically(
            res.rows.filter((row) => targetIds.includes(row.chatId))
          );
        }
        throw innerErr;
      }
    }
    throw err;
  }
}

export interface SendMessageInput {
  chatId: string;
  senderId: string;
  senderUsername: string;
  text: string;
}

export async function sendMessage(input: SendMessageInput): Promise<MessageRow> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error('Escribe un mensaje antes de enviar.');
  }

  return await tablesDB.createRow<MessageRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.messages,
    rowId: ID.unique(),
    data: {
      chatId: input.chatId,
      senderId: input.senderId,
      senderUsername: normalizeUsername(input.senderUsername),
      text: cleanText,
      createdAt: new Date().toISOString(),
    },
  });
}

export async function sendDirectMessage(
  input: SendMessageInput & { receiverId: string }
): Promise<MessageRow> {
  const relation = await findExistingFriendshipBetween(
    input.senderId,
    input.receiverId
  );

  if (!relation) {
    throw new Error(
      'Solo puedes enviar mensajes privados a usuarios que hayas agregado y aceptado como amigos.'
    );
  }
  if (relation.status === 'pending') {
    throw new Error(
      'Debes esperar a que acepte la solicitud de amistad antes de chatear.'
    );
  }
  if (relation.status !== 'accepted') {
    throw new Error('No puedes enviar mensajes privados a este usuario.');
  }

  return await sendMessage(input);
}

export async function deleteMessageRow(rowId: string): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.messages,
    rowId,
  });
}

// --- Appwrite Storage: NexoChat_Media (6b252d0e0026e71d532d) ---

const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const appwriteImageBlobCache = new Map<string, string>();
const appwriteImageInFlight = new Map<string, Promise<string>>();

export function isAppwriteStorageUrl(url?: string | null): boolean {
  if (!url) return false;
  const clean = url.trim();
  return clean.startsWith(`${APPWRITE_CONFIG.endpoint}/storage/`);
}

function normalizeStorageCacheKey(url: string): string {
  return stripAvatarCacheBust(url);
}

export function getCachedAppwriteImageUrl(url?: string | null): string | null {
  if (!url) return null;
  return appwriteImageBlobCache.get(normalizeStorageCacheKey(url)) ?? null;
}

export async function resolveAppwriteImageUrl(url: string): Promise<string> {
  const clean = url.trim();
  if (!clean) {
    throw new Error('Empty URL');
  }
  if (!isAppwriteStorageUrl(clean)) {
    return clean;
  }

  const cacheKey = normalizeStorageCacheKey(clean);
  const existingBlob = appwriteImageBlobCache.get(cacheKey);
  if (existingBlob) {
    return existingBlob;
  }

  const inFlight = appwriteImageInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const promise = (async () => {
    const headers: Record<string, string> = {
      'X-Appwrite-Project': APPWRITE_CONFIG.projectId,
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      const cookieFallback = window.localStorage.getItem('cookieFallback');
      if (cookieFallback) {
        headers['X-Fallback-Cookies'] = cookieFallback;
      }
    }

    const clientConfig = (
      client as unknown as { config?: { session?: string; jwt?: string } }
    )?.config;
    if (clientConfig?.session) {
      headers['X-Appwrite-Session'] = clientConfig.session;
    }
    if (clientConfig?.jwt) {
      headers['X-Appwrite-JWT'] = clientConfig.jwt;
    }

    const response = await fetch(cacheKey, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const blob = await response.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Empty image blob');
    }

    const objectUrl = URL.createObjectURL(blob);
    appwriteImageBlobCache.set(cacheKey, objectUrl);
    return objectUrl;
  })().finally(() => {
    appwriteImageInFlight.delete(cacheKey);
  });

  appwriteImageInFlight.set(cacheKey, promise);
  return promise;
}

export async function uploadMedia(file: File): Promise<string> {
  if (!file) {
    throw new Error('Selecciona una imagen válida para subir.');
  }
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Solo se permiten imágenes (PNG, JPG, WebP o GIF).');
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('La imagen supera el tamaño máximo permitido de 5 MB.');
  }

  const uploaded = await storage.createFile({
    bucketId: APPWRITE_CONFIG.buckets.media,
    fileId: ID.unique(),
    file,
  });

  const cleanViewUrl = `${APPWRITE_CONFIG.endpoint}/storage/buckets/${APPWRITE_CONFIG.buckets.media}/files/${encodeURIComponent(uploaded.$id)}/view?project=${encodeURIComponent(APPWRITE_CONFIG.projectId)}`;

  // Pre-populate local blob cache immediately from the uploaded File so it renders without delay
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const localBlobUrl = URL.createObjectURL(file);
      appwriteImageBlobCache.set(cleanViewUrl, localBlobUrl);
    } catch {
      // Ignore if createObjectURL is unavailable
    }
  }

  return cleanViewUrl;
}

// --- Appwrite TablesDB: social (6b252b4a0024673cb68e) ---

const SOCIAL_TTL_MS = 24 * 60 * 60 * 1000;

export function isSocialRowActive(
  row: Pick<SocialRow, 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (!row.expiresAt) return false;
  const expMs = new Date(row.expiresAt).getTime();
  return Number.isFinite(expMs) && expMs > nowMs;
}

function sortSocialNewestFirst(rows: SocialRow[]): SocialRow[] {
  return [...rows].sort((a, b) => {
    const tA = new Date(a.$createdAt || 0).getTime();
    const tB = new Date(b.$createdAt || 0).getTime();
    return tB - tA;
  });
}

export async function listActiveSocialRowsForUsers(
  userIds: string[]
): Promise<SocialRow[]> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const nowIso = new Date().toISOString();
  const filterActive = (rows: SocialRow[]) => {
    const nowMs = Date.now();
    return sortSocialNewestFirst(
      rows.filter(
        (r) => uniqueIds.includes(r.userId) && isSocialRowActive(r, nowMs)
      )
    );
  };

  try {
    const res = await tablesDB.listRows<SocialRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.social,
      queries: [
        Query.equal('userId', uniqueIds.length > 1 ? uniqueIds : uniqueIds[0]),
        Query.greaterThan('expiresAt', nowIso),
        Query.orderDesc('$createdAt'),
        Query.limit(100),
      ],
    });
    return filterActive(res.rows);
  } catch (err) {
    if (isQueryIndexError(err)) {
      try {
        const res = await tablesDB.listRows<SocialRow>({
          databaseId: APPWRITE_CONFIG.databaseId,
          tableId: APPWRITE_CONFIG.tables.social,
          queries: [
            Query.equal(
              'userId',
              uniqueIds.length > 1 ? uniqueIds : uniqueIds[0]
            ),
            Query.limit(100),
          ],
        });
        return filterActive(res.rows);
      } catch (innerErr) {
        if (isQueryIndexError(innerErr)) {
          const res = await tablesDB.listRows<SocialRow>({
            databaseId: APPWRITE_CONFIG.databaseId,
            tableId: APPWRITE_CONFIG.tables.social,
            queries: [Query.limit(100)],
          });
          return filterActive(res.rows);
        }
        throw innerErr;
      }
    }
    throw err;
  }
}

export async function getActiveUserNote(
  userId: string
): Promise<SocialRow | null> {
  const rows = await listActiveSocialRowsForUsers([userId]);
  return rows.find((r) => r.type === 'notes') ?? null;
}

async function listAllUserNoteRows(userId: string): Promise<SocialRow[]> {
  try {
    const res = await tablesDB.listRows<SocialRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.social,
      queries: [
        Query.equal('userId', userId),
        Query.equal('type', 'notes'),
        Query.orderDesc('$createdAt'),
        Query.limit(20),
      ],
    });
    return sortSocialNewestFirst(res.rows);
  } catch (err) {
    if (isQueryIndexError(err)) {
      try {
        const res = await tablesDB.listRows<SocialRow>({
          databaseId: APPWRITE_CONFIG.databaseId,
          tableId: APPWRITE_CONFIG.tables.social,
          queries: [Query.equal('userId', userId), Query.limit(50)],
        });
        return sortSocialNewestFirst(
          res.rows.filter((r) => r.type === 'notes')
        );
      } catch (innerErr) {
        if (isQueryIndexError(innerErr)) {
          const res = await tablesDB.listRows<SocialRow>({
            databaseId: APPWRITE_CONFIG.databaseId,
            tableId: APPWRITE_CONFIG.tables.social,
            queries: [Query.limit(100)],
          });
          return sortSocialNewestFirst(
            res.rows.filter((r) => r.userId === userId && r.type === 'notes')
          );
        }
        throw innerErr;
      }
    }
    throw err;
  }
}

export async function upsertUserNote(
  userId: string,
  content: string
): Promise<SocialRow> {
  const clean = content.trim();
  if (!clean) {
    throw new Error('Escribe una nota corta antes de guardar.');
  }
  if (clean.length > 60) {
    throw new Error('La nota no puede superar los 60 caracteres.');
  }

  const expiresAt = new Date(Date.now() + SOCIAL_TTL_MS).toISOString();
  const existingNotes = await listAllUserNoteRows(userId);

  if (existingNotes.length > 0) {
    const [latest, ...extras] = existingNotes;
    const updated = await tablesDB.updateRow<SocialRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.social,
      rowId: latest.$id,
      data: {
        content: clean,
        mediaUrl: null,
        bgColor: null,
        expiresAt,
      },
    });
    if (extras.length > 0) {
      await Promise.all(
        extras.map((extra) =>
          tablesDB
            .deleteRow({
              databaseId: APPWRITE_CONFIG.databaseId,
              tableId: APPWRITE_CONFIG.tables.social,
              rowId: extra.$id,
            })
            .catch(() => {})
        )
      );
    }
    return updated;
  }

  return await tablesDB.createRow<SocialRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.social,
    rowId: ID.unique(),
    data: {
      userId,
      type: 'notes',
      content: clean,
      mediaUrl: null,
      bgColor: null,
      expiresAt,
    },
  });
}

export async function createStatusPost(input: {
  userId: string;
  content?: string;
  mediaUrl?: string;
  bgColor?: string;
}): Promise<SocialRow> {
  const cleanContent = input.content?.trim() || '';
  const cleanMedia = input.mediaUrl?.trim() || '';

  if (!cleanContent && !cleanMedia) {
    throw new Error('Agrega un texto o selecciona una imagen para tu estado.');
  }

  const expiresAt = new Date(Date.now() + SOCIAL_TTL_MS).toISOString();

  return await tablesDB.createRow<SocialRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.social,
    rowId: ID.unique(),
    data: {
      userId: input.userId,
      type: 'status',
      content: cleanContent || null,
      mediaUrl: cleanMedia || null,
      bgColor: input.bgColor?.trim() || '#1e3a8a',
      expiresAt,
    },
  });
}

export async function deleteSocialRow(rowId: string): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.social,
    rowId,
  });
}

// --- Appwrite Realtime (Mensajes, Canales, Servidores, Canales_Servidor, Miembros, Amistades, social) ---

type AnyRealtimeRow =
  | MessageRow
  | ChannelRow
  | ServerRow
  | ServerChannelRow
  | MemberRow
  | FriendshipRow
  | SocialRow;

interface RealtimeSubscriber {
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
    // Wait for handshake completion before closing so the browser never logs
    // "WebSocket is closed before the connection is established".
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
  // Only auto-retry WebSocket if it worked at least once in this session;
  // otherwise let ChatWorkspace run silent HTTP polling without noise.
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

  if (realtimeSocket && realtimeSocket.readyState === WebSocket.OPEN && realtimeAppConnected) {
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
