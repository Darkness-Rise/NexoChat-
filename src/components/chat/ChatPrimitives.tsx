import { useResolvedMediaUrl } from '../../lib/useResolvedMediaUrl';
import type { ServerRow, SocialRow, UserProfileRow } from '../../types/nexochat';
import { UserAvatar } from '../BrandMark';
import { formatUnreadBadge, getServerInitials } from './chatHelpers';

export function ServerRailButton({
  server,
  isActive,
  unreadCount = 0,
  onClick,
  onViewIcon,
}: {
  server: ServerRow;
  isActive: boolean;
  unreadCount?: number;
  onClick: () => void;
  onViewIcon?: (server: ServerRow) => void;
}) {
  const { src: resolvedIconSrc, markFailed: markIconFailed } =
    useResolvedMediaUrl(server.iconUrl);

  return (
    <div className="relative flex w-full items-center justify-center">
      <span
        aria-hidden="true"
        className={`absolute left-0 rounded-r-full bg-white transition-all duration-150 ${
          isActive
            ? 'h-8 w-1 opacity-100'
            : unreadCount > 0
              ? 'h-2.5 w-1 opacity-100'
              : 'h-0 w-1 opacity-0'
        }`}
      />
      <div className="relative">
        <button
          type="button"
          onClick={onClick}
          onContextMenu={(e) => {
            if (onViewIcon) {
              e.preventDefault();
              onViewIcon(server);
            }
          }}
          title={
            unreadCount > 0
              ? `${server.name} (${unreadCount} sin leer) · Clic derecho para ver icono`
              : `${server.name} · Clic derecho para ver icono`
          }
          aria-label={
            unreadCount > 0
              ? `Servidor ${server.name}, ${unreadCount} mensajes sin leer`
              : `Servidor ${server.name}`
          }
          className={`flex h-11 w-11 items-center justify-center overflow-hidden font-display text-xs font-bold transition-all duration-150 ${
            isActive
              ? 'nexo-accent-active rounded-xl text-white ring-2 ring-white/30'
              : 'theme-rail-btn-inactive rounded-2xl hover:rounded-xl'
          }`}
        >
          {resolvedIconSrc ? (
            <img
              src={resolvedIconSrc}
              alt={server.name}
              referrerPolicy="no-referrer"
              onError={markIconFailed}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{getServerInitials(server.name)}</span>
          )}
        </button>
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold tabular-nums text-white ring-2 ring-slate-900 dark:ring-[#070B13]"
          >
            {formatUnreadBadge(unreadCount)}
          </span>
        )}
      </div>
    </div>
  );
}

export function ServerAvatarBadge({
  server,
  className = 'h-9 w-9 text-xs rounded-xl',
}: {
  server: ServerRow;
  className?: string;
}) {
  const { src: resolvedIconSrc, markFailed: markIconFailed } =
    useResolvedMediaUrl(server.iconUrl);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-slate-800 font-display font-bold text-white shadow-xs ring-1 ring-slate-700/50 ${className}`}
    >
      {resolvedIconSrc ? (
        <img
          src={resolvedIconSrc}
          alt={server.name}
          referrerPolicy="no-referrer"
          onError={markIconFailed}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{getServerInitials(server.name)}</span>
      )}
    </div>
  );
}

export function StatusCircleContent({
  user,
  latestStatus,
}: {
  user: UserProfileRow;
  latestStatus: SocialRow | null;
}) {
  const { src: resolvedStatusSrc, markFailed: markStatusFailed } =
    useResolvedMediaUrl(latestStatus?.mediaUrl);

  if (latestStatus) {
    if (resolvedStatusSrc) {
      return (
        <img
          src={resolvedStatusSrc}
          alt={latestStatus.content || 'Estado activo'}
          referrerPolicy="no-referrer"
          onError={markStatusFailed}
          className="h-full w-full object-cover"
        />
      );
    }

    return (
      <div
        className="flex h-full w-full items-center justify-center p-1.5 text-center select-none"
        style={{ backgroundColor: latestStatus.bgColor || '#1e3a8a' }}
      >
        <span className="line-clamp-2 break-words text-[8.5px] font-semibold leading-[1.15] text-white">
          {latestStatus.content?.trim() || 'Estado'}
        </span>
      </div>
    );
  }

  return (
    <UserAvatar
      name={user.displayName || user.username}
      avatarUrl={user.avatarUrl}
      size="fill"
      rounded="full"
    />
  );
}
