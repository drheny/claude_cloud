// Construction du payload du dashboard à partir de la Graph API (lecture seule).
// Chaque appel est tolérant aux pannes : un échec partiel devient un avertissement, jamais un crash.
import { graphGet, config, GraphError } from './graph.js';
import { cached } from './cache.js';
import { scrub } from './env.js';
import { tunisToday, addDays, windows, dayOfEndTime, limiter } from './dates.js';
import { buildAdvice } from './advice.js';

const MEDIA_FIELDS = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
const MEDIA_METRICS = ['views', 'reach', 'likes', 'comments', 'saved', 'shares', 'total_interactions'];
const MEDIA_METRICS_SAFE = ['reach', 'likes', 'comments', 'saved', 'shares', 'total_interactions'];
const ACCOUNT_TOTALS = ['reach', 'views', 'total_interactions', 'saves', 'shares', 'profile_views', 'website_clicks', 'accounts_engaged'];

const throttle = limiter(5);

function readInsights(resp) {
  const out = {};
  for (const d of resp.data || []) out[d.name] = d.total_value?.value ?? d.values?.[0]?.value ?? 0;
  return out;
}

async function mediaInsights(id, { force }) {
  return cached(`mi:${id}`, async () => {
    try {
      return { ok: true, data: readInsights(await graphGet(`/${id}/insights`, { metric: MEDIA_METRICS.join(',') })) };
    } catch (e) {
      if (e.isTokenExpired) throw e;
      if (e.code === 100 && !e.isMediaUnavailable) {
        // métrique non supportée pour ce type de média (ex. image) : on retente avec le socle commun
        try { return { ok: true, data: readInsights(await graphGet(`/${id}/insights`, { metric: MEDIA_METRICS_SAFE.join(',') })) }; } catch { /* tombe dans le cas ci-dessous */ }
      }
      // Reels en collaboration (co-auteur) : media_not_found → affichage « insights non disponibles »
      return { ok: false, reason: scrub(e.message).slice(0, 120) };
    }
  }, { force });
}

async function accountTotal(userId, metric, since, until) {
  let sum = 0;
  for (const [s, u] of windows(since, until)) {
    const r = await graphGet(`/${userId}/insights`, { metric, period: 'day', metric_type: 'total_value', since: s, until: u });
    sum += r.data?.[0]?.total_value?.value ?? 0;
  }
  return sum;
}

async function accountSeries(userId, metric, since, until) {
  const byDay = new Map();
  for (const [s, u] of windows(since, until)) {
    const r = await graphGet(`/${userId}/insights`, { metric, period: 'day', since: s, until: u });
    for (const v of r.data?.[0]?.values || []) byDay.set(dayOfEndTime(v.end_time), v.value);
  }
  return byDay;
}

/** `views` n'a pas toujours de série journalière : repli sur un appel par jour. */
async function viewsSeries(userId, since, until) {
  try {
    const m = await accountSeries(userId, 'views', since, until);
    if (m.size) return m;
  } catch (e) { if (e.isTokenExpired) throw e; }
  const days = [];
  for (let d = since; d < until; d = addDays(d, 1)) days.push(d);
  const m = new Map();
  await Promise.all(days.map((d) => throttle(async () => {
    try {
      const r = await graphGet(`/${userId}/insights`, { metric: 'views', period: 'day', metric_type: 'total_value', since: d, until: addDays(d, 1) });
      m.set(d, r.data?.[0]?.total_value?.value ?? 0);
    } catch (e) { if (e.isTokenExpired) throw e; }
  })));
  return m;
}

