import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { scrub, parseEnv } from '../lib/env.js';
import { windows, addDays, dayOfEndTime } from '../lib/dates.js';
import { nextSlots, importXlsx, defaultRows } from '../lib/planning.js';
import { buildAdvice } from '../lib/advice.js';
import { GraphError } from '../lib/graph.js';

test('scrub masque les tokens', () => {
  assert.equal(scrub('url?access_token=EAAabc123456789&x=1'), 'url?access_token=***&x=1');
  assert.equal(scrub('bad IGAAxxxxxxxxxxxxxxxx end'), 'bad *** end');
});

test('parseEnv ignore commentaires et gère les guillemets', () => {
  assert.deepEqual(parseEnv('# c\nA=1\nB="x y"\n\nC=\n'), { A: '1', B: 'x y', C: '' });
});

test('windows découpe en fenêtres de 30 jours max', () => {
  const w = windows('2026-01-01', '2026-04-01');
  assert.equal(w[0][0], '2026-01-01');
  assert.equal(w.at(-1)[1], '2026-04-01');
  assert.ok(w.every(([s, e]) => (new Date(e) - new Date(s)) / 86400000 <= 30));
});

test('dayOfEndTime : la valeur du jour J porte un end_time à J+1', () => {
  assert.equal(dayOfEndTime('2026-11-02T08:00:00+0000'), '2026-11-01');
});

test('créneaux mardi/samedi uniquement', () => {
  const slots = nextSlots(6, '2026-12-03');
  assert.deepEqual(slots.slice(0, 3), ['2026-12-05', '2026-12-08', '2026-12-12']);
  for (const s of slots) assert.ok([2, 6].includes(new Date(`${s}T12:00:00Z`).getUTCDay()));
  assert.equal(defaultRows(20, '2026-12-03').length, 20);
});

test('import xlsx : colonnes détectées, statut et dates', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'plan-'));
  try {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Planning');
    ws.addRow(['Planning Reels Studio']);
    ws.addRow(['N°', 'Titre', 'Date prévue', 'Statut']);
    ws.addRow([1, 'Fièvre : quand consulter', new Date(Date.UTC(2026, 11, 5)), 'Posté']);
    ws.addRow([2, 'Bronchiolite', '09/12/2026', 'À poster']);
    ws.addRow([3, '', null, '']);
    ws.addRow([4, 'Sommeil', '', 'À poster']);
    const file = path.join(dir, 'Planning Reels.xlsx');
    await wb.xlsx.writeFile(file);
    const rows = await importXlsx(file);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows[0], { n: 1, title: 'Fièvre : quand consulter', date: '2026-12-05', time: '18:00', status: 'Posté' });
    assert.equal(rows[1].date, '2026-12-09');
    assert.equal(rows[1].status, 'À poster'); // « À poster » ne doit pas être lu comme « Posté »
    assert.match(rows[2].date, /^\d{4}-\d{2}-\d{2}$/); // date manquante : créneau par défaut
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('GraphError : code 190 = token expiré', () => {
  assert.equal(new GraphError({ code: 190, message: 'x' }).isTokenExpired, true);
  assert.equal(new GraphError({ code: 100, message: 'media_not_found' }).isMediaUnavailable, true);
});

test('conseils : cadence faible signalée, tons valides', () => {
  const now = Date.now();
  const media = Array.from({ length: 4 }, (_, i) => ({ product: 'REELS', timestamp: new Date(now - i * 86400000).toISOString(), caption: `R${i}`, insights: { views: 1000 * (i + 1), reach: 800, saved: 2, shares: 1 } }));
  const a = buildAdvice({ media, totals: { reach: { value: 5000 } }, followerDelta: 2, days: 28 });
  assert.equal(a[0].tone, 'warn');
  assert.ok(a.every((x) => ['warn', 'ok', 'info'].includes(x.tone) && x.title && x.text));
});
