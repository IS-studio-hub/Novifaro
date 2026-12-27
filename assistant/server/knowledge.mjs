// Hybrid retrieval over server/knowledge.json: embeddings for meaning, BM25 for names and exact terms.
import fs from 'node:fs';
import { EMBEDDING, unpack } from './embedding.mjs';

const data = JSON.parse(fs.readFileSync(new URL('./knowledge.json', import.meta.url), 'utf8'));
export const { pages, projects, chunks } = data;

const STOP = new Set('a an and are as at be but by can could do does for from had has have how i if in into is it its me my no not of on or our out so some that the their them there they this to up us was we were what when where which who why will with would you your about tell please want need like get novifaro'.split(' '));
const SYNONYMS = {
  bot: ['assistant', 'ai'], chatbot: ['assistant', 'ai'], agent: ['assistant', 'ai'], shop: ['store', 'ecommerce'], ecommerce: ['shop', 'store'],
  google: ['seo', 'search'], rank: ['seo'], ads: ['advertising', 'paid'], price: ['cost', 'quote'], cost: ['price'], phone: ['contact', 'call'],
  email: ['contact'], address: ['location', 'toronto'], app: ['product', 'website'], site: ['website'], automate: ['automation'], leads: ['customers', 'lead'],
  game: ['unreal', 'arbitrium'], restaurant: ['local'], property: ['estate'], plumber: ['sewer', 'plumbing'], chatgpt: ['geo', 'generative'],
};
const stem = (w) => w.replace(/(?:'s)$/, '').replace(/(ations?|ings?|ers?|ies|ed|es|s|y|e)$/, (m, _, off) => (off >= 3 ? '' : m));
const words = (s) => s.toLowerCase().normalize('NFKD').replace(/&/g, ' ').match(/[\p{L}\p{N}]+/gu) || [];
const tokens = (s) => words(s).filter((w) => !STOP.has(w)).map(stem);

const docs = chunks.map((c) => {
  const tf = new Map();
  const count = (text, weight) => tokens(text).forEach((t) => tf.set(t, (tf.get(t) || 0) + weight));
  count(c.text, 1); count(c.heading, 2.5); count(c.title, 2);
  return { tf, len: tokens(c.text).length };
});
const avg = docs.reduce((n, d) => n + d.len, 0) / docs.length;
const df = new Map();
docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));

const vectors = chunks.map((c) => (c.vector ? unpack(c.vector) : null));
const MIN_KEYWORD = 2.5, MIN_MEANING = 0.27;

function byKeyword(query) {
  const q = new Map();
  for (const w of words(query)) {
    if (STOP.has(w)) continue;
    q.set(stem(w), 1);
    for (const s of SYNONYMS[w] || SYNONYMS[w.replace(/s$/, '')] || []) if (!q.has(stem(s))) q.set(stem(s), 0.45);
  }
  return docs.map((d) => {
    let score = 0;
    q.forEach((weight, t) => {
      const f = d.tf.get(t); if (!f) return;
      const idf = Math.log(1 + (docs.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
      score += weight * idf * (f * 2.3) / (f + 1.3 * (0.35 + 0.65 * d.len / avg));
    });
    return score;
  });
}

async function byMeaning(query, client) {
  if (!client) return null;
  try {
    const { data } = await client.embeddings.create({ ...EMBEDDING, input: query.slice(0, 2000) }, { timeout: 4000, maxRetries: 1 });
    const q = data[0].embedding;
    return vectors.map((v) => (v ? v.reduce((n, x, i) => n + x * q[i], 0) : 0));
  } catch (err) {
    console.error('Embedding failed, using keywords only:', err?.status ?? err?.name);
    return null;
  }
}

/** Best chunks for a query. Works on keywords alone if no client is given or embeddings fail. */
export async function search(query, { limit = 6, client } = {}) {
  const keyword = byKeyword(query), meaning = await byMeaning(query, client);
  const rank = (scores, min) => new Map(scores.map((s, i) => [i, s]).filter(([, s]) => s >= min).sort((a, b) => b[1] - a[1]).map(([i], r) => [i, r]));
  const kr = rank(keyword, MIN_KEYWORD), mr = meaning ? rank(meaning, MIN_MEANING) : new Map();
  const perPage = new Map(), policy = /privacy|polic(y|ies)|personal (data|information)|cookies/i.test(query);
  return [...new Set([...kr.keys(), ...mr.keys()])].map((i) => {
    let score = (kr.has(i) ? 0.8 / (12 + kr.get(i)) : 0) + (mr.has(i) ? 1 / (12 + mr.get(i)) : 0);
    if (chunks[i].kind === 'policy' && !policy) score *= 0.3;
    return { score, chunk: chunks[i] };
  }).sort((a, b) => b.score - a.score)
    .filter((r) => { const n = (perPage.get(r.chunk.url) || 0) + 1; perPage.set(r.chunk.url, n); return n <= 3; })
    .slice(0, limit);
}

export const format = (results) => results.map(({ chunk: c }) => `[${c.title}${c.heading ? ` > ${c.heading}` : ''}]\nURL: ${c.url}\n${c.text}`).join('\n\n');
