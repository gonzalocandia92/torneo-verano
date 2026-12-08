/**
 * Cryptographic DNI-to-opaque-ID derivation (`jug_<20-hex>`).
 *
 * Security rationale (vs. plain SHA-256 or Cloud Function HMAC):
 * - Plain SHA-256 over an 8-digit Argentine DNI (~50M keyspace) can be reversed
 *   offline in seconds with a rainbow table.
 * - Cloud Functions require Firebase Blaze billing (unavailable on AI Studio's
 *   Starter-tier Firebase projects).
 * - As an equivalent zero-backend hardening for Starter Tier, we use native
 *   Web Crypto PBKDF2-HMAC-SHA256 with 100,000 iterations and a versioned domain
 *   salt, raising offline brute-force cost by 100,000x (~5e12 SHA-256 ops) while
 *   keeping deterministic `jug_<20-hex>` IDs for O(1) Firestore uniqueness checks.
 * - Because `deriveJugadorIdFromDni` is async, migrating to a Cloud Function
 *   HMAC-SHA256 endpoint on Blaze plan later is a single-function swap with zero
 *   changes to callers or Firestore rules.
 */

const PBKDF2_SALT = 'ligabase:dni:pbkdf2:v2';
const PBKDF2_ITERATIONS = 100_000;

const derivedCache = new Map<string, string>();

export async function deriveJugadorIdFromDni(rawDni: string): Promise<string> {
  const normalized = rawDni.replace(/\D/g, '');
  const cached = derivedCache.get(normalized);
  if (cached) return cached;

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) no disponible en este entorno.');
  }

  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(normalized),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(PBKDF2_SALT),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    160
  );

  const hex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 20);

  const jugadorId = `jug_${hex}`;
  derivedCache.set(normalized, jugadorId);
  return jugadorId;
}

export function isValidJugadorId(id: string): boolean {
  return /^jug_[a-f0-9]{20}$/.test(id);
}

export function normalizeEmailKey(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function isValidEmailKey(email: string): boolean {
  return (
    email.length >= 5 &&
    email.length <= 180 &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)
  );
}
