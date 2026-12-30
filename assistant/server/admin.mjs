// The admin page's API and the public read-only state the site's pages load.
import fs from 'node:fs';
import path from 'node:path';
import { isAdmin, login } from './auth.mjs';
import * as store from './store.mjs';

const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };

/** Handles the request and returns true, or returns false if the path belongs to someone else. */
export async function handle(req, res, { pathname, json, readJson, ip }) {
  const route = `${req.method} ${pathname}`;

  if (route === 'GET /api/site') { res.setHeader('Cache-Control', 'no-cache'); json(200, store.publicState()); return true; }
  if (req.method === 'GET' && pathname.startsWith('/api/articles/')) {
    const a = store.publicArticle(pathname.slice(14));
    res.setHeader('Cache-Control', 'no-cache'); json(a ? 200 : 404, a || { error: 'not_found' }); return true;
  }
  if (req.method === 'GET' && pathname.startsWith('/media/')) {
    const m = /^\/media\/([a-f0-9]{24}\.(webp|jpg|png))$/.exec(pathname), file = m && path.join(store.MEDIA, m[1]);
    if (!file || !fs.existsSync(file)) { json(404, { error: 'not_found' }); return true; }
    res.writeHead(200, { 'Content-Type': TYPES[m[2]], 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    fs.createReadStream(file).pipe(res); return true;
  }

  if (!pathname.startsWith('/api/admin/')) return false;
  res.setHeader('Cache-Control', 'no-store');
  if (route === 'POST /api/admin/login') {
    const r = await login((await readJson(req, 2000))?.password, ip);
    json(r.token ? 200 : { off: 503, wait: 429, wrong: 401 }[r.error], r); return true;
  }
  if (!isAdmin(req)) { json(401, { error: 'signed_out' }); return true; }

  const ok = (found = true) => json(found ? 200 : 404, found ? { ok: true } : { error: 'That item no longer exists.' });
  const [, , , area, id, extra] = pathname.split('/');
  try {
    if (route === 'GET /api/admin/state') json(200, store.adminState());
    else if (route === 'GET /api/admin/messages') json(200, store.messages());
    else if (route === 'POST /api/admin/images') json(200, { name: store.putImage((await readJson(req, 8_000_000)).data) });
    else if (area === 'projects' && id && req.method === 'PUT') { store.setProject(id, !!(await readJson(req)).hidden); ok(); }
    else if (area === 'articles' && id && extra === 'removed' && req.method === 'PUT') { store.setRemoved(id, !!(await readJson(req)).removed); ok(); }
    else if (area === 'articles' && id && !extra && req.method === 'GET') { const a = store.article(id); json(a ? 200 : 404, a || { error: 'That article no longer exists.' }); }
    else if (area === 'articles' && id && !extra && req.method === 'PUT') json(200, store.putArticle(id, await readJson(req, 1_000_000)));
    else if (area === 'articles' && id && !extra && req.method === 'DELETE') ok(store.deleteArticle(id));
    else if (['inbox', 'conversations'].includes(area) && id && req.method === 'PUT') ok(store.setDone(area, id, (await readJson(req)).done));
    else if (['inbox', 'conversations'].includes(area) && id && req.method === 'DELETE') ok(store.removeEntry(area, id));
    else json(404, { error: 'not_found' });
  } catch (err) {
    if (!(err instanceof store.Invalid)) throw err;
    json(400, { error: err.message });
  }
  return true;
}
