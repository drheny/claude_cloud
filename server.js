// Serveur local (127.0.0.1) : sert l'interface et expose une API JSON en lecture seule
// vers Instagram. Le token ne quitte jamais le serveur.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv, ROOT, scrub } from './lib/env.js';
loadEnv();
const { getDashboard } = await import('./lib/instagram.js');
const { demoDashboard } = await import('./lib/demo.js');
const { loadPlanning, savePlanning, reimportPlanning } = await import('./lib/planning.js');
const { clearCache } = await import('./lib/cache.js');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

// Anti DNS-rebinding : on n'accepte que les requêtes adressées à localhost.
const hostOk = (req) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '');

async function readJson(req, limit = 200_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('Corps trop volumineux'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

const server = http.createServer(async (req, res) => {
  try {
    if (!hostOk(req)) return send(res, 403, { error: 'Hôte refusé' });
    const url = new URL(req.url, `http://${HOST}`);

    if (url.pathname === '/api/dashboard' && req.method === 'GET') {
      const days = [7, 28, 90].includes(+url.searchParams.get('days')) ? +url.searchParams.get('days') : 28;
      const force = url.searchParams.get('refresh') === '1';
      if (force) clearCache();
      if (process.env.DEMO === '1') return send(res, 200, demoDashboard(days));
      return send(res, 200, await getDashboard(days, { force }));
    }
    if (url.pathname === '/api/planning') {
      if (req.method === 'GET') return send(res, 200, await loadPlanning());
      if (req.method === 'PUT') {
        // mêmes-origine uniquement : le navigateur envoie Origin sur les PUT cross-site
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Origine refusée' });
        const body = await readJson(req);
        return send(res, 200, { rows: await savePlanning(body.rows) });
      }
    }
    if (url.pathname === '/api/planning/reimport' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Origine refusée' });
      return send(res, 200, await reimportPlanning());
    }

    if (req.method !== 'GET') return send(res, 405, { error: 'Méthode non autorisée' });
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const file = path.join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Interdit' });
    try {
      send(res, 200, await readFile(file), TYPES[path.extname(file)] || 'application/octet-stream');
    } catch { send(res, 404, { error: 'Introuvable' }); }
  } catch (e) {
    console.error('[erreur]', scrub(e.message));
    send(res, 400, { error: scrub(e.message) });
  }
});

server.listen(PORT, HOST, () => {
  const mode = process.env.DEMO === '1' ? ' (MODE DÉMO : données fictives)' : '';
  console.log(`Dashboard Instagram sur http://localhost:${PORT}${mode}`);
});
