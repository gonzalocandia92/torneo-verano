const CACHE_PREFIX = 'ligabase:public:v1:';
export const PUBLIC_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface CacheEnvelope<T> {
  cachedAt: number;
  data: T;
}

export const PUBLIC_CACHE_KEYS = {
  index: 'index',
  equipos: 'equipos',
  torneo: (torneoId: string) => `torneo:${torneoId}`,
  stats: (categoriaId: string) => `stats:${categoriaId}`,
} as const;

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readPublicCache<T>(key: string, ttlMs = PUBLIC_CACHE_TTL_MS): T | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (
      !parsed ||
      typeof parsed.cachedAt !== 'number' ||
      Date.now() - parsed.cachedAt > ttlMs
    ) {
      storage.removeItem(`${CACHE_PREFIX}${key}`);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function writePublicCache<T>(key: string, data: T): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const envelope: CacheEnvelope<T> = {
      cachedAt: Date.now(),
      data,
    };
    storage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    // Gracefully ignore QuotaExceededError / private browsing restrictions
  }
}

export function invalidatePublicCacheKey(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${CACHE_PREFIX}${key}`);
  } catch {
    // Ignore storage errors
  }
}

export function clearPublicCache(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}
