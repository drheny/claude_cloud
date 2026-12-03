// Planning Reels Studio : 20 Reels, publication mardi/samedi à 18h (Africa/Tunis).
// Source : data/planning.json (modifiable depuis l'interface) ; import initial depuis
// "Planning Reels.xlsx" s'il est présent ; sinon calendrier par défaut à renseigner.
import { readFile, writeFile, mkdir, rename, access } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.js';
import { tunisToday, addDays, weekday } from './dates.js';

const DATA_DIR = path.join(ROOT, 'data');
const JSON_FILE = path.join(DATA_DIR, 'planning.json');
export const STATUSES = ['À poster', 'Posté'];

const xlsxCandidates = () => [
  process.env.PLANNING_XLSX,
  path.join(DATA_DIR, 'Planning Reels.xlsx'),
  path.join(ROOT, 'Planning Reels.xlsx'),
].filter(Boolean);

async function findXlsx() {
  for (const f of xlsxCandidates()) {
    try { await access(f); return f; } catch { /* suivant */ }
  }
  return null;
}

/** Prochains créneaux mardi (2) / samedi (6) à partir d'aujourd'hui. */
export function nextSlots(count, from = tunisToday()) {
  const out = [];
  for (let d = from; out.length < count; d = addDays(d, 1)) if ([2, 6].includes(weekday(d))) out.push(d);
  return out;
}

export function defaultRows(count = 20, from) {
  return nextSlots(count, from).map((date, i) => ({ n: i + 1, title: `Reel ${i + 1} : titre à renseigner`, date, time: '18:00', status: 'À poster' }));
}

function sanitize(rows) {
  if (!Array.isArray(rows) || rows.length > 100) throw new Error('Planning invalide');
  return rows.map((r, i) => ({
    n: Number.isFinite(+r.n) && +r.n > 0 ? Math.floor(+r.n) : i + 1,
    title: String(r.title ?? '').slice(0, 200),
    date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '',
    time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : '18:00',
    status: STATUSES.includes(r.status) ? r.status : 'À poster',
  }));
}

function parseDate(v, fallback) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10); // cellules date-only : UTC
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : tunisToday().slice(0, 4);
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return fallback;
}

export async function importXlsx(file) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('Classeur vide');
  const text = (c) => (c?.value && typeof c.value === 'object' && 'richText' in c.value ? c.value.richText.map((t) => t.text).join('') : c?.value instanceof Date ? c.value : c?.text ?? c?.value ?? '');
  let header = null;
  ws.eachRow({ includeEmpty: false }, (row, rn) => {
    if (header || rn > 15) return;
    const cols = {};
    row.eachCell((cell, cn) => {
      const t = String(text(cell)).trim();
      if (/^n[°o]?$|^num/i.test(t)) cols.n = cn;
      else if (/titre|title|sujet|th[eè]me/i.test(t)) cols.title ??= cn;
      else if (/date/i.test(t)) cols.date ??= cn;
      else if (/statut|status|[ée]tat/i.test(t)) cols.status ??= cn;
    });
    if (cols.title) header = { rn, cols };
  });
  if (!header) throw new Error('Colonne « Titre » introuvable dans la première feuille');
  const slots = nextSlots(60);
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, rn) => {
    if (rn <= header.rn) return;
    const title = String(text(row.getCell(header.cols.title))).trim();
    if (!title) return;
    const st = header.cols.status ? String(text(row.getCell(header.cols.status))).trim() : '';
    const done = /^(post[ée]|publi[ée]|fait|ok|✓|✅)/i.test(st);
    rows.push({
      n: header.cols.n ? +text(row.getCell(header.cols.n)) || rows.length + 1 : rows.length + 1,
      title, date: header.cols.date ? parseDate(text(row.getCell(header.cols.date)), slots[rows.length]) : slots[rows.length],
      time: '18:00', status: done ? 'Posté' : 'À poster',
    });
  });
  if (!rows.length) throw new Error('Aucune ligne de Reel trouvée');
  return sanitize(rows);
}

async function save(rows) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${JSON_FILE}.tmp`;
  await writeFile(tmp, JSON.stringify(rows, null, 2));
  await rename(tmp, JSON_FILE);
}

export async function loadPlanning() {
  const xlsx = await findXlsx();
  try {
    return { rows: sanitize(JSON.parse(await readFile(JSON_FILE, 'utf8'))), source: 'json', xlsxFound: !!xlsx };
  } catch { /* pas encore de planning enregistré */ }
  if (xlsx) {
    try {
      const rows = await importXlsx(xlsx);
      await save(rows);
      return { rows, source: 'xlsx', xlsxFound: true };
    } catch (e) {
      return { rows: defaultRows(), source: 'default', xlsxFound: true, warning: `Import .xlsx impossible : ${e.message}` };
    }
  }
  return { rows: defaultRows(), source: 'default', xlsxFound: false };
}

export async function savePlanning(rows) {
  const clean = sanitize(rows);
  await save(clean);
  return clean;
}

export async function reimportPlanning() {
  const xlsx = await findXlsx();
  if (!xlsx) throw new Error('Aucun fichier « Planning Reels.xlsx » trouvé');
  const rows = await importXlsx(xlsx);
  await save(rows);
  return { rows, source: 'xlsx', xlsxFound: true };
}