async function demographic(userId, breakdown) {
  const r = await graphGet(`/${userId}/insights`, { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown });
  const rows = r.data?.[0]?.total_value?.breakdowns?.[0]?.results || [];
  const merged = new Map();
  for (const x of rows) {
    // « Tunis, Tunis Governorate » -> « Tunis » ; fusion des doublons
    const label = String(x.dimension_values?.[0] ?? '?').split(',')[0].trim();
    merged.set(label, (merged.get(label) || 0) + x.value);
  }
  return [...merged].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

async function onlineHours(userId) {
  const r = await graphGet(`/${userId}/insights`, { metric: 'online_followers', period: 'lifetime' });
  // Meta renvoie souvent des objets vides ({}) : donnée absente, pas un graphique à zéro.
  const vals = (r.data?.[0]?.values || []).map((x) => x.value || {});
  const sum = Array.from({ length: 24 }, (_, h) => vals.reduce((a, v) => a + (+v[h] || 0), 0));
  if (!sum.some((x) => x > 0)) return null;
  return sum.map((value, h) => ({ label: `${h} h`, value: Math.round(value / (vals.length || 1)) }));
}

const settle = async (warnings, label, fn, fallback = null) => {
  try { return await fn(); } catch (e) {
    if (e instanceof GraphError && e.isTokenExpired) throw e;
    warnings.push(`${label} : ${scrub(e.message).slice(0, 140)}`);
    return fallback;
  }
};

export function classify(e) {
  if (e instanceof GraphError && e.isTokenExpired) return { status: 'token_expired', message: 'Token expiré, relancer refresh-token.sh' };
  if (e instanceof GraphError && e.isPermission) return { status: 'permission', message: 'Permission manquante sur le token (instagram_basic, instagram_manage_insights, pages_read_engagement).' };
  return { status: 'error', message: scrub(e.message || 'Erreur inconnue') };
}

export async function buildLiveDashboard(days, { force = false } = {}) {
  const { userId, token } = config();
  if (!token) return { status: 'token_missing', message: 'Token absent : crée le fichier .env (voir README, « Obtenir le token »).' };
  if (!userId) return { status: 'config_missing', message: 'IG_USER_ID absent du fichier .env (voir README).' };

  const warnings = [];
  const until = tunisToday();
  const since = addDays(until, -days);

  const profile = await graphGet(`/${userId}`, { fields: 'username,followers_count,follows_count,media_count,profile_picture_url' });

  const mediaResp = await settle(warnings, 'Médias', () => graphGet(`/${userId}/media`, { fields: MEDIA_FIELDS, limit: 50 }), { data: [] });
  const media = await Promise.all((mediaResp.data || []).map((m) => throttle(async () => {
    const ins = await mediaInsights(m.id, { force });
    return {
      id: m.id, caption: m.caption || '', type: m.media_type, product: m.media_product_type,
      thumb: m.thumbnail_url || (m.media_type === 'IMAGE' ? m.media_url : null),
      permalink: m.permalink, timestamp: m.timestamp, likes: m.like_count ?? null, comments: m.comments_count ?? null,
      insights: ins.ok ? ins.data : null, insightsNote: ins.ok ? null : ins.reason,
    };
  })));

  // Totaux du compte : une requête par métrique pour qu'une métrique refusée n'efface pas les autres.
  const totals = {};
  await Promise.all(ACCOUNT_TOTALS.map((metric) => throttle(async () => {
    try { totals[metric] = { value: await accountTotal(userId, metric, since, until) }; }
    catch (e) { if (e.isTokenExpired) throw e; totals[metric] = { value: null, error: scrub(e.message).slice(0, 100) }; }
  })));

  const [reachMap, viewsMap, followerMap] = await Promise.all([
    settle(warnings, 'Reach / jour', () => accountSeries(userId, 'reach', since, until), new Map()),
    settle(warnings, 'Vues / jour', () => viewsSeries(userId, since, until), new Map()),
    // l'API limite follower_count aux 30 derniers jours
    settle(warnings, 'Abonnés / jour', () => accountSeries(userId, 'follower_count', days > 30 ? addDays(until, -30) : since, until), new Map()),
  ]);
  const series = [];
  for (let d = since; d < until; d = addDays(d, 1)) series.push({ date: d, views: viewsMap.get(d) ?? null, reach: reachMap.get(d) ?? null });

  const followerDelta = followerMap.size ? [...followerMap.values()].reduce((a, b) => a + b, 0) : null;

  const audience = {
    age: await settle(warnings, 'Âge', () => demographic(userId, 'age'), []),
    gender: await settle(warnings, 'Genre', () => demographic(userId, 'gender'), []),
    city: await settle(warnings, 'Villes', () => demographic(userId, 'city'), []),
    hours: await settle(warnings, 'Heures d\'activité', () => onlineHours(userId), null),
  };

  return {
    status: 'ok', days, since, until, generatedAt: new Date().toISOString(),
    profile: { username: profile.username, followers: profile.followers_count, following: profile.follows_count, mediaCount: profile.media_count, picture: profile.profile_picture_url },
    followerDelta, followerDeltaWindow: Math.min(days, 30),
    totals, series, media, audience, warnings,
    advice: buildAdvice({ media, totals, followerDelta, days }),
  };
}

export async function getDashboard(days, opts = {}) {
  try {
    return await cached(`dash:${days}`, () => buildLiveDashboard(days, opts), { force: opts.force });
  } catch (e) {
    return classify(e);
  }
}
