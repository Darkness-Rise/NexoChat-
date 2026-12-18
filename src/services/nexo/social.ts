import { APPWRITE_CONFIG, ID, Query, tablesDB } from '../../lib/appwrite';
import type { SocialRow } from '../../types/nexochat';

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
}

export async function getActiveUserNote(
  userId: string
): Promise<SocialRow | null> {
  const rows = await listActiveSocialRowsForUsers([userId]);
  return rows.find((r) => r.type === 'notes') ?? null;
}

async function listAllUserNoteRows(userId: string): Promise<SocialRow[]> {
  const res = await tablesDB.listRows<SocialRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.social,
    queries: [
      Query.equal('userId', userId),
      Query.orderDesc('$createdAt'),
      Query.limit(100),
    ],
  });
  return sortSocialNewestFirst(res.rows.filter((r) => r.type === 'notes'));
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
