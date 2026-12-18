import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';

interface MessageBannerHeaderProps {
  bannerUrl?: string | null;
  displayName: string;
}

export function MessageBannerHeader({
  bannerUrl,
  displayName,
}: MessageBannerHeaderProps) {
  const cleanBanner = bannerUrl?.trim() || null;
  const { src: resolvedBannerSrc, markFailed } = useResolvedMediaUrl(cleanBanner);

  return (
    <div className="relative mb-1 inline-flex max-w-full items-center overflow-hidden rounded-md bg-slate-800/80 px-2 py-0.5 shadow-xs">
      {resolvedBannerSrc ? (
        <div className="absolute inset-0 z-0 overflow-hidden">
          <img
            src={resolvedBannerSrc}
            alt=""
            referrerPolicy="no-referrer"
            onError={markFailed}
            className="h-full w-full object-cover opacity-60 scale-105"
          />
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[0.5px]" />
        </div>
      ) : (
        <div
          className="absolute inset-0 z-0 opacity-75"
          style={{ background: 'var(--theme-gradient)' }}
        />
      )}

      <span className="relative z-10 truncate text-xs font-semibold text-white drop-shadow-xs">
        {displayName}
      </span>
    </div>
  );
}
