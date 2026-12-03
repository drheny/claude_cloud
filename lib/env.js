// Chargement minimal de .env (sans dépendance). Les variables déjà présentes dans
// l'environnement ne sont jamais écrasées.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

export function loadEnv(file = path.join(ROOT, '.env')) {
  try {
    const parsed = parseEnv(readFileSync(file, 'utf8'));
    for (const [k, v] of Object.entries(parsed)) if (process.env[k] === undefined) process.env[k] = v;
  } catch { /* pas de .env : normal au premier lancement */ }
}

// Retire tout ce qui ressemble à un token d'un message avant log/affichage.
export function scrub(text) {
  return String(text ?? '')
    .replace(/(access_token|fb_exchange_token|client_secret)=[^&\s"']+/gi, '$1=***')
    .replace(/\b(EAA|IGAA|IGQ)[A-Za-z0-9_-]{8,}/g, '***');
}
