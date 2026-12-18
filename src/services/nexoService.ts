// Domain-modular barrel re-exporting all NexoChat Appwrite services.
export {
  buildDmChatId,
  buildLegacyDmChatId,
  buildServerChannelChatId,
  generateRandomInviteCode,
  getChannelChatId,
  getPrivateContactsChatId,
  getPrivateInboxChatId,
  getServerInviteCode,
  isDmMessageBetween,
  normalizeUsername,
  stripAvatarCacheBust,
  validateUsernameFormat,
  withAvatarCacheBust,
} from './nexo/shared';

export {
  checkUsernameAvailability,
  findUserByExactUsername,
  getCurrentAccount,
  getProfileByUid,
  registerWithEmail,
  saveUserProfile,
  signInWithEmail,
  signOutCurrent,
  updateUserLastReadJson,
  type SaveProfileInput,
} from './nexo/authUsers';

export {
  acceptFriendRequest,
  deleteFriendshipRow,
  findExistingFriendshipBetween,
  listUserFriendshipsWithProfiles,
  sendFriendRequest,
} from './nexo/friendships';

export {
  checkInviteCodeAvailability,
  createServer,
  createServerChannel,
  deleteServer,
  deleteServerChannel,
  getServerMemberRole,
  joinServerByInviteCode,
  kickServerMember,
  leaveServerMembership,
  listAllServerChannelsForServers,
  listServerChannels,
  listServerMembersWithProfiles,
  listUserServers,
  normalizeInviteCode,
  updateMemberRole,
  updateServerChannel,
  updateServerInviteCode,
  updateServerOverview,
  updateServerSettings,
  validateInviteCodeFormat,
  type CreateServerInput,
} from './nexo/servers';

export {
  createChannel,
  DEFAULT_MESSAGES_PAGE_SIZE,
  deleteChannel,
  deleteMessageRow,
  listChannels,
  listLatestMessagesByChat,
  listMessagesByChat,
  listMessagesPageByChat,
  sendDirectMessage,
  sendMessage,
  updateMessageRow,
  type CreateChannelInput,
  type MessagesPageInput,
  type MessagesPageResult,
  type SendMessageInput,
} from './nexo/channelsMessages';

export {
  clearAppwriteImageCache,
  getCachedAppwriteImageUrl,
  isAppwriteStorageUrl,
  resolveAppwriteImageUrl,
  uploadMedia,
} from './nexo/media';

export {
  createStatusPost,
  deleteSocialRow,
  getActiveUserNote,
  isSocialRowActive,
  listActiveSocialRowsForUsers,
  upsertUserNote,
} from './nexo/social';

export { subscribeToRealtime, type RealtimeSubscriber } from './nexo/realtime';
