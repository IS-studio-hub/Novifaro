// Everything the admin page manages, kept in one JSON file. On Railway DATA_DIR must be a mounted volume,
// otherwise the data is lost on every deploy.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || fileURLToPath(new URL('../data', import.meta.url));
const FILE = path.join(DIR, 'store.json');
export const MEDIA = path.join(DIR, 'media');
// Bounds the file if someone floods the chat. Oldest entries go first.
const MAX = { inbox: 5000, conversations: 1500 };

if (process.env.RAILWAY_ENVIRONMENT && !process.env.RAILWAY_VOLUME_MOUNT_PATH) console.error('No volume attached: admin changes and messages will be lost on the next deploy.');
fs.mkdirSync(MEDIA, { recursive: true });
const empty = { hiddenProjects: [], removedArticles: [], articles: {}, inbox: [], conversations: [] };
// A damaged file must stop the server rather than be silently replaced by an empty one.
const db = { ...empty, ...(fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}) };

function save() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
}

export class Invalid extends Error {}
const now = () => new Date().toISOString();
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const toggle = (list, value, on) => { const s = new Set(list); if (on) s.add(value); else s.delete(value); return [...s].sort(); };

/* ---------- site ---------- */
const summary = ({ body, tldr, ...rest }) => rest;
export const publicState = () => ({
  hiddenProjects: db.hiddenProjects,
  removedArticles: db.removedArticles,
  articles: Object.values(db.articles).filter((a) => a.status === 'published').map(summary),
});
export const publicArticle = (slug) => { const a = article(slug); return a?.status === 'published' ? a : null; };
export const isHiddenProject = (id) => db.hiddenProjects.includes(id);
export const isRemovedArticle = (slug) => db.removedArticles.includes(slug);
export const adminState = () => ({ hiddenProjects: db.hiddenProjects, removedArticles: db.removedArticles, articles: Object.values(db.articles).map(summary) });

export function setProject(id, hidden) {
  if (!/^\d{2,3}$/.test(id)) throw new Invalid('Unknown project.');
  db.hiddenProjects = toggle(db.hiddenProjects, id, hidden); save();
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const checkSlug = (slug) => { if (typeof slug !== 'string' || slug.length > 100 || !SLUG.test(slug) || slug === 'article') throw new Invalid('The article address may only use lowercase letters, numbers and dashes.'); };
export const article = (slug) => (Object.hasOwn(db.articles, slug) ? db.articles[slug] : null);

/** builtIn: the article also exists as a page file, and this entry overrides it. */
export function putArticle(slug, input) {
  checkSlug(slug);
  const image = text(input.image, 500);
  if (image && !/^(https:\/\/|http:\/\/localhost|Assets\/)/.test(image)) throw new Invalid('The image must be an https address.');
  const a = {
    slug, builtIn: !!input.builtIn, status: input.status === 'draft' ? 'draft' : 'published',
    title: text(input.title, 200), category: text(input.category, 60), description: text(input.description, 400),
    date: /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : now().slice(0, 10), image,
    minutes: Math.min(120, Math.max(1, Math.round(Number(input.minutes)) || 1)),
    tldr: text(input.tldr, 2000), body: text(input.body, 400_000), updatedAt: now(),
  };
  if (!a.title) throw new Invalid('Add a title.');
  if (!a.body) throw new Invalid('Write the article text first.');
  if (input.create && article(slug)) throw new Invalid('Another article already uses this address.');
  db.articles[slug] = a; save();
  return a;
}
export function deleteArticle(slug) { if (!article(slug)) return false; delete db.articles[slug]; save(); return true; }
export function setRemoved(slug, removed) { checkSlug(slug); db.removedArticles = toggle(db.removedArticles, slug, removed); save(); }

const IMAGE = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
export function putImage(dataUrl) {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Invalid('Use a JPG, PNG or WebP image.');
  const bytes = Buffer.from(m[2], 'base64');
  const name = `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24)}.${IMAGE[m[1]]}`;
  fs.writeFileSync(path.join(MEDIA, name), bytes);
  return name;
}

/* ---------- messages from Novi ---------- */
/** kind: quote | order | meeting | callback | support | other */
export function addInbox(kind, fields, conversation) {
  const entry = { id: crypto.randomUUID(), at: now(), kind, done: false, conversation: conversation || null, fields };
  db.inbox.unshift(entry); db.inbox.length = Math.min(db.inbox.length, MAX.inbox); save();
  return entry;
}
export function saveConversation(id, page, messages) {
  if (!id) return;
  const i = db.conversations.findIndex((c) => c.id === id);
  const old = i >= 0 ? db.conversations.splice(i, 1)[0] : { id, startedAt: now(), page: page || '', done: false, messages: [] };
  // The browser sends only the latest turns, so never let a shorter history replace a longer one.
  const next = messages.length > old.messages.length ? messages : [...old.messages, ...messages.slice(-2)].slice(-200);
  db.conversations.unshift({ ...old, at: now(), done: false, messages: next });
  db.conversations.length = Math.min(db.conversations.length, MAX.conversations); save();
}
const LISTS = { inbox: 'inbox', conversations: 'conversations' };
export const messages = () => ({ inbox: db.inbox, conversations: db.conversations });
export function setDone(list, id, done) { const e = db[LISTS[list]]?.find((x) => x.id === id); if (!e) return false; e.done = !!done; save(); return true; }
export function removeEntry(list, id) {
  const key = LISTS[list], i = key ? db[key].findIndex((x) => x.id === id) : -1;
  if (i < 0) return false;
  db[key].splice(i, 1); save(); return true;
}
