// Cache mémoire avec TTL + dédoublonnage des requêtes en vol.
const store = new Map();

export const TTL_MS = 15 * 60 * 1000;

export async function cached(key, fn, { ttl = TTL_MS, force = false } = {}) {
  const hit = store.get(key);
  if (!force && hit && hit.exp > Date.now()) return hit.promise;
  const promise = fn();
  store.set(key, { exp: Date.now() + ttl, promise });
  try {
    return await promise;
  } catch (e) {
    store.delete(key); // ne jamais mettre une erreur en cache
    throw e;
  }
}

export function clearCache() {
  store.clear();
}
