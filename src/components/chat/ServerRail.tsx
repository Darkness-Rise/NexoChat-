import { LogOut, MessageCircle, Plus, Settings } from 'lucide-react';
import type {
  ServerMembership,
  ServerRow,
  UserProfileRow,
} from '../../types/nexochat';
import { UserAvatar } from '../BrandMark';
import { ServerRailButton } from './ChatPrimitives';
import type { WorkspaceScope } from './chatHelpers';

interface UnreadFriendItem {
  uid: string;
  count: number;
  peer: UserProfileRow;
}

interface ServerRailProps {
  mobileShowChat: boolean;
  workspaceScope: WorkspaceScope;
  showDmUnreadBadges: boolean;
  showServerUnreadBadges: boolean;
  unreadFriendsList: UnreadFriendItem[];
  serversLoading: boolean;
  servers: ServerMembership[];
  unreadByServerId: Record<string, number>;
  appSettingsOpen: boolean;
  onSelectHome: () => void;
  onSelectDm: (peer: UserProfileRow) => void;
  onSelectServer: (membership: ServerMembership) => void;
  onViewServerIcon: (server: ServerRow) => void;
  onOpenServerModal: () => void;
  onOpenAppSettings: () => void;
  onSignOut: () => void;
}

export function ServerRail({
  mobileShowChat,
  workspaceScope,
  showDmUnreadBadges,
  showServerUnreadBadges,
  unreadFriendsList,
  serversLoading,
  servers,
  unreadByServerId,
  appSettingsOpen,
  onSelectHome,
  onSelectDm,
  onSelectServer,
  onViewServerIcon,
  onOpenServerModal,
  onOpenAppSettings,
  onSignOut,
}: ServerRailProps) {
  return (
    <nav
      aria-label="Servidores y Mensajes Directos"
      className={`${
        mobileShowChat ? 'hidden md:flex' : 'flex'
      } nexo-rail-surface w-[68px] md:w-[72px] shrink-0 flex-col items-center justify-between border-r border-white/10 py-3 text-slate-300`}
    >
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-2">
        {/* Top: DMs / Inicio button */}
        <div className="relative flex w-full items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute left-0 rounded-r-full bg-white transition-all duration-150 ${
              workspaceScope.mode === 'home'
                ? 'h-8 w-1 opacity-100'
                : 'h-0 w-1 opacity-0'
            }`}
          />
          <button
            type="button"
            onClick={onSelectHome}
            title="Chats privados (DMs) e Inicio"
            aria-label="Chats privados (DMs) e Inicio"
            className={`relative flex h-11 w-11 items-center justify-center transition-all duration-150 ${
              workspaceScope.mode === 'home'
                ? 'nexo-accent-active rounded-xl text-white'
                : 'theme-rail-btn-inactive rounded-2xl hover:rounded-xl'
            }`}
          >
            <MessageCircle className="h-5 w-5" />
          </button>
        </div>

        {/* Unread DM friend avatars directly below DMs/Inicio icon */}
        {showDmUnreadBadges && unreadFriendsList.length > 0 && (
          <div className="flex w-full flex-col items-center gap-2 pt-0.5">
            {unreadFriendsList.map(({ uid, count, peer }) => (
              <div
                key={uid}
                className="relative flex w-full items-center justify-center"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-0 h-2.5 w-1 rounded-r-full bg-white"
                />
                <button
                  type="button"
                  onClick={() => onSelectDm(peer)}
                  title={`Mensaje nuevo de @${peer.username} (${count})`}
                  aria-label={`Abrir chat con @${peer.username}, ${count} mensajes nuevos`}
                  className="relative rounded-2xl transition-transform hover:scale-105"
                >
                  <UserAvatar
                    name={peer.displayName || peer.username}
                    avatarUrl={peer.avatarUrl}
                    size="md"
                  />
                  <span className="absolute -bottom-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white ring-2 ring-slate-900 dark:ring-[#070B13]">
                    {count > 99 ? '99+' : count}
                  </span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Horizontal Divider */}
        <div className="my-1 h-0.5 w-8 shrink-0 rounded-full bg-white/10" />

        {/* User's Servers list + "+" Create/Join Server button */}
        <div className="nexo-scroll flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto py-0.5">
          {serversLoading && servers.length === 0 ? (
            <div className="flex flex-col items-center gap-2">
              <div className="h-11 w-11 rounded-2xl bg-slate-800 animate-pulse" />
            </div>
          ) : (
            servers.map((membership) => (
              <ServerRailButton
                key={membership.server.$id}
                server={membership.server}
                isActive={
                  workspaceScope.mode === 'server' &&
                  workspaceScope.serverId === membership.server.$id
                }
                unreadCount={
                  showServerUnreadBadges
                    ? unreadByServerId[membership.server.$id] || 0
                    : 0
                }
                onClick={() => onSelectServer(membership)}
                onViewIcon={onViewServerIcon}
              />
            ))
          )}

          <button
            type="button"
            onClick={onOpenServerModal}
            title="Crear servidor o unirse con código"
            aria-label="Crear servidor o unirse con código"
            className="theme-rail-add-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl hover:rounded-xl focus:outline-none theme-focus-ring"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Bottom rail actions (2 botones: Ajustes de la app, Cerrar sesión) */}
      <div className="mt-2 flex shrink-0 flex-col items-center gap-2 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={onOpenAppSettings}
          title="Ajustes de la app"
          aria-label="Ajustes de la app"
          className={`theme-focus-ring flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            appSettingsOpen
              ? 'nexo-accent-active text-white'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onSignOut}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-red-950/60 hover:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </nav>
  );
}
