import type { Models } from 'appwrite';

export interface UserProfileRow extends Models.Row {
  uid: string;
  username: string;
  displayName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  profileCompleted: boolean;
  updatedAt: string;
}

export interface ChannelRow extends Models.Row {
  name: string;
  description?: string | null;
  ownerId: string;
  ownerUsername: string;
}

export interface ServerRow extends Models.Row {
  name: string;
  iconUrl?: string | null;
  ownerId: string;
  inviteCode: string;
}

export interface ServerChannelRow extends Models.Row {
  serverId: string;
  name: string;
  type: string;
}

export interface MemberRow extends Models.Row {
  serverId: string;
  userId: string;
  role: string;
}

export interface ServerMembership {
  server: ServerRow;
  role: string;
  memberRowId: string;
}

export interface MessageRow extends Models.Row {
  chatId: string;
  senderId: string;
  senderUsername: string;
  text: string;
  createdAt: string;
}

export type ActiveConversation =
  | {
      type: 'channel';
      channel: ChannelRow;
    }
  | {
      type: 'server-channel';
      server: ServerRow;
      channel: ServerChannelRow;
    }
  | {
      type: 'dm';
      chatId: string;
      peer: UserProfileRow;
    };

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected' | 'error';
