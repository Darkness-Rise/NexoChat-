import { APPWRITE_CONFIG, ID, Query, tablesDB } from '../../lib/appwrite';
import type {
  MemberRow,
  ServerChannelRow,
  ServerMembership,
  ServerMemberWithProfile,
  ServerRole,
  ServerRow,
  UserProfileRow,
} from '../../types/nexochat';
import { getProfileByUid } from './authUsers';
import { generateRandomInviteCode } from './shared';

async function listMemberRowsForUser(userId: string): Promise<MemberRow[]> {
  const res = await tablesDB.listRows<MemberRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.members,
    queries: [Query.equal('userId', userId), Query.limit(100)],
  });
  return res.rows;
}

async function fetchServersByIds(serverIds: string[]): Promise<Map<string, ServerRow>> {
  const map = new Map<string, ServerRow>();
  if (serverIds.length === 0) return map;

  const res = await tablesDB.listRows<ServerRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    queries: [Query.equal('$id', serverIds), Query.limit(100)],
  });
  for (const s of res.rows) {
    map.set(s.$id, s);
  }
  return map;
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

  let inviteCode = generateRandomInviteCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await findServersByInviteCode(inviteCode).catch(
      () => [] as ServerRow[]
    );
    if (existing.length === 0) break;
    inviteCode = generateRandomInviteCode();
  }

  const server = await tablesDB.createRow<ServerRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    rowId: ID.unique(),
    data: {
      name: cleanName,
      ownerId: input.ownerId,
      inviteCode,
      ...(cleanIconUrl ? { iconUrl: cleanIconUrl } : {}),
    },
  });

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
  const res = await tablesDB.listRows<ServerRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    queries: [Query.equal('inviteCode', cleanCode), Query.limit(5)],
  });
  return res.rows;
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

  return await tablesDB.updateRow<ServerRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    rowId: input.serverId,
    data: {
      inviteCode: codeValidation.clean,
    },
  });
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
  const res = await tablesDB.listRows<MemberRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.members,
    queries: [Query.equal('serverId', serverId), Query.limit(100)],
  });
  return res.rows;
}

export async function getServerMemberRole(
  serverId: string,
  userId: string
): Promise<ServerRole | string | null> {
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
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.servers,
    rowId: serverId,
  });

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
