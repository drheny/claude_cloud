export const TZ = 'Africa/Tunis';

const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Date du jour à Tunis, "YYYY-MM-DD". */
export function tunisToday(now = new Date()) {
  return ymdFmt.format(now);
}

export function addDays(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a, b) {
  return Math.round((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / 86400000);
}

/** 0 = dimanche … 6 = samedi */
export function weekday(ymd) {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

/** Découpe [start, end] en fenêtres de max `size` jours (l'API limite les plages). */
export function windows(start, end, size = 30) {
  const out = [];
  let s = start;
  while (diffDays(end, s) > 0) {
    const e = addDays(s, size);
    out.push([s, diffDays(e, end) > 0 ? end : e]);
    s = e;
  }
  return out;
}

/** Date UTC d'une valeur quotidienne de l'API (end_time = fin de la journée). */
export function dayOfEndTime(endTime) {
  return new Date(new Date(endTime).getTime() - 86400000).toISOString().slice(0, 10);
}

export function limiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}
