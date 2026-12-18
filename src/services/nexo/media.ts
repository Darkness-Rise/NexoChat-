import { APPWRITE_CONFIG, client, ID, storage } from '../../lib/appwrite';
import { stripAvatarCacheBust } from './shared';

const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_BLOB_CACHE = 100;

const appwriteImageBlobCache = new Map<string, string>();
const appwriteImageInFlight = new Map<string, Promise<string>>();

function revokeBlobUrl(url: string): void {
  if (
    url.startsWith('blob:') &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke failures
    }
  }
}

function getBlobCacheEntry(key: string): string | null {
  const existing = appwriteImageBlobCache.get(key);
  if (!existing) return null;
  // Promote entry to most-recently-used position at the end of the Map
  appwriteImageBlobCache.delete(key);
  appwriteImageBlobCache.set(key, existing);
  return existing;
}

function setBlobCacheEntry(key: string, blobUrl: string): void {
  if (appwriteImageBlobCache.has(key)) {
    const previous = appwriteImageBlobCache.get(key);
    appwriteImageBlobCache.delete(key);
    if (previous && previous !== blobUrl) {
      revokeBlobUrl(previous);
    }
  }

  appwriteImageBlobCache.set(key, blobUrl);

  while (appwriteImageBlobCache.size > MAX_BLOB_CACHE) {
    const oldestKey = appwriteImageBlobCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestUrl = appwriteImageBlobCache.get(oldestKey);
    appwriteImageBlobCache.delete(oldestKey);
    if (oldestUrl) {
      revokeBlobUrl(oldestUrl);
    }
  }
}

export function isAppwriteStorageUrl(url?: string | null): boolean {
  if (!url) return false;
  const clean = url.trim();
  return clean.startsWith(`${APPWRITE_CONFIG.endpoint}/storage/`);
}

function normalizeStorageCacheKey(url: string): string {
  return stripAvatarCacheBust(url);
}

export function getCachedAppwriteImageUrl(url?: string | null): string | null {
  if (!url) return null;
  return getBlobCacheEntry(normalizeStorageCacheKey(url));
}

export function clearAppwriteImageCache(): number {
  const count = appwriteImageBlobCache.size;
  for (const blobUrl of appwriteImageBlobCache.values()) {
    revokeBlobUrl(blobUrl);
  }
  appwriteImageBlobCache.clear();
  appwriteImageInFlight.clear();
  return count;
}

export async function resolveAppwriteImageUrl(url: string): Promise<string> {
  const clean = url.trim();
  if (!clean) {
    throw new Error('Empty URL');
  }
  if (!isAppwriteStorageUrl(clean)) {
    return clean;
  }

  const cacheKey = normalizeStorageCacheKey(clean);
  const existingBlob = getBlobCacheEntry(cacheKey);
  if (existingBlob) {
    return existingBlob;
  }

  const inFlight = appwriteImageInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const promise = (async () => {
    const headers: Record<string, string> = {
      'X-Appwrite-Project': APPWRITE_CONFIG.projectId,
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      const cookieFallback = window.localStorage.getItem('cookieFallback');
      if (cookieFallback) {
        headers['X-Fallback-Cookies'] = cookieFallback;
      }
    }

    const clientConfig = (
      client as unknown as { config?: { session?: string; jwt?: string } }
    )?.config;
    if (clientConfig?.session) {
      headers['X-Appwrite-Session'] = clientConfig.session;
    }
    if (clientConfig?.jwt) {
      headers['X-Appwrite-JWT'] = clientConfig.jwt;
    }

    const response = await fetch(cacheKey, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const blob = await response.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Empty image blob');
    }

    const objectUrl = URL.createObjectURL(blob);
    setBlobCacheEntry(cacheKey, objectUrl);
    return objectUrl;
  })().finally(() => {
    appwriteImageInFlight.delete(cacheKey);
  });

  appwriteImageInFlight.set(cacheKey, promise);
  return promise;
}

export async function uploadMedia(file: File): Promise<string> {
  if (!file) {
    throw new Error('Selecciona una imagen válida para subir.');
  }
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Solo se permiten imágenes (PNG, JPG, WebP o GIF).');
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('La imagen supera el tamaño máximo permitido de 5 MB.');
  }

  const uploaded = await storage.createFile({
    bucketId: APPWRITE_CONFIG.buckets.media,
    fileId: ID.unique(),
    file,
  });

  const cleanViewUrl = `${APPWRITE_CONFIG.endpoint}/storage/buckets/${APPWRITE_CONFIG.buckets.media}/files/${encodeURIComponent(uploaded.$id)}/view?project=${encodeURIComponent(APPWRITE_CONFIG.projectId)}`;

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const localBlobUrl = URL.createObjectURL(file);
      setBlobCacheEntry(cleanViewUrl, localBlobUrl);
    } catch {
      // Ignore if createObjectURL is unavailable
    }
  }

  return cleanViewUrl;
}
