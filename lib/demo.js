// Données FICTIVES pour tester l'interface sans token (DEMO=1). Toujours signalées dans l'UI.
import { tunisToday, addDays } from './dates.js';
import { buildAdvice } from './advice.js';

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const TOPICS = ['Fièvre : quand consulter', 'Diversification alimentaire', 'Bronchiolite : les gestes', 'Coliques du nourrisson', 'Vaccins : calendrier', 'Sommeil de bébé', 'Allaitement : les 3 erreurs', 'Poussée dentaire', 'Gastro : réhydrater', 'Eczéma du bébé', 'Écrans et enfants', 'Constipation'];

function thumb(i, label) {
  const hues = ['#D3E7F3', '#D5EAD9', '#7AC8BE', '#F2D9CC'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="270" height="480"><rect width="270" height="480" fill="${hues[i % 4]}"/><circle cx="135" cy="190" r="62" fill="#FAF3E7" opacity=".8"/><text x="135" y="360" font-family="sans-serif" font-size="20" font-weight="700" text-anchor="middle" fill="#0F2942">${label.slice(0, 18)}</text><text x="135" y="392" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#0F2942">démo</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function demoDashboard(days) {
  const r = rng(42);
  const until = tunisToday();
  const since = addDays(until, -days);
  const media = [];
  for (let i = 0; i < 50; i++) {
    const isReel = i % 5 !== 4;
    const dayOffset = Math.round(i * 1.9 + r() * 1.5);
    const date = addDays(until, -dayOffset);
    const v = Math.round(1500 + Math.pow(r(), 2.6) * 60000);
    const reach = Math.round(v * (0.55 + r() * 0.2));
    const unavailable = i === 7; // simule un Reel en collaboration : insights non disponibles
    const topic = TOPICS[i % TOPICS.length];
    media.push({
      id: `demo${i}`, caption: `[DÉMO] ${topic}\n#pédiatrie`, type: isReel ? 'VIDEO' : 'CAROUSEL_ALBUM', product: isReel ? 'REELS' : 'FEED',
      thumb: thumb(i, topic), permalink: 'https://www.instagram.com/pediatre_heni_dridi/', timestamp: `${date}T17:00:00+0000`,
      likes: Math.round(v * 0.03), comments: Math.round(v * 0.003),
      insights: unavailable ? null : { views: v, reach, likes: Math.round(v * 0.03), comments: Math.round(v * 0.003), saved: Math.round(reach * (0.004 + r() * 0.03)), shares: Math.round(reach * (0.002 + r() * 0.012)), total_interactions: Math.round(v * 0.05) },
      insightsNote: unavailable ? 'media_not_found (Reel en collaboration)' : null,
    });
  }
  const series = [];
  for (let d = since; d < until; d = addDays(d, 1)) {
    const wave = 1 + 0.5 * Math.sin(series.length / 3);
    const views = Math.round((3500 + r() * 6000) * wave * (series.length % 3 === 0 ? 2.2 : 1));
    series.push({ date: d, views, reach: Math.round(views * (0.6 + r() * 0.1)) });
  }
  const sum = (k) => series.reduce((s, x) => s + x[k], 0);
  const totals = {
    reach: { value: sum('reach') }, views: { value: sum('views') }, total_interactions: { value: Math.round(sum('views') * 0.045) },
    saves: { value: Math.round(sum('reach') * 0.012) }, shares: { value: Math.round(sum('reach') * 0.006) },
    profile_views: { value: Math.round(sum('reach') * 0.03) }, website_clicks: { value: Math.round(sum('reach') * 0.001) }, accounts_engaged: { value: Math.round(sum('reach') * 0.02) },
  };
  const followerDelta = Math.round(Math.min(days, 30) * 3.4);
  const dist = (labels, weights) => labels.map((label, i) => ({ label, value: weights[i] }));
  return {
    status: 'ok', demo: true, days, since, until, generatedAt: new Date().toISOString(),
    profile: { username: 'pediatre_heni_dridi', followers: 12480, following: 310, mediaCount: 312, picture: null },
    followerDelta, followerDeltaWindow: Math.min(days, 30), totals, series, media,
    audience: {
      age: dist(['18-24', '25-34', '35-44', '45-54', '55-64', '65+'], [6, 52, 31, 8, 2, 1]),
      gender: dist(['F', 'M', 'U'], [91, 8, 1]),
      city: dist(['Tunis', 'Monastir', 'Sousse', 'Sfax', 'Mahdia', 'Nabeul'], [22, 18, 14, 11, 7, 5]),
      hours: Array.from({ length: 24 }, (_, h) => ({ label: `${h} h`, value: Math.round(200 + 900 * Math.exp(-((h - 21) ** 2) / 8) + 450 * Math.exp(-((h - 13) ** 2) / 6)) })),
    },
    warnings: [],
    advice: buildAdvice({ media, totals, followerDelta, days }),
  };
}
