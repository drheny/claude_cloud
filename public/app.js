// Interface du dashboard. Toutes les valeurs venant de l'API sont insérées via textContent (jamais innerHTML).
const TZ = 'Africa/Tunis';
const $ = (s) => document.querySelector(s);
const nf = new Intl.NumberFormat('fr-FR');
const nfc = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const num = (n) => (n == null ? '—' : n >= 100000 ? nfc.format(n) : nf.format(n));
const fmtDay = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fmtLong = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const fmtTime = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
const ymdTunis = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const utcNoon = (ymd) => new Date(`${ymd}T12:00:00Z`);
const diffDays = (a, b) => Math.round((utcNoon(a) - utcNoon(b)) / 86400000);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const safeImg = (u) => typeof u === 'string' && (u.startsWith('https://') || u.startsWith('data:image/svg+xml'));
const safeLink = (u) => typeof u === 'string' && /^https:\/\/(www\.)?instagram\.com\//.test(u);
const title = (c = '') => (c.split('\n')[0].trim() || 'Sans légende').slice(0, 90);
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } } };

const state = { days: +store.get('days', 28) || 28, sort: store.get('sort', 'views'), data: null, planning: null };
const replace = (sel, ...kids) => { const el = $(sel); el.replaceChildren(...kids.flat().filter(Boolean)); return el; };

