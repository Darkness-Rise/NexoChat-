import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';

export function BrandMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" className="fill-blue-600 dark:fill-blue-500" />
      <path
        d="M9 11.5C9 10.1193 10.1193 9 11.5 9H20.5C21.8807 9 23 10.1193 23 11.5V17.5C23 18.8807 21.8807 20 20.5 20H14.5L10 23.5V20H11.5C10.1193 20 9 18.8807 9 17.5V11.5Z"
        className="fill-white"
      />
      <circle cx="13.5" cy="14.5" r="1.25" className="fill-blue-600 dark:fill-blue-500" />
      <circle cx="16.5" cy="14.5" r="1.25" className="fill-blue-600 dark:fill-blue-500" />
      <circle cx="19.5" cy="14.5" r="1.25" className="fill-blue-600 dark:fill-blue-500" />
    </svg>
  );
}

const AVATAR_TONES = [
  'bg-blue-600 text-white',
  'bg-slate-700 text-white',
  'bg-indigo-600 text-white',
  'bg-teal-600 text-white',
  'bg-sky-700 text-white',
  'bg-zinc-700 text-white',
];

function getToneForName(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) {
    sum += seed.charCodeAt(i);
  }
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

function getInitials(label: string): string {
  const clean = label.replace(/^@/, '').trim();
  if (!clean) return 'NX';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'fill';
  rounded?: 'lg' | 'full';
}

export function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
  rounded = 'lg',
}: UserAvatarProps) {
  const { src: resolvedSrc, markFailed } = useResolvedMediaUrl(avatarUrl);

  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-14 w-14 text-base'
        : size === 'fill'
          ? 'h-full w-full text-sm'
          : 'h-9 w-9 text-xs';

  const radiusClass = rounded === 'full' ? 'rounded-full' : 'rounded-lg';

  if (resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={`Avatar de ${name}`}
        referrerPolicy="no-referrer"
        onError={markFailed}
        className={`${sizeClass} ${radiusClass} shrink-0 object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800`}
      />
    );
  }

  return (
    <div
      aria-label={`Avatar de ${name}`}
      className={`${sizeClass} ${radiusClass} ${getToneForName(name)} shrink-0 font-display font-semibold flex items-center justify-center select-none`}
    >
      {getInitials(name)}
    </div>
  );
}
