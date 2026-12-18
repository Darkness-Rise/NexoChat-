import type { ActiveConversation } from '../../types/nexochat';
import type { ReplyQuote } from './chatHelpers';

export interface QueuedOfflineMessage {
  tempId: string;
  chatId: string;
  type: ActiveConversation['type'];
  senderId: string;
  senderUsername: string;
  receiverId?: string;
  rawBody: string;
  reply: ReplyQuote | null;
  createdAt: string;
}

const OFFLINE_QUEUE_STORAGE_KEY = 'nexochat_offline_message_queue_v2';

export function loadAllOfflineMessages(): QueuedOfflineMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as QueuedOfflineMessage[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveAllOfflineMessages(list: QueuedOfflineMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (list.length > 0) {
      window.localStorage.setItem(
        OFFLINE_QUEUE_STORAGE_KEY,
        JSON.stringify(list)
      );
    } else {
      window.localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or disabled localStorage
  }
}

export function enqueueOfflineMessage(msg: QueuedOfflineMessage): void {
  const current = loadAllOfflineMessages();
  const filtered = current.filter((m) => m.tempId !== msg.tempId);
  filtered.push(msg);
  saveAllOfflineMessages(filtered);
}

export function removeOfflineMessage(tempId: string): void {
  const current = loadAllOfflineMessages();
  const filtered = current.filter((m) => m.tempId !== tempId);
  saveAllOfflineMessages(filtered);
}

export function getOfflineMessagesForChat(chatId: string): QueuedOfflineMessage[] {
  const current = loadAllOfflineMessages();
  return current.filter((m) => m.chatId === chatId);
}

export function clearOfflineQueue(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
