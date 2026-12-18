import { APPWRITE_CONFIG, ID, Query, tablesDB } from '../../lib/appwrite';
import type {
  FriendshipEntry,
  FriendshipRow,
  UserProfileRow,
} from '../../types/nexochat';
import { getProfileByUid } from './authUsers';

async function listUserFriendshipRows(myUid: string): Promise<FriendshipRow[]> {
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
