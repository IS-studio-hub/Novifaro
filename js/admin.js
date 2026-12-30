/* admin.html: log in, then manage projects, articles and everything Novi collects.
   Every action is checked by the assistant server; this page holds no secrets. */
(function () {
  'use strict';
  const { API, clean, slugify, longDate, imageUrl } = window.siteUpdates;
  const $ = (s, root = document) => root.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false)); return n; };
  const TOKEN = 'novifaro-admin';
  let token = null; try { token = sessionStorage.getItem(TOKEN); } catch { /* storage blocked */ }

  /* ---------- basics ---------- */
  async function api(method, path, body) {
    let res;
    try {
      res = await fetch(`${API}/api/admin/${path}`, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    } catch { throw new Error(navigator.onLine ? 'The server can’t be reached right now. Try again in a minute.' : 'You appear to be offline.'); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== 'login') { signedOut('You were logged out. Log in again to continue.'); throw new Error('Logged out.'); }
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
    return data;
  }
  let toastTimer;
  function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4000); }
  /** Runs an action from a button: no double clicks, and errors are shown. */
  const act = (fn) => async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await fn(e); } catch (err) { toast(err.message); } finally { b.disabled = false; }
  };
  const button = (label, fn, cls = '') => el('button', { type: 'button', className: `b ${cls}`, onclick: act(fn) }, label);
  function confirmed(title, text, yes) {
    const d = $('#ask'); $('h2', d).textContent = title; $('p', d).textContent = text; $('[value=yes]', d).textContent = yes;
    d.returnValue = 'no'; d.showModal();
    return new Promise((done) => d.addEventListener('close', () => done(d.returnValue === 'yes'), { once: true }));
  }
  const when = (iso) => new Date(iso).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' });

  /* ---------- log in ---------- */
  function signedOut(message = '') {
    token = null; try { sessionStorage.removeItem(TOKEN); } catch { /* storage blocked */ }
    // An unsaved article stays in the page, so logging in again brings it back.
    $('#panel').hidden = true; $('#login').hidden = false; $('#loginError').textContent = message; $('#password').value = ''; $('#password').focus();
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('#loginForm button'), error = $('#loginError'); b.disabled = true; error.textContent = '';
    try {
      token = (await api('POST', 'login', { password: $('#password').value })).token;
      try { sessionStorage.setItem(TOKEN, token); } catch { /* storage blocked: stays signed in until the page closes */ }
      $('#password').value = ''; await start();
    } catch (err) {
      error.textContent = { 401: 'That password is not right.', 429: 'Too many attempts. Wait 15 minutes, then try again.', 503: 'The admin password has not been set on the server yet.' }[err.status] || err.message;
    }
    b.disabled = false;
  });
  $('#logout').addEventListener('click', async () => { if (await leaveEditor()) { closeEditor(); signedOut(); } });

  /* ---------- tabs ---------- */
  const tabs = [...document.querySelectorAll('[role=tab]')];
  function show(name) {
    tabs.forEach((t) => { const on = t.id === `tab-${name}`; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $(`#${t.getAttribute('aria-controls')}`).hidden = !on; });
    history.replaceState(null, '', `#${name}`);
    $(`#tab-${name}`).scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { show(t.getAttribute('aria-controls')); if (['quotes', 'requests', 'chats'].includes(t.getAttribute('aria-controls'))) loadMessages().catch((err) => toast(err.message)); });
    t.addEventListener('keydown', (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { const n = tabs[(i + step + tabs.length) % tabs.length]; n.focus(); n.click(); } });
  });

  /* ---------- site content ---------- */
  const load = async (path) => { const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) throw new Error(`Could not open ${path}.`); return new DOMParser().parseFromString(await r.text(), 'text/html'); };
  let state, projects = [], builtIn = [];
  async function start() {
    const [s, work, blog] = await Promise.all([api('GET', 'state'), load('work.html'), load('blog.html')]);
    state = s;
    projects = [...work.querySelectorAll('#projectsList .project-item')].map((li) => ({ id: new URL(li.querySelector('a').getAttribute('href'), location.href).searchParams.get('project'), name: li.querySelector('.project-name').textContent.trim() }));
    builtIn = [...blog.querySelectorAll('.cards .card')].map((li) => {
      const [minutes, date] = li.querySelector('.more').textContent.replace('→', '').split('·').map((x) => x.trim()), day = new Date(`${date} 12:00 UTC`);
      return { slug: li.querySelector('a').getAttribute('href').replace(/^blog\/|\.html$/g, ''), builtIn: true, title: li.querySelector('h2').textContent, category: li.querySelector('.tag').textContent, description: li.querySelector('p').textContent, image: li.querySelector('img')?.getAttribute('src') || '', minutes: parseInt(minutes, 10), date: day.toISOString().slice(0, 10) };
    });
    $('#login').hidden = true; $('#panel').hidden = false;
    drawProjects(); if (!editing) drawArticles();
    show(tabs.some((t) => t.id === `tab-${location.hash.slice(1)}`) ? location.hash.slice(1) : 'projects');
    await loadMessages();
  }
  const refresh = async () => { state = await api('GET', 'state'); };
  const head = (title, text, ...actions) => el('div', { className: 'head' }, el('div', {}, el('h1', {}, title), el('p', {}, text)), el('div', { className: 'row' }, actions));

  function drawProjects() {
    const shown = projects.filter((p) => !state.hiddenProjects.includes(p.id)).length;
    $('#projects').replaceChildren(head('Projects', `${shown} of ${projects.length} are showing on the Work page.`, el('a', { className: 'b', href: 'work.html', target: '_blank' }, 'Open Work page')),
      el('ul', { className: 'list' }, projects.map((p) => {
        const hidden = state.hiddenProjects.includes(p.id);
        const box = el('input', { type: 'checkbox', checked: !hidden, ariaLabel: `Show ${p.name}` });
        box.setAttribute('role', 'switch');
        box.addEventListener('change', async () => {
          box.disabled = true;
          try { await api('PUT', `projects/${p.id}`, { hidden: !box.checked }); await refresh(); toast(`${p.name} is now ${box.checked ? 'showing' : 'hidden'}.`); } catch (err) { toast(err.message); }
          drawProjects(); $(`[aria-label="Show ${CSS.escape(p.name)}"]`)?.focus();
        });
        return el('li', { className: hidden ? 'off' : '' }, el('img', { src: `Assets/site-shots/${p.id}/01.jpg`, alt: '', loading: 'lazy' }), el('div', {}, el('strong', {}, p.name), el('small', {}, `Project ${p.id}`)),
          el('label', { className: 'switch' }, box, el('span', {}, hidden ? 'Hidden' : 'Showing')));
      })));
  }

  /* ---------- articles ---------- */
  let editing = null; // { slug, builtIn, status, dirty }
  function allArticles() {
    const saved = new Map(state.articles.map((a) => [a.slug, a]));
    const originals = builtIn.map((a) => { const s = saved.get(a.slug); saved.delete(a.slug); return s?.status === 'published' ? { ...s, edited: true } : { ...a, draftEdits: !!s }; });
    return [...originals, ...saved.values()].sort((a, b) => b.date.localeCompare(a.date));
  }
  function drawArticles() {
    const items = allArticles();
    $('#articles').replaceChildren(head('Articles', 'Add, edit or remove articles on the Blog page.', el('a', { className: 'b', href: 'blog.html', target: '_blank' }, 'Open Blog page'), button('Add article', () => edit(null), 'b--main')),
      el('ul', { className: 'list' }, items.map((a) => {
        const removed = state.removedArticles.includes(a.slug), draft = !a.builtIn && a.status === 'draft';
        const label = removed ? 'Removed' : draft ? 'Draft' : a.draftEdits ? 'Has a draft edit' : a.edited ? 'Edited' : '';
        const buttons = removed ? [button('Restore', async () => { await api('PUT', `articles/${a.slug}/removed`, { removed: false }); await refresh(); drawArticles(); toast('The article is back on the Blog page.'); })]
          : [!draft && el('a', { className: 'b b--plain', target: '_blank', href: a.builtIn ? `blog/${a.slug}.html` : `blog/article.html?a=${a.slug}` }, 'View'), button('Edit', () => edit(a)),
            (a.edited || a.draftEdits) && button('Undo edits', async () => {
              if (!(await confirmed('Undo your edits?', `“${a.title}” goes back to its original version. Your edits are deleted.`, 'Undo edits'))) return;
              await api('DELETE', `articles/${a.slug}`); await refresh(); drawArticles(); toast('The original version is back.');
            }),
            button('Remove', async () => {
              const text = a.builtIn ? `“${a.title}” will leave the Blog page. You can restore it here later.` : `“${a.title}” will be deleted for good. This can’t be undone.`;
              if (!(await confirmed('Remove this article?', text, a.builtIn ? 'Remove' : 'Delete for good'))) return;
              if (a.builtIn) await api('PUT', `articles/${a.slug}/removed`, { removed: true }); else await api('DELETE', `articles/${a.slug}`);
              await refresh(); drawArticles(); toast('The article was removed.');
            })];
        return el('li', { className: removed || draft ? 'off' : '' }, a.image ? el('img', { src: imageUrl(a.image, ''), alt: '', loading: 'lazy' }) : el('span', { className: 'noimg' }),
          el('div', {}, el('strong', {}, a.title), el('small', {}, label && el('span', { className: 'state' }, label), `${label ? ' · ' : ''}${a.category ? `${a.category} · ` : ''}${longDate(a.date)}`)), el('div', { className: 'row' }, buttons));
      })));
  }

  /** Reads an original article out of its page. */
  async function original(a) {
    const post = (await load(`blog/${a.slug}.html`)).querySelector('article.post'), body = el('div');
    for (let n = post.querySelector('.tldr').nextElementSibling; n && !n.matches('.cta'); n = n.nextElementSibling) {
      if (n.matches('.toc')) continue;
      if (n.matches('[itemprop=articleBody]')) body.append(...[...n.children].map((c) => c.cloneNode(true))); else body.append(n.cloneNode(true));
    }
    return { ...a, title: post.querySelector('h1').textContent, tldr: post.querySelector('.tldr p').textContent, body: body.innerHTML };
  }
  const leaveEditor = async () => !editing?.dirty || confirmed('Leave without saving?', 'The changes you made to this article will be lost.', 'Leave');
  function closeEditor() { editing = null; }

  /** Shrinks a picture in the browser, uploads it and returns its address. */
  async function upload(file) {
    let bitmap; try { bitmap = await createImageBitmap(file); } catch { throw new Error('That file could not be read as a picture. Use a JPG, PNG or WebP.'); }
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const c = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
    // Browsers that can't write WebP return a PNG here, which the server also accepts.
    const { name } = await api('POST', 'images', { data: c.toDataURL('image/webp', 0.85) });
    return `${API}/media/${name}`;
  }
  const pick = () => new Promise((done) => { const i = el('input', { type: 'file', accept: 'image/*' }); i.onchange = () => done(i.files[0]); i.oncancel = () => done(null); i.click(); });

  async function edit(item) {
    let a = { title: '', category: '', description: '', date: new Date().toLocaleDateString('en-CA'), image: '', tldr: '', body: '', builtIn: false, status: 'draft' };
    if (item) a = state.articles.some((x) => x.slug === item.slug) ? await api('GET', `articles/${item.slug}`) : await original(item);
    editing = { slug: item?.slug || null, builtIn: a.builtIn, status: a.builtIn && !item.edited ? 'draft' : a.status, dirty: false };
    const field = (key, label, props = {}, tag = 'input') => { const i = el(tag, { id: `f-${key}`, value: a[key], ...props }); return el('div', { className: 'field' }, el('label', { htmlFor: i.id }, label), i); };

    const write = el('div', { className: 'write sec post-body', contentEditable: 'true', ariaLabel: 'Article text' }); write.setAttribute('role', 'textbox'); write.setAttribute('aria-multiline', 'true');
    write.append(clean(a.body)); if (!write.textContent.trim()) write.innerHTML = '<p><br></p>';
    // Paste keeps the structure of the text but none of the other site's styling.
    write.addEventListener('paste', (e) => {
      const html = e.clipboardData.getData('text/html'); if (!html) return;
      e.preventDefault(); const box = el('div', {}, clean(html)); box.querySelectorAll('[class],[id]').forEach((n) => { n.removeAttribute('class'); n.removeAttribute('id'); }); document.execCommand('insertHTML', false, box.innerHTML);
    });
    const run = (cmd, value) => { write.focus(); document.execCommand(cmd, false, value); editing.dirty = true; };
    // Opening a dialog or file picker drops the cursor position, so remember it.
    const keepCursor = () => { const s = getSelection(), r = s.rangeCount && write.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; return () => { write.focus(); if (r) { s.removeAllRanges(); s.addRange(r); } }; };
    const tool = (label, title, fn) => el('button', { type: 'button', title, onmousedown: (e) => e.preventDefault(), onclick: act(fn) }, label);
    const tools = el('div', { className: 'tools', role: 'toolbar', ariaLabel: 'Text formatting' },
      tool('Heading', 'Section heading', () => run('formatBlock', 'h2')), tool('Subheading', 'Smaller heading', () => run('formatBlock', 'h3')), tool('Text', 'Normal text', () => run('formatBlock', 'p')),
      tool('Bold', 'Bold', () => run('bold')), tool('Italic', 'Italic', () => run('italic')), tool('Bullets', 'Bulleted list', () => run('insertUnorderedList')), tool('Numbers', 'Numbered list', () => run('insertOrderedList')), tool('Quote', 'Quotation', () => run('formatBlock', 'blockquote')),
      tool('Link', 'Add a link to the selected text', () => {
        const back = keepCursor(); if (getSelection().isCollapsed) return toast('Select the words to link first.');
        const url = prompt('Link address', 'https://'); back(); if (url && /^(https?:\/\/|mailto:|tel:)\S{3,}/i.test(url.trim())) run('createLink', url.trim()); else if (url) toast('Start the address with https://');
      }),
      tool('Picture', 'Add a picture', async () => {
        const back = keepCursor(), file = await pick(); if (!file) return;
        const src = await upload(file), alt = prompt('Describe the picture for people who can’t see it', '') || ''; back();
        run('insertHTML', el('div', {}, el('figure', { className: 'fig' }, el('img', { src, alt })), el('p', {}, el('br'))).innerHTML);
      }),
      tool('Clear', 'Remove formatting', () => run('removeFormat')), tool('Undo', 'Undo', () => run('undo')));

    const cover = el('img', { className: 'cover', alt: '', hidden: !a.image, src: a.image ? imageUrl(a.image, '') : '' });
    const setCover = (src) => { a.image = src; cover.hidden = drop.hidden = !src; if (src) cover.src = imageUrl(src, ''); editing.dirty = true; };
    const drop = button('Remove picture', () => setCover(''), 'b--plain'); drop.hidden = !a.image;
    const error = el('p', { className: 'error' }); error.setAttribute('role', 'alert');

    const saveAs = (status) => async () => {
      error.textContent = '';
      const value = (k) => $(`#f-${k}`).value.trim(), title = value('title');
      const complete = title && write.textContent.trim();
      if (!complete) { error.textContent = title ? 'Write the article text first.' : 'Add a title first.'; return; }
      const body = el('div', {}, clean(write.innerHTML)), isNew = !editing.slug;
      if (isNew) {
        const taken = new Set([...builtIn, ...state.articles].map((x) => x.slug)), base = slugify(title) || `article-${Date.now().toString(36)}`;
        let slug = base, n = 2; while (taken.has(slug) || slug === 'article') slug = `${base}-${n++}`;
        editing.newSlug = slug;
      }
      const slug = editing.slug || editing.newSlug;
      try {
        await api('PUT', `articles/${slug}`, { create: isNew, builtIn: editing.builtIn, status, title, category: value('category'), description: value('description'), date: value('date'), image: a.image, tldr: value('tldr'), body: body.innerHTML, minutes: Math.ceil(body.textContent.split(/\s+/).length / 200) });
      } catch (err) { error.textContent = err.message; return; }
      closeEditor(); await refresh(); drawArticles(); scrollTo(0, 0);
      toast(status === 'published' ? 'Published. It is on the Blog page now.' : 'Draft saved. Only you can see it.');
    };
    const live = editing.status === 'published';
    const form = el('div', { className: 'editor' },
      field('title', 'Title', { maxLength: 200 }), el('div', { className: 'two' }, field('category', 'Category', { maxLength: 60, placeholder: 'For example: Web Design' }), field('date', 'Date', { type: 'date' })),
      field('description', 'Short description, shown on the Blog page', { rows: 2, maxLength: 400 }, 'textarea'), field('tldr', 'Quick answer box at the top (optional)', { rows: 3, maxLength: 2000 }, 'textarea'),
      el('div', { className: 'field' }, el('label', {}, 'Cover picture'), cover, el('div', { className: 'row' }, button('Choose picture', async () => { const f = await pick(); if (f) setCover(await upload(f)); }), drop)),
      el('div', { className: 'field' }, el('label', {}, 'Article'), el('div', {}, tools, write)),
      el('div', { className: 'savebar' }, error, el('div', { className: 'row' }, button(live ? 'Publish changes' : 'Publish', saveAs('published'), 'b--main'),
        !(live && a.builtIn) && button(live ? 'Unpublish and keep as draft' : 'Save draft', saveAs('draft')), button('Cancel', async () => { if (await leaveEditor()) { closeEditor(); drawArticles(); } }, 'b--plain'))));
    form.addEventListener('input', () => { if (editing) editing.dirty = true; });
    $('#articles').replaceChildren(head(item ? 'Edit article' : 'New article', item ? a.title : 'Write it here, then publish it or save it as a draft.'), form);
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* not supported everywhere */ }
    scrollTo(0, 0); $('#f-title').focus({ preventScroll: true });
  }
  addEventListener('beforeunload', (e) => { if (editing?.dirty) e.preventDefault(); });

  /* ---------- messages from Novi ---------- */
  const KIND = { quote: 'Quote', order: 'Order', meeting: 'Meeting', callback: 'Call back', support: 'Support', other: 'Request' };
  const LABEL = { name: 'Name', email: 'Email', phone: 'Phone', company: 'Company' };
  let messages = { inbox: [], conversations: [] };
  async function loadMessages() { messages = await api('GET', 'messages'); drawMessages(); }
  function drawMessages() {
    const quotes = messages.inbox.filter((m) => m.kind === 'quote'), requests = messages.inbox.filter((m) => m.kind !== 'quote');
    const open = new Set([...document.querySelectorAll('.entry[open]')].map((n) => n.dataset.id));
    const badge = (tab, list) => { const b = $(`#tab-${tab} .count`), n = list.filter((m) => !m.done).length; b.textContent = n; b.hidden = !n; };
    badge('quotes', quotes); badge('requests', requests);
    const reload = () => button('Refresh', loadMessages);
    const fill = (id, title, text, list, draw, empty) => $(`#${id}`).replaceChildren(head(title, text, reload()), ...(list.length ? list.map(draw) : [el('p', {}, empty)]));
    fill('quotes', 'Quotes', 'Quote requests visitors made through Novi. New ones are outlined.', quotes, drawEntry, 'No quote requests yet. They appear here when a visitor asks Novi for one.');
    fill('requests', 'Orders & requests', 'Orders, meetings, call backs and other requests from Novi.', requests, drawEntry, 'Nothing here yet. Orders, meetings and call backs that visitors ask Novi for will appear here.');
    fill('chats', 'Conversations', 'Every chat visitors have had with Novi, newest first.', messages.conversations, drawChat, 'No conversations yet.');
    document.querySelectorAll('.entry').forEach((n) => { n.open = open.has(n.dataset.id); });
  }
  const remover = (list, m, what) => button('Delete', async () => { if (!(await confirmed(`Delete this ${what}?`, 'It will be deleted for good. This can’t be undone.', 'Delete'))) return; await api('DELETE', `${list}/${m.id}`); await loadMessages(); toast('Deleted.'); }, 'b--plain');
  function drawEntry(m) {
    const f = m.fields, given = Object.entries(f).filter(([, v]) => v && !/^not (provided|discussed)\.?$/i.test(v));
    const chat = messages.conversations.find((c) => c.id === m.conversation);
    const n = el('details', { className: `entry${m.done ? '' : ' new'}` },
      el('summary', {}, el('strong', {}, m.kind === 'quote' ? f.name : `${KIND[m.kind]}: ${f.name}`), el('small', {}, `${m.done ? 'Handled · ' : ''}${when(m.at)}`), el('span', { dir: 'auto' }, f['Project description'] || f.Details || '')),
      el('div', { className: 'in' }, el('dl', {}, given.flatMap(([k, v]) => [el('dt', {}, LABEL[k] || k), el('dd', { dir: 'auto' }, k === 'email' ? el('a', { href: `mailto:${v}` }, v) : k === 'phone' ? el('a', { href: `tel:${v.replace(/[^\d+]/g, '')}` }, v) : v)])),
        el('div', { className: 'row' }, button(m.done ? 'Mark as new' : 'Mark as handled', async () => { await api('PUT', `inbox/${m.id}`, { done: !m.done }); await loadMessages(); }, m.done ? '' : 'b--main'),
          f.email && el('a', { className: 'b', href: `mailto:${f.email}?subject=${encodeURIComponent('Your request to Novifaro')}` }, 'Reply by email'),
          chat && button('See conversation', () => { show('chats'); const c = $(`.entry[data-id="${chat.id}"]`); c.open = true; c.scrollIntoView({ block: 'center' }); }), remover('inbox', m, m.kind === 'quote' ? 'quote request' : 'request'))));
    n.dataset.id = m.id; return n;
  }
  function drawChat(c) {
    const asked = c.messages.filter((m) => m.role === 'user');
    const n = el('details', { className: 'entry' }, el('summary', {}, el('strong', { dir: 'auto' }, asked[0]?.text.slice(0, 90) || 'Conversation'), el('small', {}, when(c.at)), el('span', {}, `${asked.length} ${asked.length === 1 ? 'message' : 'messages'} from the visitor${c.page ? ` · started on ${c.page.replace('https://novifaro.ca/', '') || 'the home page'}` : ''}`)),
      el('div', { className: 'in' }, el('div', { className: 'chat' }, c.messages.map((m) => el('p', { className: m.role, dir: 'auto' }, m.text))), el('div', { className: 'row' }, remover('conversations', c, 'conversation'))));
    n.dataset.id = c.id; return n;
  }

  /* ---------- begin ---------- */
  if (token) start().catch((err) => { if (token) signedOut(err.message); }); else signedOut();
})();
