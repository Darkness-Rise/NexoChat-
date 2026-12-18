import { useEffect, useState } from 'react';
import {
  getCachedAppwriteImageUrl,
  isAppwriteStorageUrl,
  resolveAppwriteImageUrl,
} from '../services/nexoService';

export function useResolvedMediaUrl(rawUrl?: string | null): {
  src: string | null;
  failed: boolean;
  markFailed: () => void;
} {
  const cleanUrl = rawUrl?.trim() || '';
  const needsAuthFetch = isAppwriteStorageUrl(cleanUrl);

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!cleanUrl) return null;
    if (!needsAuthFetch) return cleanUrl;
    return getCachedAppwriteImageUrl(cleanUrl);
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);

    if (!cleanUrl) {
      setResolvedSrc(null);
      return;
    }

    if (!needsAuthFetch) {
      setResolvedSrc(cleanUrl);
      return;
    }

    const cached = getCachedAppwriteImageUrl(cleanUrl);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    let cancelled = false;
    setResolvedSrc(null);

    resolveAppwriteImageUrl(cleanUrl)
      .then((blobUrl) => {
        if (!cancelled) {
          setResolvedSrc(blobUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSrc(null);
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cleanUrl, needsAuthFetch]);

  return {
    src: failed ? null : resolvedSrc,
    failed,
    markFailed: () => setFailed(true),
  };
}
