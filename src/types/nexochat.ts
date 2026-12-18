import type { Models } from 'appwrite';

export interface UserProfileRow extends Models.Row {
  uid: string;
  username: string;
  displayName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  lastReadJson?: string | null;
  profileCompleted: boolean;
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
  inviteCode?: string;
}

export interface ServerChannelRow extends Models.Row {
  serverId: string;
  name: string;
  type: 'text' | 'announcements' | string;
}

export type ServerRole = 'owner' | 'admin' | 'moderator' | 'member';

export interface MemberRow extends Models.Row {
  serverId: string;
  userId: string;
  role: ServerRole | string;
}

export interface ServerMembership {
  server: ServerRow;
  role: ServerRole | string;
  memberRowId: string;
}

export interface ServerMemberWithProfile {
  member: MemberRow;
  profile: UserProfileRow | null;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'blocked';

export interface FriendshipRow extends Models.Row {
  senderId: string;
  receiverId: string;
  status: FriendshipStatus | string;
}

export interface FriendshipEntry {
  friendship: FriendshipRow;
  peer: UserProfileRow;
  direction: 'incoming' | 'outgoing';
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

export type SocialPostType = 'status' | 'notes';

export interface SocialRow extends Models.Row {
  userId: string;
  type: SocialPostType | string;
  content?: string | null;
  mediaUrl?: string | null;
  bgColor?: string | null;
  expiresAt: string;
}

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected' | 'error';
