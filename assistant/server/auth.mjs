// One admin, one password. Only a scrypt hash of it is configured (ADMIN_PASSWORD_HASH); see scripts/hash-password.mjs.
import crypto from 'node:crypto';

const HOURS = 12, WINDOW = 15 * 60_000, PER_VISITOR = 5, OVERALL = 60;
const KEY = crypto.randomBytes(32); // sessions end when the server restarts
const hashOf = () => process.env.ADMIN_PASSWORD_HASH || '';

export const derive = (password, salt) => new Promise((ok, fail) => crypto.scrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fail(e) : ok(k))));
export async function hashPassword(password) { const salt = crypto.randomBytes(16); return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`; }

async function matches(password) {
  const [salt, hash] = hashOf().split(':');
  if (!salt || hash?.length !== 64) return false;
  return crypto.timingSafeEqual(await derive(password, Buffer.from(salt, 'hex')), Buffer.from(hash, 'hex'));
}

const failures = new Map(); let overall = [];
const recent = (list = []) => list.filter((t) => Date.now() - t < WINDOW);

const sign = (payload) => crypto.createHmac('sha256', KEY).update(payload).digest('base64url');

/** Returns { token }, or { error: 'off' | 'wait' | 'wrong' }. */
export async function login(password, ip) {
  if (!hashOf()) return { error: 'off' };
  const mine = recent(failures.get(ip)); overall = recent(overall);
  if (mine.length >= PER_VISITOR || overall.length >= OVERALL) return { error: 'wait' };
  // Counted before the slow check, so parallel guesses cannot slip past the limit.
  const at = Date.now(); mine.push(at); overall.push(at); failures.set(ip, mine);
  if (failures.size > 5000) failures.delete(failures.keys().next().value);
  if (typeof password !== 'string' || password.length > 200 || !(await matches(password))) return { error: 'wrong' };
  failures.delete(ip); overall.pop();
  const payload = String(Date.now() + HOURS * 3600_000);
  return { token: `${payload}.${sign(payload)}` };
}

export function isAdmin(req) {
  const [payload, mac] = (/^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '').split('.');
  if (!payload || !mac) return false;
  const a = Buffer.from(mac), b = Buffer.from(sign(payload));
  return a.length === b.length && crypto.timingSafeEqual(a, b) && Number(payload) > Date.now();
}
