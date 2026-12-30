/* Applies the changes made on admin.html to the public pages: hidden projects, and added, edited or removed articles.
   The data comes from the assistant server (assistant/README.md). If it can't be reached, the pages show their built-in content. */
(function () {
  'use strict';
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = local ? 'http://localhost:8787' : 'https://novi-production-95e5da6d.up.railway.app';
  const CACHE = 'novifaro-site-updates';

  /* ---------- safe article HTML ---------- */
  const TAGS = new Set('P H2 H3 H4 UL OL LI STRONG B EM I U S A BLOCKQUOTE BR HR IMG FIGURE FIGCAPTION TABLE THEAD TBODY TR TH TD SECTION DIV DETAILS SUMMARY CODE PRE SPAN SUB SUP'.split(' '));
  const DROP = new Set('SCRIPT STYLE IFRAME OBJECT EMBED TEMPLATE NOSCRIPT SVG MATH FORM INPUT BUTTON TEXTAREA SELECT LINK META TITLE HEAD'.split(' '));
  const ATTRS = { '*': ['id', 'class', 'dir', 'lang'], A: ['href'], IMG: ['src', 'alt', 'width', 'height', 'loading', 'decoding', 'fetchpriority'], TH: ['scope', 'colspan', 'rowspan'], TD: ['colspan', 'rowspan'], DETAILS: ['open'], OL: ['start'] };
  const CLASSES = /^(sec|fig|fig--portrait|fig--hero|table-wrap|qa|lede)$/;
  const safeUrl = (v, img) => { const s = v.replace(/[\u0000-\u0020]+/g, ''); return !/^[a-z][a-z0-9+.-]*:/i.test(s) || (img ? /^https?:/i : /^(https?|mailto|tel):/i).test(s); };

  /** Returns a fragment holding only the tags and attributes an article may use. */
  function clean(html) {
    const body = new DOMParser().parseFromString(String(html || ''), 'text/html').body;
    (function walk(parent) {
      for (const node of [...parent.childNodes]) {
        if (node.nodeType === 3) continue;
        if (node.nodeType !== 1 || DROP.has(node.tagName.toUpperCase())) { node.remove(); continue; }
        walk(node);
        if (!TAGS.has(node.tagName)) { node.replaceWith(...node.childNodes); continue; }
        const keep = [...ATTRS['*'], ...(ATTRS[node.tagName] || [])];
        for (const { name, value } of [...node.attributes]) {
          if (!keep.includes(name) || ((name === 'href' || name === 'src') && !safeUrl(value, name === 'src'))) node.removeAttribute(name);
        }
        const classes = [...node.classList].filter((c) => CLASSES.test(c));
        if (classes.length) node.className = classes.join(' '); else node.removeAttribute('class');
        if (node.tagName === 'A' && /^https?:/i.test(node.getAttribute('href') || '') && new URL(node.href).hostname !== 'novifaro.ca') { node.target = '_blank'; node.rel = 'noopener noreferrer'; }
      }
    })(body);
    const out = document.createDocumentFragment();
    out.append(...[...body.childNodes].map((n) => document.importNode(n, true)));
    return out;
  }

  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const longDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  // Uploaded pictures have a full address; the site's own are relative to its root.
  const imageUrl = (src, prefix) => (/^https?:/.test(src) ? src : prefix + src);

  /** Fills an <article class="post"> with an article, keeping its breadcrumb and closing sections. */
  function renderArticle(post, a) {
    const crumbs = post.querySelector('.crumbs'), end = post.querySelector('.cta');
    const body = el('div', { className: 'sec post-body' }, clean(a.body));
    const toc = el('ol');
    body.querySelectorAll('h2').forEach((h, i) => {
      const holder = h.closest('section[id]') || h;
      if (!holder.id) holder.id = slugify(h.textContent) || `part-${i + 1}`;
      toc.append(el('li', {}, el('a', { href: `#${holder.id}` }, h.textContent)));
    });
    const parts = [];
    if (a.category) parts.push(el('p', { className: 'tag' }, a.category));
    parts.push(el('h1', {}, a.title), el('p', { className: 'meta' }, `By Novifaro · Published ${longDate(a.date)} · ${a.minutes} min read`));
    if (a.tldr) parts.push(el('aside', { className: 'tldr' }, el('h2', {}, 'Quick answer'), el('p', {}, a.tldr)));
    if (a.image && !a.builtIn) parts.push(el('figure', { className: 'fig fig--hero' }, el('img', { src: imageUrl(a.image, '../'), alt: '' })));
    // An opening paragraph and picture sit above the contents list.
    while (body.firstElementChild?.matches('.lede, .fig--hero')) { const n = body.firstElementChild; n.remove(); parts.push(n); }
    if (toc.children.length > 1) parts.push(el('nav', { className: 'toc', ariaLabel: 'Table of contents' }, el('h2', {}, 'In this article'), toc));
    parts.push(body);
    // Swapped in only once everything above has worked, so a bad article never leaves an empty page.
    while (crumbs.nextSibling && crumbs.nextSibling !== end) crumbs.nextSibling.remove();
    crumbs.lastElementChild.textContent = a.title;
    end.before(...parts);
    document.title = `${a.title} | Novifaro`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', a.description || a.title);
  }

  /* ---------- the latest changes ---------- */
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE)); } catch { /* storage blocked */ }
  const none = { hiddenProjects: [], removedArticles: [], articles: [] };
  const ready = fetch(`${API}/api/site`, { signal: AbortSignal.timeout(2500) })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((state) => { try { localStorage.setItem(CACHE, JSON.stringify(state)); } catch { /* storage blocked */ } return state; })
    .catch(() => cached || none);
  window.siteUpdates = { API, ready, clean, slugify, longDate, imageUrl };

  // Something known to have changed stays invisible until the current version arrives, so it doesn't flash.
  const hold = (node) => { if (node) { node.style.visibility = 'hidden'; ready.finally(() => { node.style.visibility = ''; }); } };
  const known = cached || none;

  /* ---------- pages ---------- */
  const list = document.getElementById('projectsList');
  if (list) {
    const idOf = (item) => new URL(item.querySelector('a').href).searchParams.get('project');
    if (known.hiddenProjects.length) hold(list);
    ready.then((s) => list.querySelectorAll('.project-item').forEach((item) => { if (s.hiddenProjects.includes(idOf(item))) item.remove(); }));
  }

  if (document.getElementById('projectContent')) {
    const id = new URLSearchParams(location.search).get('project') || '01';
    if (known.hiddenProjects.includes(id)) hold(document.getElementById('projectContent'));
    ready.then((s) => { if (s.hiddenProjects.includes(id)) location.replace('work.html'); });
  }

  const cards = document.querySelector('.cards');
  if (cards) {
    if (known.removedArticles.length || known.articles.length) hold(cards);
    ready.then((s) => {
      const card = (a) => {
        const link = el('a', { href: a.builtIn ? `blog/${a.slug}.html` : `blog/article.html?a=${a.slug}` });
        if (a.image) link.append(el('img', { className: 'card__img', src: imageUrl(a.image, ''), alt: '', loading: 'lazy', decoding: 'async' }));
        if (a.category) link.append(el('span', { className: 'tag' }, a.category));
        link.append(el('h2', {}, a.title), el('p', {}, a.description), el('span', { className: 'more' }, `${a.minutes} min read · ${longDate(a.date)} →`));
        const item = el('li', { className: 'card' }, link); item.dataset.date = a.date; return item;
      };
      cards.querySelectorAll('.card').forEach((item) => {
        const slug = /([^/]+)\.html$/.exec(item.querySelector('a').getAttribute('href'))[1];
        const edited = s.articles.find((a) => a.builtIn && a.slug === slug);
        const day = new Date(`${item.querySelector('.more').textContent.split('·')[1].replace('→', '').trim()} 12:00 UTC`);
        item.dataset.date = isNaN(day) ? '' : day.toISOString().slice(0, 10);
        if (s.removedArticles.includes(slug)) item.remove(); else if (edited) item.replaceWith(card(edited));
      });
      s.articles.filter((a) => !a.builtIn).forEach((a) => cards.append(card(a)));
      if (s.articles.length) cards.append(...[...cards.children].sort((a, b) => b.dataset.date.localeCompare(a.dataset.date)));
    });
  }

  const post = document.querySelector('article.post');
  if (post) {
    const isTemplate = /\/article(\.html)?$/.test(location.pathname);
    const slug = isTemplate ? new URLSearchParams(location.search).get('a') || '' : (/([^/]+?)(\.html)?$/.exec(location.pathname) || [])[1];
    if (known.removedArticles.includes(slug) || known.articles.some((a) => a.slug === slug)) hold(post);
    ready.then(async (s) => {
      if (!isTemplate && s.removedArticles.includes(slug)) return location.replace('../blog.html');
      post.querySelectorAll('.related li').forEach((li) => { if (s.removedArticles.includes(li.querySelector('a').getAttribute('href').replace('.html', ''))) li.remove(); });
      if (!isTemplate && !s.articles.some((a) => a.slug === slug)) return;
      try {
        const res = await fetch(`${API}/api/articles/${encodeURIComponent(slug)}`);
        if (!res.ok) throw new Error(res.status);
        renderArticle(post, await res.json());
        if (isTemplate) document.querySelector('link[rel="canonical"]').href = `https://novifaro.ca/blog/article.html?a=${slug}`;
        if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
      } catch {
        if (isTemplate) { post.querySelector('h1').textContent = 'We couldn’t open this article'; post.querySelector('.lede').textContent = 'It may have been removed. You can find our other articles on the blog page.'; }
      }
    });
  }
})();
