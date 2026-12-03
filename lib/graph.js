// Client Graph API en lecture seule (GET uniquement). Le token passe dans l'en-tête
// Authorization, jamais dans l'URL, donc jamais dans un log ou un message d'erreur.
import { scrub } from './env.js';

export class GraphError extends Error {
  constructor(err = {}) {
    super(scrub(err.message || 'Erreur Graph API'));
    this.code = err.code;
    this.subcode = err.error_subcode;
    this.type = err.type;
  }
  get isTokenExpired() { return this.code === 190; }
  get isPermission() { return this.code === 10 || (this.code >= 200 && this.code < 300); }
  get isMediaUnavailable() {
    return this.code === 100 || this.code === 110 || this.code === 2207024 || /media_not_found|does not exist|not found/i.test(this.message);
  }
}

export function config() {
  const version = process.env.IG_API_VERSION || 'v21.0';
  return {
    base: `https://graph.facebook.com/${version}`,
    // Le token Page est celui qui donne accès aux insights ; à défaut, le token utilisateur.
    token: process.env.IG_PAGE_ACCESS_TOKEN || process.env.IG_ACCESS_TOKEN || '',
    userId: process.env.IG_USER_ID || '',
  };
}

export async function graphGet(path, params = {}, { signal } = {}) {
  const { base, token } = config();
  if (!token) throw new GraphError({ code: 190, message: 'Token manquant' });
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: signal ?? AbortSignal.timeout(20000) });
  } catch (e) {
    throw new GraphError({ message: `Réseau indisponible (${scrub(e.cause?.code || e.message)})` });
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new GraphError(json.error || { message: `HTTP ${res.status}` });
  return json;
}
