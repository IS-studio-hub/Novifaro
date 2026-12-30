// Index the whole Novifaro site into server/knowledge.json.
//   npm run knowledge      (run it after changing any page or article; needs OPENAI_API_KEY)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import { parse } from 'node-html-parser';
import { EMBEDDING, pack } from '../server/embedding.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = 'https://novifaro.ca/';
const OUT = path.join(ROOT, 'assistant/server/knowledge.json');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const clean = (s) => s.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'")
  .replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/\s+/g, ' ').trim();

const chunks = [], pages = [];
const MAX = 1100;
function add({ url, title, kind, heading = '', text }) {
  text = clean(text).replace(/ ([.,!?])(?=\s|$)/g, '$1').replace(/ Explore\.$/, '');
  if (text.length < 40) return;
const sentences = text.split(/(?<=[.!?]["”']?)\s+/);
  let buf = '';
  const flush = () => { if (buf.trim()) chunks.push({ id: chunks.length + 1, url, title, kind, heading, text: buf.trim() }); buf = ''; };
  for (const s of sentences) { if (buf && buf.length + s.length > MAX) flush(); buf += (buf ? ' ' : '') + s; }
  flush();
}
const meta = (doc, name) => doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content') || '';
const titleOf = (doc) => clean(doc.querySelector('title')?.innerHTML || '');
// Structured data carries the services list and FAQs in their cleanest form.
const jsonLd = (doc) => doc.querySelectorAll('script[type="application/ld+json"]').flatMap((s) => {
  const d = JSON.parse(s.innerHTML); return d['@graph'] || (Array.isArray(d) ? d : [d]);
});
function readable(root) {
  root.querySelectorAll('script,style,svg,nav,noscript,[aria-hidden="true"],.skip,.skip-link,.site-header,.site-footer').forEach((n) => n.remove());
  return root;
}
/** Split a container into heading + body sections. */
function sections(root) {
  const out = []; let cur = { heading: '', text: '' };
  const walk = (n) => {
    if (n.nodeType === 3) { cur.text += n.rawText; return; }
    if (/^H[1-4]$/.test(n.tagName || '')) { out.push(cur); cur = { heading: clean(n.innerHTML), text: '' }; return; }
    const tag = n.tagName || '';
    n.childNodes.forEach(walk);
    if (/^(P|LI|TR|TD|TH|DIV|FIGCAPTION|SUMMARY|A)$/.test(tag)) cur.text += /[.!?:]\s*$/.test(cur.text) ? ' ' : (tag === 'P' || tag === 'LI' || tag === 'TR' ? '. ' : ' ');
  };
  walk(root); out.push(cur);
  return out.map((s) => ({ ...s, text: clean(s.text).replace(/(\s*\.){2,}/g, '.') })).filter((s) => s.text.length > 30);
}

// 1. Company facts, from the About page's structured data
{
  const org = jsonLd(parse(read('About.html'))).find((d) => d.mainEntity).mainEntity;
  add({ url: `${SITE}contact.html`, title: 'Contact Novifaro', kind: 'contact', heading: 'Contact details and location',
    text: `Contact Novifaro by email at ${org.email}, by phone at ${org.telephone}, or through the contact page. Location: ${org.address.addressLocality}, ${org.address.addressRegion}, Canada. Areas served: ${org.areaServed.map((a) => a.name).join(' and ')}. Social profiles: ${org.sameAs.join(' and ')}.` });
  add({ url: `${SITE}About.html`, title: 'About Novifaro', kind: 'about', heading: 'Who Novifaro is', text: `${org.description} Areas of expertise: ${org.knowsAbout.join(', ')}. Slogan: ${org.slogan}` });
  for (const o of org.hasOfferCatalog.itemListElement) add({ url: `${SITE}About.html`, title: 'Novifaro services', kind: 'service', heading: o.itemOffered.name, text: `Service offered by Novifaro: ${o.itemOffered.name}. ${o.itemOffered.description}` });
}

// 2. Main pages, and the privacy policy of each portfolio site
const policies = fs.readdirSync(ROOT).filter((f) => /^privacy-.+\.html$/.test(f)).sort().map((f) => [f, 'policy']);
for (const [file, kind] of [['index.html', 'home'], ['About.html', 'about'], ['work.html', 'work'], ['contact.html', 'contact'], ...policies]) {
  const doc = parse(read(file)); const url = SITE + (file === 'index.html' ? '' : file); const title = titleOf(doc);
  pages.push({ url, title, kind, summary: meta(doc, 'description') });
  add({ url, title, kind, heading: 'Page summary', text: meta(doc, 'description') });
  const options = doc.querySelectorAll('#interest option').map((o) => clean(o.innerHTML)).filter((t) => t && t !== 'Select a focus');
  if (options.length) add({ url, title, kind, heading: 'Topics on the contact form', text: `Visitors can choose from these topics on the contact form: ${options.join(', ')}.` });
  for (const s of sections(readable(doc.querySelector('main') || doc.querySelector('body')))) add({ url, title, kind, ...s });
}

// 3. Articles, including one per project. "Studio build" notes come from here.
const articles = fs.readdirSync(path.join(ROOT, 'blog')).filter((f) => f.endsWith('.html') && f !== 'article.html').sort();
const unofficial = new Set(), articleFor = {};
for (const f of articles) {
  const html = read(`blog/${f}`); const doc = parse(html); const url = `${SITE}blog/${f}`; const title = titleOf(doc);
  const num = html.match(/project\.html\?project=(\d+)/)?.[1];
  if (num && !articleFor[num]) { articleFor[num] = url; if (/not the brand('|&#x27;)s official website/.test(html)) unofficial.add(num); }
  pages.push({ url, title, kind: num ? 'project-article' : 'article', summary: meta(doc, 'description') });
  const body = readable(doc.querySelector('main'));
  body.querySelectorAll('.crumbs,.toc,.cta,.related,.meta').forEach((n) => n.remove());
  for (const s of sections(body)) add({ url, title, kind: num ? 'project' : 'article', ...s });
}
{
  const doc = parse(read('blog.html'));
  pages.push({ url: `${SITE}blog.html`, title: titleOf(doc), kind: 'blog', summary: meta(doc, 'description') });
  add({ url: `${SITE}blog.html`, title: titleOf(doc), kind: 'blog', heading: 'Blog overview', text: meta(doc, 'description') });
}

// 4. Project pages. Their copy lives in a JS object.
const src = read('project.html'); const at = src.indexOf('const projects = {');
let i = src.indexOf('{', at), depth = 0, end = i, quote = '';
for (; end < src.length; end++) {
  const c = src[end];
  if (quote) { if (c === '\\') end++; else if (c === quote) quote = ''; continue; }
  if (c === "'" || c === '"' || c === '`') quote = c; else if (c === '{') depth++; else if (c === '}' && !--depth) break;
}
const projects = vm.runInNewContext(`(${src.slice(i, end + 1)})`, {});
const catalogue = [];
for (const p of Object.values(projects)) {
  const url = `${SITE}project.html?project=${p.number}`; const title = `${p.name} project page`; const own = unofficial.has(p.number);
  const base = { url, title, kind: 'project' };
  pages.push({ url, title, kind: 'project', summary: p.tagline });
  catalogue.push({ name: p.name, url, live: p.liveSiteUrl || '', article: articleFor[p.number] || '', showcase: own });
  const status = own ? `${p.name} is a studio showcase build by Novifaro. It is not the brand's official website and the brand is not a confirmed client.` : '';
  if (p.liveSiteUrl) add({ ...base, heading: `${p.name}: overview`, text: `${status} ${p.tagline}. ${own ? '' : p.description} Live build: ${p.liveSiteUrl}` });
  else add({ ...base, heading: `${p.name}: overview`, text: `${status} ${p.tagline}. ${own ? '' : p.description}` });
  // For showcase builds the page is written as a client story (briefs, results, partnerships) that the
  // articles contradict, so only the parts describing what was built are indexed.
  const parts = own ? [p.assets] : [p.howItStarted, p.process, p.assets, p.finalResult];
  if (!own) add({ ...base, heading: `${p.name}: about the business`, text: p.businessDescription || '' });
  for (const part of parts.filter(Boolean)) add({ ...base, heading: `${p.name}: ${part.title === "How it's start" ? 'how it started' : part.title.toLowerCase()}`,
    text: `${own ? status : part.description} ${part.content.filter((t) => !/metric|benchmark|partnership|outperform/i.test(t)).join(' ')}` });
}

// 5. Embeddings, so questions match by meaning and across languages
const client = new OpenAI();
for (let n = 0; n < chunks.length; n += 100) {
  const batch = chunks.slice(n, n + 100);
  const { data } = await client.embeddings.create({ ...EMBEDDING, input: batch.map((c) => `${c.title}\n${c.heading}\n${c.text}`) });
  data.forEach((d) => { batch[d.index].vector = pack(d.embedding); });
}

fs.writeFileSync(OUT, JSON.stringify({ builtAt: new Date().toISOString().slice(0, 10), pages, projects: catalogue, chunks }, null, 1));
console.log(`${chunks.length} chunks from ${pages.length} pages, ${Math.round(fs.statSync(OUT).size / 1024)} KB; showcase builds: ${[...unofficial].join(', ')}`);
