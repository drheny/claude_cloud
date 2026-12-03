// Renouvelle le token longue durée (60 jours) et le token Page, puis met à jour .env.
// Aucun secret n'est affiché ni passé en argument de commande.
import { readFileSync, writeFileSync, renameSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { parseEnv, ROOT, scrub } from '../lib/env.js';

const file = path.join(ROOT, '.env');
let text;
try { text = readFileSync(file, 'utf8'); } catch { fail('Fichier .env introuvable. Copie .env.example en .env et remplis-le.'); }
const env = parseEnv(text);
const version = env.IG_API_VERSION || 'v21.0';
const base = `https://graph.facebook.com/${version}`;

function fail(msg) { console.error(`✗ ${msg}`); process.exit(1); }
for (const k of ['IG_APP_ID', 'IG_APP_SECRET', 'IG_ACCESS_TOKEN']) if (!env[k]) fail(`${k} manquant dans .env`);

async function call(url, init) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    if (e.code === 190) fail('Le token est déjà expiré : il ne peut plus être échangé. Régénère un token court dans Graph API Explorer (voir README, étape 1 à 3).');
    fail(`Graph API : ${scrub(e.message || `HTTP ${res.status}`)}`);
  }
  return json;
}

// 1. Échange token (long -> nouveau long)
const ex = await call(`${base}/oauth/access_token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: env.IG_APP_ID, client_secret: env.IG_APP_SECRET, fb_exchange_token: env.IG_ACCESS_TOKEN }),
});
const longToken = ex.access_token;
const days = ex.expires_in ? Math.round(ex.expires_in / 86400) : null;

// 2. Token Page + ID Instagram Business
const acc = await call(`${base}/me/accounts?fields=name,access_token,instagram_business_account{id,username}`, { headers: { Authorization: `Bearer ${longToken}` } });
const pages = (acc.data || []).filter((p) => p.instagram_business_account);
const page = pages.find((p) => p.instagram_business_account.id === env.IG_USER_ID) || pages[0];
if (!page) fail('Aucune Page avec un compte Instagram Business lié trouvée pour ce token.');

// 3. Mise à jour de .env (valeurs remplacées, commentaires et autres lignes conservés)
function setKey(src, key, value) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  return re.test(src) ? src.replace(re, () => `${key}=${value}`) : `${src.replace(/\n*$/, '\n')}${key}=${value}\n`;
}
let out = setKey(text, 'IG_ACCESS_TOKEN', longToken);
out = setKey(out, 'IG_PAGE_ACCESS_TOKEN', page.access_token);
out = setKey(out, 'IG_USER_ID', page.instagram_business_account.id);
const tmp = `${file}.tmp`;
writeFileSync(tmp, out, { mode: 0o600 });
chmodSync(tmp, 0o600);
renameSync(tmp, file);

console.log(`✓ Token renouvelé${days ? ` (valide ~${days} jours)` : ''}.`);
console.log(`✓ Compte : @${page.instagram_business_account.username} (Page : ${page.name})`);
console.log('Redémarre le dashboard (npm run dev) pour charger le nouveau token.');