/* ---------- Données ---------- */
async function api(path, init) {
  const r = await fetch(path, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

async function load(force = false) {
  $('#refresh').disabled = true;
  $('#updated').textContent = 'chargement…';
  const [d, p] = await Promise.allSettled([api(`/api/dashboard?days=${state.days}${force ? '&refresh=1' : ''}`), state.planning && !force ? Promise.resolve(state.planning) : api('/api/planning')]);
  state.data = d.status === 'fulfilled' ? d.value : { status: 'error', message: `Serveur injoignable : ${d.reason.message}` };
  if (p.status === 'fulfilled') state.planning = p.value;
  else state.planning = state.planning || { rows: [], source: 'default', warning: `Planning indisponible : ${p.reason.message}` };
  $('#refresh').disabled = false;
  render();
}

/* ---------- Rendu ---------- */
function render() {
  const d = state.data;
  const ok = d.status === 'ok';
  if (d.profile?.username) $('#handle').textContent = `@${d.profile.username}`;
  $('#updated').textContent = ok ? `mis à jour ${fmtTime.format(new Date(d.generatedAt))} (Tunis)` : 'données Instagram indisponibles';
  document.querySelectorAll('#period button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.days === state.days)));
  document.querySelectorAll('#sort button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort)));
  renderBanners(d);
  renderFollowers(d, ok);
  renderTop3(d, ok);
  renderNext();
  renderKpis(d, ok);
  renderChart(d, ok);
  renderAdvice(d, ok);
  renderTop(d, ok);
  renderPlanning();
  renderAudience(d, ok);
}

function renderBanners(d) {
  const out = [];
  if (d.status !== 'ok') {
    const help = {
      token_expired: [h('code', { text: 'bash scripts/refresh-token.sh' }), ' puis redémarre le dashboard. Si le token a déjà expiré, régénère-en un (README, étapes 1 à 3).'],
      token_missing: ['Ajoute-le dans le fichier ', h('code', { text: '.env' }), ' (README, « Obtenir le token »).'],
      config_missing: ['Renseigne ', h('code', { text: 'IG_USER_ID' }), ' dans ', h('code', { text: '.env' }), '.'],
      permission: ['Régénère le token avec les permissions de lecture (README, étape 2).'],
    }[d.status] || [];
    out.push(h('div', { class: 'banner err', role: 'alert' }, h('div', { text: d.message }), help.length ? h('div', { style: 'font-weight:500;margin-top:6px' }, help) : null));
  }
  if (d.demo) out.push(h('div', { class: 'banner demo' }, 'MODE DÉMO : toutes les données Instagram affichées sont fictives. Retire DEMO=1 pour voir tes vrais chiffres.'));
  if (state.planning?.warning) out.push(h('div', { class: 'banner warn' }, state.planning.warning));
  if (d.warnings?.length) out.push(h('div', { class: 'banner warn' }, h('details', {}, h('summary', { text: `${d.warnings.length} donnée(s) partielle(s)` }), h('ul', {}, d.warnings.map((w) => h('li', { text: w }))))));
  replace('#banners', out);
}

function renderFollowers(d, ok) {
  const delta = ok ? d.followerDelta : null;
  replace('#followers',
    h('p', { class: 'eyebrow', text: 'Abonnés' }),
    h('p', { class: 'big', text: ok ? nf.format(d.profile.followers) : '—' }),
    delta != null ? h('span', { class: `delta${delta < 0 ? ' neg' : ''}`, text: `${delta > 0 ? '+' : ''}${nf.format(delta)} sur ${d.followerDeltaWindow} j` }) : null,
    ok ? h('p', { class: 'note', text: `${nf.format(d.profile.mediaCount)} publications · ${nf.format(d.profile.following)} abonnements` }) : null);
}

const reelsOf = (d, days) => (d.media || []).filter((m) => m.product === 'REELS' && Date.now() - new Date(m.timestamp) <= days * 86400000);
const metric = (m, k) => (k === 'views' ? m.insights?.views : k === 'saved' ? m.insights?.saved : m.insights?.total_interactions) ?? null;

function renderTop3(d, ok) {
  const rank = (a, b) => (metric(b, 'views') ?? -1) - (metric(a, 'views') ?? -1) || (b.likes ?? 0) - (a.likes ?? 0);
  let span = 30;
  let list = ok ? reelsOf(d, 30).sort(rank).slice(0, 3) : [];
  if (ok && list.length < 3) { span = 90; list = reelsOf(d, 90).sort(rank).slice(0, 3); } // peu de Reels ce mois-ci : on élargit, en le disant
  replace('#top3',
    h('p', { class: 'eyebrow', text: span === 30 ? 'Top 3 Reels · 30 derniers jours' : 'Top 3 Reels · 90 derniers jours (moins de 3 Reels ce mois-ci)' }),
    list.length
      ? h('ol', { class: 't3' }, list.map((m, i) => h('li', {},
        h('span', { class: 'rank', text: String(i + 1) }),
        thumbEl(m),
        h('div', {}, h('div', { class: 'v', text: m.insights ? `${num(m.insights.views)} vues` : 'Insights indisponibles' }), h('div', { class: 'ttl', text: title(m.caption) })))))
      : h('p', { class: 'empty', text: ok ? 'Aucun Reel publié sur les 30 derniers jours.' : 'En attente des données Instagram.' }));
}

function thumbEl(m) {
  return safeImg(m.thumb) ? h('img', { class: 'thumb', src: m.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div', { class: 'thumb' });
}

function nextReel() {
  const rows = (state.planning?.rows || []).filter((r) => r.status !== 'Posté');
  return rows.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.n - b.n)[0] || null;
}

function whenText(r) {
  if (!r.date) return 'Date à définir';
  const delta = diffDays(r.date, ymdTunis());
  const rel = delta === 0 ? "aujourd'hui" : delta === 1 ? 'demain' : delta > 1 ? `dans ${delta} jours` : `en retard de ${-delta} j`;
  return { text: `${fmtLong.format(utcNoon(r.date))} · ${r.time.replace(':', ' h ').replace(' h 00', ' h')}`, rel, late: delta < 0 };
}

function renderNext() {
  const r = nextReel();
  if (!r) return replace('#next', h('p', { class: 'eyebrow', text: 'Prochaine Reel à poster' }), h('p', { class: 'next-title', text: 'Tout est posté' }), h('a', { class: 'btn', href: '#planning', text: 'Voir le planning' }));
  const w = whenText(r);
  replace('#next',
    h('p', { class: 'eyebrow', text: 'Prochaine Reel à poster' }),
    h('p', { class: 'next-n', text: `Reel n° ${r.n}` }),
    h('p', { class: 'next-title', text: r.title || 'Titre à renseigner' }),
    typeof w === 'string' ? h('p', { class: 'next-when', text: w }) : h('p', { class: 'next-when' }, `${w.text} `, h('span', { class: `pill${w.late ? ' late' : ''}`, text: w.rel })),
    h('a', { class: 'btn', href: '#planning', text: 'Ouvrir le planning' }));
}

function renderKpis(d, ok) {
  $('#kpi-period').textContent = `${state.days} derniers jours`;
  const items = [['Reach', 'reach'], ['Vues', 'views'], ['Interactions totales', 'total_interactions'], ['Sauvegardes', 'saves'], ['Partages', 'shares'], ['Profil visité', 'profile_views'], ['Clics sur le lien', 'website_clicks']];
  replace('#kpis', items.map(([label, key]) => {
    const t = ok ? d.totals?.[key] : null;
    const v = t?.value ?? null;
    const extra = key === 'reach' && state.days > 30 ? 'somme de fenêtres de 30 j' : null;
    return h('div', { class: `kpi${v == null ? ' na' : ''}`, title: t?.error || extra || '' }, h('span', { text: label }), h('b', { text: v == null ? '—' : nf.format(v) }));
  }));
}

function renderChart(d, ok) {
  const box = $('#chart');
  const series = ok ? d.series : [];
  box.replaceChildren();
  if (!series.some((s) => s.views != null || s.reach != null)) {
    box.append(h('p', { class: 'empty', text: ok ? 'Courbe journalière indisponible pour cette période.' : 'En attente des données Instagram.' }));
    return;
  }
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  box.append(svg);
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    const m = { l: 52, r: 12, t: 8, b: 26 };
    const ax = (v) => (v >= 10000 ? nfc.format(v) : nf.format(v));
    const max = Math.max(1, ...series.map((s) => Math.max(s.views ?? 0, s.reach ?? 0)));
    const step = 10 ** Math.floor(Math.log10(max));
    const top = Math.ceil(max / step) * step;
    const x = (i) => m.l + (i / Math.max(1, series.length - 1)) * (W - m.l - m.r);
    const y = (v) => H - m.b - (v / top) * (H - m.t - m.b);
    const path = (k) => series.map((s, i) => (s[k] == null ? null : `${i && series[i - 1][k] != null ? 'L' : 'M'}${x(i).toFixed(1)},${y(s[k]).toFixed(1)}`)).filter(Boolean).join(' ');
    const ticks = [0, 0.5, 1].map((f) => f * top);
    const every = W < 520 ? Math.ceil(series.length / 4) : Math.ceil(series.length / 8);
    let g = '';
    for (const t of ticks) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="currentColor" opacity=".12"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${ax(t)}</text>`;
    series.forEach((s, i) => { if (i % every === 0) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${fmtDay.format(utcNoon(s.date))}</text>`; });
    const area = `${path('views')} L${x(series.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
    svg.innerHTML = `${g}<path d="${area}" fill="#0F2942" opacity=".07"/><path d="${path('reach')}" fill="none" stroke="#7AC8BE" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="${path('views')}" fill="none" stroke="#0F2942" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><line id="cur" y1="${m.t}" y2="${H - m.b}" stroke="currentColor" opacity="0"/>`;
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const i = Math.max(0, Math.min(series.length - 1, Math.round(((ev.clientX - r.left - m.l) / (W - m.l - m.r)) * (series.length - 1))));
      const s = series[i];
      const cur = svg.querySelector('#cur');
      cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i)); cur.setAttribute('opacity', '.35');
      $('#readout').textContent = `${fmtLong.format(utcNoon(s.date))} : ${num(s.views)} vues · ${num(s.reach)} reach`;
    };
    svg.onpointermove = move; svg.onpointerdown = move;
  };
  const ro = new ResizeObserver(draw);
  ro.observe(box);
  draw();
  $('#readout').textContent = 'Touche ou survole la courbe pour le détail par jour.';
}

function renderAdvice(d, ok) {
  const label = { warn: 'À corriger', ok: 'Point fort', info: 'À noter' };
  replace('#advice', ok && d.advice?.length
    ? d.advice.map((a) => h('article', { class: 'tip' }, h('span', { class: `tag ${a.tone}`, text: label[a.tone] || 'À noter' }), h('h3', { text: a.title }), h('p', { text: a.text })))
    : h('p', { class: 'empty', text: 'Les conseils apparaissent dès que les données Instagram sont disponibles.' }));
}

function renderTop(d, ok) {
  $('#top-period').textContent = `${state.days} derniers jours`;
  const list = ok ? reelsOf(d, state.days) : [];
  list.sort((a, b) => (metric(b, state.sort) ?? -1) - (metric(a, state.sort) ?? -1));
  const rows = list.slice(0, 10);
  replace('#toplist', rows.length ? rows.map((m, i) => {
    const ins = m.insights;
    const cell = (label, v, hl) => h('div', { class: hl ? 'hl' : '' }, label, h('b', { text: num(v) }));
    return h('article', { class: 'rrow' },
      h('span', { class: 'rank', text: String(i + 1) }), thumbEl(m),
      h('div', { class: 'info' }, h('div', { class: 'ttl', text: title(m.caption) }), h('div', { class: 'date', text: fmtDay.format(new Date(m.timestamp)) + ` ${new Date(m.timestamp).getFullYear()}` }),
        safeLink(m.permalink) ? h('a', { href: m.permalink, target: '_blank', rel: 'noopener noreferrer', text: 'Voir sur Instagram' }) : null),
      ins
        ? h('div', { class: 'metrics' }, cell('Vues', ins.views, state.sort === 'views'), cell('Likes', ins.likes ?? m.likes), cell('Comm.', ins.comments ?? m.comments), cell('Sauv.', ins.saved, state.sort === 'saved'), cell('Partages', ins.shares), cell('Interactions', ins.total_interactions, state.sort === 'total_interactions'))
        : h('div', { class: 'nd', title: m.insightsNote || '' }, `Insights non disponibles (Reel en collaboration ou supprimé). Likes : ${num(m.likes)} · Commentaires : ${num(m.comments)}`));
  }) : h('p', { class: 'empty', text: ok ? `Aucun Reel sur ${state.days} jours.` : 'En attente des données Instagram.' }));
}

/* ---------- Planning (modifiable, enregistré dans data/planning.json) ---------- */
let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  $('#plan-saved').textContent = 'Modification en cours…';
  saveTimer = setTimeout(async () => {
    try { await api('/api/planning', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows: state.planning.rows }) }); $('#plan-saved').textContent = 'Enregistré'; }
    catch (e) { $('#plan-saved').textContent = `Échec : ${e.message}`; }
    renderNext(); renderPlanCount();
  }, 500);
}
function renderPlanCount() {
  const rows = state.planning.rows;
  $('#plan-count').textContent = `${rows.filter((r) => r.status === 'Posté').length} / ${rows.length} postés`;
}

function renderPlanning() {
  const p = state.planning;
  $('#reimport').hidden = !p.xlsxFound;
  $('#plan-hint').textContent = p.source === 'default'
    ? 'Planning par défaut (mardi et samedi, 18 h). Renseigne les titres ici, ou dépose « Planning Reels.xlsx » dans le dossier data/.'
    : p.source === 'xlsx' ? 'Importé depuis Planning Reels.xlsx. Les modifications faites ici sont enregistrées localement.' : 'Modifie un titre, une date ou le statut : l\'enregistrement est automatique.';
  renderPlanCount();
  const next = nextReel();
  const wd = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  replace('#plan', p.rows.map((r, idx) => {
    const day = r.date ? utcNoon(r.date).getUTCDay() : null;
    const off = day != null && day !== 2 && day !== 6;
    const done = r.status === 'Posté';
    const edit = (field, el) => el.addEventListener('input', () => { r[field] = el.value; persist(); });
    const titleIn = h('input', { type: 'text', value: r.title, 'aria-label': `Titre du Reel ${r.n}`, maxlength: 200 });
    const dateIn = h('input', { type: 'date', value: r.date, 'aria-label': `Date du Reel ${r.n}` });
    edit('title', titleIn); edit('date', dateIn);
    dateIn.addEventListener('change', () => renderPlanning());
    const st = h('button', { class: `stbtn${done ? ' done' : ''}`, type: 'button', 'aria-pressed': String(done), text: done ? 'Posté' : 'À poster', onclick: () => { r.status = done ? 'À poster' : 'Posté'; persist(); renderPlanning(); renderNext(); } });
    return h('div', { class: `prow${r === next ? ' next' : ''}${done ? ' done' : ''}` },
      h('span', { class: 'n', text: String(r.n) }), titleIn,
      h('span', { class: 'meta' }, dateIn, h('span', { class: `when${off ? ' off' : ''}`, text: day == null ? '' : `${wd[day]}${off ? ' (hors mar/sam)' : ''} ${r.time.replace(':', ' h ')}`.replace(' h 00', ' h') }), st),
      h('button', { class: 'del', type: 'button', 'aria-label': `Supprimer le Reel ${r.n}`, text: '✕', onclick: () => { p.rows.splice(idx, 1); persist(); renderPlanning(); renderNext(); } }));
  }));
}

/* ---------- Audience ---------- */
function bars(items, labelMap = {}, limit = 8) {
  const total = items.reduce((s, x) => s + x.value, 0) || 1;
  const max = Math.max(...items.map((x) => x.value), 1);
  return h('div', { class: 'bars' }, items.slice(0, limit).map((x, i) => h('div', { class: `bar${i === 0 ? ' first' : ''}` },
    h('span', { text: labelMap[x.label] || x.label }), h('i', { style: `width:${Math.max(3, (x.value / max) * 100)}%` }), h('span', { text: `${Math.round((x.value / total) * 100)} %` }))));
}

function renderAudience(d, ok) {
  const a = ok ? d.audience : null;
  const panel = (t, body) => h('div', { class: 'card panel' }, h('h3', { text: t }), body);
  const none = (msg) => h('p', { class: 'empty', text: msg });
  const na = ok ? 'Non disponible (Meta exige 100 abonnés ou plus, et certaines données manquent selon les comptes).' : 'En attente des données Instagram.';
  const hours = a?.hours;
  const hmax = hours ? Math.max(...hours.map((x) => x.value), 1) : 1;
  const peak = hours ? hours.reduce((b, x) => (x.value > b.value ? x : b), hours[0]) : null;
  replace('#aud',
    panel('Âge', a?.age?.length ? bars([...a.age].sort((x, y) => x.label.localeCompare(y.label, 'fr', { numeric: true }))) : none(na)),
    panel('Genre', a?.gender?.length ? bars(a.gender, { F: 'Femmes', M: 'Hommes', U: 'Non précisé' }) : none(na)),
    panel('Top villes', a?.city?.length ? bars(a.city, {}, 8) : none(na)),
    panel('Heures d\'activité', hours
      ? h('div', {}, h('div', { class: 'hours', role: 'img', 'aria-label': `Pic d'activité vers ${peak.label}` }, hours.map((x) => h('i', { class: x === peak ? 'peak' : '', style: `height:${Math.max(3, (x.value / hmax) * 100)}%`, title: `${x.label} : ${nf.format(x.value)}` }))),
        h('div', { class: 'hours-lab' }, h('span', { text: '0 h' }), h('span', { text: `pic : ${peak.label}` }), h('span', { text: '23 h' })))
      : none(ok ? 'Non fournies par l\'API pour ce compte.' : 'En attente des données Instagram.')));
}

/* ---------- Événements ---------- */
$('#period').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.days = +b.dataset.days; store.set('days', state.days); load(); } });
$('#sort').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.sort = b.dataset.sort; store.set('sort', state.sort); render(); } });
$('#refresh').addEventListener('click', () => load(true));
$('#addrow').addEventListener('click', () => {
  const rows = state.planning.rows;
  const last = rows.at(-1);
  let date = '';
  if (last?.date) { let d = new Date(`${last.date}T12:00:00Z`); do { d = new Date(d.getTime() + 86400000); } while (![2, 6].includes(d.getUTCDay())); date = d.toISOString().slice(0, 10); }
  rows.push({ n: (last?.n || 0) + 1, title: '', date, time: '18:00', status: 'À poster' });
  persist(); renderPlanning(); renderNext();
});
$('#reimport').addEventListener('click', async () => {
  if (!confirm('Remplacer le planning actuel par le contenu du fichier .xlsx ?')) return;
  try { state.planning = await api('/api/planning/reimport', { method: 'POST' }); renderPlanning(); renderNext(); $('#plan-saved').textContent = 'Réimporté'; }
  catch (e) { $('#plan-saved').textContent = `Échec : ${e.message}`; }
});

load();
