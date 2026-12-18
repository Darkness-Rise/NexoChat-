import {
  APPWRITE_CONFIG,
  AppwriteException,
  ID,
  isChannelsTableConfigured,
  Query,
  tablesDB,
} from '../../lib/appwrite';
import type { ChannelRow, MessageRow } from '../../types/nexochat';
import { findExistingFriendshipBetween } from './friendships';
import { normalizeUsername } from './shared';

// --- Appwrite TablesDB: Canales ---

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

  const res = await tablesDB.listRows<ChannelRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.channels,
    queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
  });
  return sortChannelsNewestFirst(res.rows);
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

// --- Appwrite TablesDB: Mensajes (indexed on chatId & senderId, ordered by $createdAt) ---

export const DEFAULT_MESSAGES_PAGE_SIZE = 40;

export interface MessagesPageInput {
  chatId: string;
  legacyChatId?: string;
  limit?: number;
  cursorAfter?: string | null;
}

export interface MessagesPageResult {
  messages: MessageRow[];
  hasMore: boolean;
  nextCursor: string | null;
}

function getSystemCreatedAtMs(row: Pick<MessageRow, '$createdAt' | 'createdAt'>): number {
  const iso = row.$createdAt || row.createdAt;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function sortMessagesChronologically(rows: MessageRow[]): MessageRow[] {
  return [...rows].sort((a, b) => getSystemCreatedAtMs(a) - getSystemCreatedAtMs(b));
}

export async function listMessagesPageByChat(
  input: MessagesPageInput
): Promise<MessagesPageResult> {
  const pageSize = Math.max(1, Math.min(100, input.limit ?? DEFAULT_MESSAGES_PAGE_SIZE));
  const targetIds = input.legacyChatId
    ? [input.chatId, input.legacyChatId]
    : [input.chatId];

  const queries = [
    Query.equal('chatId', targetIds.length > 1 ? targetIds : input.chatId),
    Query.orderDesc('$createdAt'),
    Query.limit(pageSize + 1),
  ];

  if (input.cursorAfter) {
    queries.push(Query.cursorAfter(input.cursorAfter));
  }

  const res = await tablesDB.listRows<MessageRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.messages,
    queries,
  });

  const hasMore = res.rows.length > pageSize;
  const pageRows = hasMore ? res.rows.slice(0, pageSize) : res.rows;
  const nextCursor =
    hasMore && pageRows.length > 0 ? pageRows[pageRows.length - 1].$id : null;

  return {
    messages: sortMessagesChronologically(pageRows),
    hasMore,
    nextCursor,
  };
}

export async function listMessagesByChat(
  chatId: string,
  legacyChatId?: string,
  limit = DEFAULT_MESSAGES_PAGE_SIZE,
  cursorAfter?: string | null
): Promise<MessageRow[]> {
  const page = await listMessagesPageByChat({
    chatId,
    legacyChatId,
    limit,
    cursorAfter,
  });
  return page.messages;
}

export async function listLatestMessagesByChat(
  chatId: string,
  legacyChatId?: string,
  limit = DEFAULT_MESSAGES_PAGE_SIZE
): Promise<MessageRow[]> {
  const page = await listMessagesPageByChat({
    chatId,
    legacyChatId,
    limit,
  });
  return page.messages;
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

export async function updateMessageRow(
  rowId: string,
  text: string
): Promise<MessageRow> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('El mensaje no puede quedar vacío.');
  }

  return await tablesDB.updateRow<MessageRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.messages,
    rowId,
    data: {
      text: cleanText,
    },
  });
}

export async function deleteMessageRow(rowId: string): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.messages,
    rowId,
  });
}
