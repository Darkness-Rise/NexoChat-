import { Settings2 } from 'lucide-react';
import type { UserProfileRow } from '../../types/nexochat';
import { UserAvatar } from '../BrandMark';

interface CurrentUserFooterProps {
  profile: UserProfileRow;
  onOpenProfile: () => void;
  onEditProfile: () => void;
}

export function CurrentUserFooter({
  profile,
  onOpenProfile,
  onEditProfile,
}: CurrentUserFooterProps) {
  return (
    <div className="theme-elevated-surface theme-border flex items-center justify-between gap-2 border-t px-3 py-2.5">
      <button
        type="button"
        onClick={onOpenProfile}
        title="Ver mi perfil"
        className="flex min-w-0 items-center gap-2.5 text-left group hover:opacity-90 transition-opacity focus:outline-none"
      >
        <UserAvatar
          name={profile.displayName || profile.username}
          avatarUrl={profile.avatarUrl}
          size="sm"
        />
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-900 group-hover:underline dark:text-white">
            {profile.displayName}
          </p>
          <p className="theme-accent-text truncate font-mono text-[11px] font-medium">
            @{profile.username}
          </p>
        </div>
      </button>
      <button
        type="button"
        onClick={onEditProfile}
        aria-label="Editar perfil"
        title="Editar perfil"
        className="theme-accent-text theme-hover-accent theme-focus-ring rounded-lg p-1.5 transition-colors"
      >
        <Settings2 className="h-4 w-4" />
      </button>
    </div>
  );
}
