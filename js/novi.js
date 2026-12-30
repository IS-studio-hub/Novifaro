/* Novi: Novifaro's AI assistant widget.
   One script per page: <script defer src="js/novi.js"></script>. Backend and docs: assistant/README.md */
(function () {
  'use strict';

  // The address of the deployed assistant server. While it is empty, the widget stays off on the live site.
  const PRODUCTION_API = 'https://novi-production-95e5da6d.up.railway.app';

  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = local ? 'http://localhost:8787' : PRODUCTION_API;
  const script = document.currentScript;
  if (!API || !script || window.top !== window.self || document.querySelector('novi-assistant')) return;

  const BASE = new URL('../', script.src).href;
  const SITE = 'https://novifaro.ca/';
  const EMAIL = 'isstudio.reg@gmail.com';
  // Same delivery service and inbox as the Contact page form.
  const FORM_ENDPOINT = `https://formsubmit.co/ajax/${encodeURIComponent(EMAIL)}`;
  const LINK_HOSTS = ['novifaro.ca', 'www.novifaro.ca', 'is-studio-hub.github.io', 'www.ozintsecurity.com', 'www.linkedin.com', 'www.instagram.com'];
  const STORE = 'novi-chat';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- page context ---------- */
  const path = location.pathname.replace(new URL(BASE).pathname, '').replace(/^\/|index\.html$/g, '');
  const project = path === 'project.html' ? new URLSearchParams(location.search).get('project') : null;
  const PAGE = SITE + path + (project ? `?project=${project}` : '');
  const kind = path.startsWith('blog') ? 'blog' : project ? 'project' : path === 'work.html' ? 'work' : path === 'contact.html' ? 'contact' : path === 'About.html' ? 'about' : 'home';
  const COPY = {
    home: ['Got a project in mind? I can help you work out where to start.', ['What can Novifaro do for my business?', 'Show me an AI project', 'I want a quote']],
    about: ['Want the short version of what we do?', ['Which service fits my business?', 'How do you use AI?', 'I want a quote']],
    work: ['Tell me your industry and I’ll point you to the closest project.', ['Which project is closest to my business?', 'Show me an AI project', 'I want a quote']],
    project: ['Curious how this one was made?', ['Tell me about this project', 'Could you build something like this for me?', 'I want a quote']],
    blog: ['Wondering how this applies to your business? Ask me.', ['Summarise this page for me', 'How would this help my business?', 'I want a quote']],
    contact: ['I can write up your request with you. It takes a couple of minutes.', ['Help me describe my project', 'What do you need from me for a quote?', 'What services do you offer?']],
  }[kind];

  /* ---------- state (kept per tab, so the chat follows the visitor between pages) ---------- */
  let state = { id: null, messages: [], open: false, quote: null, teased: false };
  try { state = { ...state, ...JSON.parse(sessionStorage.getItem(STORE) || '{}') }; } catch { /* storage blocked */ }
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage blocked */ } };

  /* ---------- markup ---------- */
  const host = document.createElement('novi-assistant');
  const root = host.attachShadow({ mode: 'open' });
  const customCursor = getComputedStyle(document.body).cursor === 'none' && matchMedia('(hover: hover)').matches;
  const icon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  root.innerHTML = `<style>
    :host { all: initial; position: fixed; inset: auto 0 0 auto; z-index: 9990; --red: #CE4127; --deep: #A82F18; --cream: #F7E491; --card: #FBEFB6; --paper: #FFFAE3; --ink: #3b130b; --line: rgba(168,47,24,.26);
      --ease: cubic-bezier(.22,1,.36,1); font: 400 15px/1.5 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); cursor: ${customCursor ? 'none' : 'auto'}; -webkit-font-smoothing: antialiased; }
    *, *::before, *::after { box-sizing: border-box; }
    button, textarea { font: inherit; color: inherit; cursor: ${customCursor ? 'none' : 'pointer'}; }
    textarea { cursor: ${customCursor ? 'none' : 'text'}; }
    a { cursor: inherit; }
    :focus-visible { outline: 3px solid var(--deep); outline-offset: 2px; }
    [hidden] { display: none !important; }

    /* The character. It lives in the corner and moves to the panel header when the chat opens. */
    .novi { --w: 112px; --h: 124px; --x: 0px; --y: 0px; --s: 1; position: fixed; right: var(--edge); bottom: var(--floor); width: var(--w); height: var(--h); z-index: 3; padding: 0; border: 0; background: none;
      transform: translate(var(--x), var(--y)) scale(var(--s)); transform-origin: 0 0; transition: transform .6s var(--ease); -webkit-tap-highlight-color: transparent; }
    .novi::before { content: ""; position: absolute; left: 50%; bottom: 2px; width: 104px; height: 104px; margin-left: -52px; border-radius: 50%; background: var(--card); border: 2px solid var(--deep); box-shadow: 0 10px 26px rgba(59,19,11,.26); transition: transform .35s var(--ease), box-shadow .35s; }
    .novi canvas, .novi img { position: absolute; inset: 0; width: 100%; height: 100%; display: block;
      -webkit-mask: radial-gradient(circle 50px at 50% calc(100% - 54px), #000 49.5px, transparent 50px), linear-gradient(#000 0 0) top/100% calc(100% - 54px) no-repeat;
      mask: radial-gradient(circle 50px at 50% calc(100% - 54px), #000 49.5px, transparent 50px), linear-gradient(#000 0 0) top/100% calc(100% - 54px) no-repeat; }
    .novi canvas { opacity: 0; transition: opacity .4s; } .live canvas { opacity: 1; } .live img { opacity: 0; transition: opacity .2s .3s; }
    .novi:hover::before { transform: scale(1.04); box-shadow: 0 14px 32px rgba(59,19,11,.32); }
    .novi:focus-visible { outline: none; } .novi:focus-visible::before { outline: 3px solid var(--deep); outline-offset: 3px; }
    .badge { position: absolute; right: 8px; bottom: 82px; width: 16px; height: 16px; border-radius: 50%; background: var(--red); border: 2px solid var(--card); opacity: 0; transform: scale(.4); transition: .3s var(--ease); }
    .unread .badge { opacity: 1; transform: none; }
    .open .novi { pointer-events: none; }
    .instant .novi, .instant .panel { transition: none !important; }

    .teaser { position: fixed; right: calc(var(--edge) + 112px); bottom: calc(var(--floor) + 38px); width: max-content; max-width: min(250px, calc(100vw - 158px)); display: flex; align-items: flex-start; background: var(--paper); border: 1.5px solid var(--deep); border-radius: 16px 16px 4px 16px;
      box-shadow: 0 10px 26px rgba(59,19,11,.2); opacity: 0; transform: translateX(12px) scale(.96); transform-origin: 100% 100%; transition: .4s var(--ease); visibility: hidden; }
    .teaser.show { opacity: 1; transform: none; visibility: visible; }
    .teaser button { border: 0; background: none; text-align: left; } .teaser .say { padding: 11px 0 11px 14px; font-size: 14px; line-height: 1.4; } .teaser .no { padding: 9px 10px; color: var(--deep); line-height: 1; font-size: 18px; min-width: 34px; min-height: 34px; text-align: center; }

    .panel { position: fixed; right: var(--edge); bottom: 20px; width: 396px; height: min(640px, calc(100vh - 84px)); height: min(640px, calc(100dvh - 84px)); display: flex; flex-direction: column; background: var(--card); border: 1.5px solid var(--deep); border-radius: 20px; box-shadow: 0 24px 70px rgba(59,19,11,.34); overflow: hidden; z-index: 2;
      opacity: 0; transform: translateY(26px) scale(.94); transform-origin: calc(100% - 56px) 100%; visibility: hidden; transition: opacity .28s, transform .5s var(--ease), visibility 0s .5s; }
    .open .panel { opacity: 1; transform: none; visibility: visible; transition: opacity .28s, transform .5s var(--ease), visibility 0s; }
    header { flex: none; display: flex; align-items: center; gap: 4px; height: 70px; padding: 0 10px 0 100px; background: var(--deep); color: #fff; }
    header > div { flex: 1; min-width: 0; }
    h2 { margin: 0; font: 400 27px/1 "Bebas Neue", Impact, sans-serif; letter-spacing: .04em; color: var(--cream); }
    header p { margin: 3px 0 0; font-size: 12.5px; line-height: 1.2; }
    header button { flex: none; width: 40px; height: 40px; display: grid; place-items: center; border: 0; border-radius: 50%; background: none; color: #fff; transition: background .2s; }
    header button:hover { background: rgba(255,255,255,.16); } header button:focus-visible { outline-color: var(--cream); }

    .log { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 20px 16px 10px; display: flex; flex-direction: column; gap: 10px; scrollbar-width: thin; scrollbar-color: rgba(206,65,39,.35) transparent; }
    .msg { max-width: 88%; padding: 10px 14px; border-radius: 16px; overflow-wrap: anywhere; }
    .bot { align-self: flex-start; background: var(--paper); border-bottom-left-radius: 4px; }
    .you { align-self: flex-end; background: var(--deep); color: #fff; border-bottom-right-radius: 4px; white-space: pre-wrap; }
    .new { animation: rise .4s var(--ease); } @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
    .msg p { margin: 0; } .msg p + p, .msg ul + p, .msg p + ul, .msg ol + p, .msg p + ol { margin-top: 8px; }
    .msg ul, .msg ol { margin: 0; padding-inline-start: 18px; } .msg li + li { margin-top: 4px; } .msg li::marker { color: var(--red); }
    .msg a, .note a { color: var(--deep); font-weight: 600; text-underline-offset: 3px; text-decoration-thickness: 1px; }
    .typing { display: flex; gap: 6px; padding: 15px 16px; } .typing i { width: 7px; height: 7px; border-radius: 50%; background: var(--red); animation: pulse 1.2s ease-in-out infinite; } .typing i:nth-child(2) { animation-delay: .16s; } .typing i:nth-child(3) { animation-delay: .32s; }
    @keyframes pulse { 0%, 70%, 100% { transform: none; opacity: .4; } 35% { transform: translateY(-4px); opacity: 1; } }

    .chips { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-top: 4px; }
    .chip { display: inline-flex; align-items: center; gap: 8px; min-height: 38px; padding: 7px 14px; border: 1.5px solid var(--deep); border-radius: 19px; background: none; color: var(--deep); font-weight: 600; font-size: 13.5px; line-height: 1.3; text-align: left; transition: background .2s, color .2s; }
    .chip::before { content: ""; flex: none; width: 7px; height: 7px; border-radius: 50%; background: currentColor; } .chip:hover { background: var(--deep); color: var(--cream); }

    .card { align-self: stretch; padding: 14px 16px; border: 1.5px solid var(--deep); border-radius: 14px; background: var(--paper); }
    .card h3 { margin: 0 0 4px; font: 400 22px/1.1 "Bebas Neue", Impact, sans-serif; letter-spacing: .03em; color: var(--deep); } .card p { margin: 0; font-size: 14px; }
    .card dl { margin: 10px 0 0; padding-top: 10px; border-top: 1px solid var(--line); display: grid; gap: 6px; font-size: 13px; line-height: 1.45; } dt { font-weight: 600; color: var(--deep); } dd { margin: 0; overflow-wrap: anywhere; }
    .card .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; } .card a.chip { text-decoration: none; }
    .note { align-self: stretch; font-size: 13.5px; padding: 10px 14px; border: 1px dashed var(--deep); border-radius: 12px; } .note .chip { margin-top: 8px; }

    form { flex: none; display: flex; align-items: flex-end; gap: 8px; margin: 6px 12px 0; padding: 5px 5px 5px 14px; background: var(--paper); border: 1.5px solid var(--deep); border-radius: 24px; } form:focus-within { box-shadow: 0 0 0 3px rgba(206,65,39,.22); }
    textarea { flex: 1; min-width: 0; height: 36px; max-height: 116px; padding: 7px 0; border: 0; outline: 0 !important; background: none; resize: none; font-size: 15px; line-height: 22px; } textarea::placeholder { color: #7c4a3c; opacity: 1; }
    .send { flex: none; width: 38px; height: 38px; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--deep); color: #fff; transition: transform .2s, opacity .2s; } .send:hover { transform: scale(1.06); } .send:disabled { opacity: .4; transform: none; }
    .fine { flex: none; margin: 7px 16px 11px; font-size: 11.5px; line-height: 1.35; text-align: center; color: #6b3426; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

    .root { --edge: 20px; --floor: 16px; }
    @media (max-width: 560px) {
      .root { --edge: 10px; --floor: 12px; }
      .root:not(.open) .novi { --s: .8; transform-origin: 100% 100%; }
      .teaser { right: calc(var(--edge) + 92px); bottom: calc(var(--floor) + 30px); }
      .panel { left: 0; right: 0; bottom: var(--kb, 0px); width: auto; height: calc(var(--vh, 100dvh) - 44px); border-width: 1.5px 0 0; border-radius: 20px 20px 0 0; transform: translateY(40px); }
      textarea { font-size: 16px; } .fine { margin-bottom: max(11px, env(safe-area-inset-bottom)); }
    }
    /* Main pages put their menu button in the bottom-right corner at this width. */
    @media (max-width: 470px) {
      .menu-corner { --floor: 102px; }
      .novi { transition: transform .6s var(--ease), opacity .2s, visibility .2s; }
      .menu-open:not(.open) :is(.novi, .teaser) { opacity: 0; visibility: hidden; }
    }
    @media (prefers-reduced-motion: reduce) { *, *::before { transition-duration: .01ms !important; animation: none !important; } }
    @media print { :host { display: none; } }
  </style>
  <div class="root">
    <div class="teaser" role="status"><button type="button" class="say"></button><button type="button" class="no" aria-label="Dismiss">×</button></div>
    <button type="button" class="novi" aria-label="Chat with Novi, Novifaro's AI assistant" aria-expanded="false" aria-controls="panel"><img alt="" src="${BASE}Assets/assistant/novi.webp" width="112" height="124"><canvas aria-hidden="true"></canvas><span class="badge"></span></button>
    <section class="panel" id="panel" role="dialog" aria-label="Chat with Novi" inert>
      <header><div><h2>Novi</h2><p>AI assistant at Novifaro</p></div>
        <button type="button" class="reset" aria-label="Start a new chat" title="New chat">${icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>')}</button>
        <button type="button" class="close" aria-label="Close chat" title="Close">${icon('<path d="M6 6l12 12M18 6L6 18"/>')}</button></header>
      <div class="log"></div>
      <form><textarea rows="1" maxlength="2000" dir="auto" aria-label="Message Novi" placeholder="Ask about services, projects, or a quote"></textarea><button class="send" aria-label="Send" disabled>${icon('<path d="M12 19V5M5 12l7-7 7 7"/>')}</button></form>
      <p class="fine">Novi is an AI and can make mistakes. Chats are saved so our team can follow up. Please don’t share sensitive information.</p>
    </section>
    <div class="sr" aria-live="polite"></div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  const ui = { root: $('.root'), novi: $('.novi'), canvas: $('canvas'), panel: $('.panel'), log: $('.log'), form: $('form'), input: $('textarea'), send: $('.send'), teaser: $('.teaser'), live: $('.sr') };
  const corner = document.querySelector('.bottom-left');
  if (corner?.querySelector('.nav-toggle')) {
    ui.root.classList.add('menu-corner');
    // On phones the site menu opens over this corner, so the character steps aside.
    new MutationObserver(() => ui.root.classList.toggle('menu-open', corner.classList.contains('is-nav-open'))).observe(corner, { attributeFilter: ['class'] });
  }
  document.body.append(host);
  // Pages hijack wheel, touch and keys for their own scrolling; keep the chat's input to itself.
  for (const type of ['wheel', 'touchstart', 'touchmove', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

  /* ---------- helpers ---------- */
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  function safeLink(href) {
    let u; try { u = new URL(href, SITE); } catch { return null; }
    if (u.protocol === 'mailto:' || u.protocol === 'tel:') return { href: u.href };
    if (!/^https?:$/.test(u.protocol) || !LINK_HOSTS.includes(u.hostname)) return null;
    // Keep visitors on the copy of the site they are browsing, so the chat follows them.
    return /(^|\.)novifaro\.ca$/.test(u.hostname) ? { href: BASE + u.pathname.slice(1) + u.search + u.hash } : { href: u.href, target: '_blank', rel: 'noopener' };
  }
  /** The small part of Markdown the assistant uses, built as DOM nodes (never as HTML). */
  function inline(text) {
    const out = document.createDocumentFragment();
    const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|(https?:\/\/[^\s)<>]+[^\s)<>.,!?:;])|([\w.+-]+@[\w-]+\.[\w.-]*\w)/g;
    let at = 0, m;
    while ((m = re.exec(text))) {
      out.append(text.slice(at, m.index)); at = re.lastIndex;
      if (m[3]) { const b = el('strong'); b.append(inline(m[3])); out.append(b); continue; }
      const link = safeLink(m[2] || m[4] || `mailto:${m[5]}`), label = m[1] ? m[1].replace(/\*\*/g, '') : (m[4] || m[5]);
      out.append(link ? el('a', link, label) : label);
    }
    out.append(text.slice(at));
    return out;
  }
  function markdown(text) {
    const out = document.createDocumentFragment(); let list = null;
    // While streaming, hold back a link until it is complete.
    for (const line of text.replace(/\[[^\]]*(\]\([^)]*)?$/, '').split('\n')) {
      const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/);
      if (item) { if (!list) { list = el(item[1] ? 'ol' : 'ul', { dir: 'auto' }); out.append(list); } list.append(el('li', { dir: 'auto' }, inline(item[2]))); }
      else if (line.trim()) { list = null; out.append(el('p', { dir: 'auto' }, inline(line.replace(/^#+\s*/, '')))); }
    }
    return out;
  }
  const nearEnd = () => ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 90;
  const toEnd = () => { ui.log.scrollTop = ui.log.scrollHeight; };

  /* ---------- rendering ---------- */
  const bubble = (role, text, fresh) => el('div', { className: `msg ${role === 'user' ? 'you' : 'bot'}${fresh ? ' new' : ''}`, dir: 'auto' }, role === 'user' ? text : markdown(text));
  function render() {
    ui.log.replaceChildren(bubble('assistant', 'Hi, I’m Novi. I know this studio inside out: services, projects, articles. What are you working on?'));
    if (!state.messages.length) {
      const chips = el('div', { className: 'chips' });
      for (const t of COPY[1]) chips.append(el('button', { type: 'button', className: 'chip', onclick: () => ask(t) }, t));
      ui.log.append(chips);
    }
    state.messages.forEach((m, i) => { ui.log.append(bubble(m.role, m.text)); if (state.quote?.after === i) ui.log.append(quoteCard()); });
    toEnd();
  }

  /* ---------- quote delivery ---------- */
  const given = (v) => v && !/^not (discussed|provided)\.?$/i.test(v);
  function quoteCard() {
    const q = state.quote, f = q.fields, card = el('div', { className: 'card' });
    const title = { sending: 'Sending your request…', sent: 'Request sent', failed: 'Not sent yet' }[q.status];
    const line = { sending: 'One moment.', sent: `The Novifaro team has it and will reply to ${f.email}.`, failed: `${q.reason} Your details are safe here.` }[q.status];
    card.append(el('h3', {}, title), el('p', {}, line));
    const dl = el('dl');
    for (const [label, value] of [['Project', f['Project description']], ['Goal', f['Business objectives']], ['Services', f['Requested services']], ['Scope', f['Estimated scope']], ['Timeline and budget', f['Timeline and budget']]]) if (given(value)) dl.append(el('div', {}, el('dt', {}, label), el('dd', { dir: 'auto' }, value)));
    card.append(dl);
    if (q.status === 'failed') {
      const text = Object.entries(f).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k}: ${v}`).join('\n');
      card.append(el('div', { className: 'row' }, el('button', { type: 'button', className: 'chip', onclick: sendQuote }, 'Try again'),
        el('a', { className: 'chip', href: `mailto:${EMAIL}?subject=${encodeURIComponent(f._subject)}&body=${encodeURIComponent(text.slice(0, 1600))}` }, 'Email it instead')));
    }
    return card;
  }
  function failureReason(status, message) {
    if (/activat/i.test(message)) return 'The form service has not been activated yet.';
    if (status === 429) return 'Too many requests were sent just now. Please wait a few minutes.';
    if (status >= 500) return 'The form service is temporarily unavailable.';
    return message ? `${message.replace(/[.!?]*$/, '')}.` : 'The form service did not accept the request.';
  }
  async function sendQuote() {
    const q = state.quote; q.status = 'sending'; save(); render();
    try {
      const res = await fetch(FORM_ENDPOINT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...q.fields, _template: 'table', _captcha: 'false', _honey: '' }) });
      const result = await res.json().catch(() => ({}));
      if (res.ok && String(result?.success) === 'true') q.status = 'sent';
      else { q.status = 'failed'; q.reason = failureReason(res.status, String(result?.message || result?.error || '').trim()); }
    } catch {
      q.status = 'failed'; q.reason = navigator.onLine ? 'We could not reach the form service. An ad blocker or network problem may be in the way.' : 'You appear to be offline.';
    }
    save(); render();
    ui.live.textContent = q.status === 'sent' ? 'Your quote request was sent.' : `Your quote request was not sent. ${q.reason}`;
    avatar?.react(q.status === 'sent' ? 'celebrate' : 'sorry');
  }

  /* ---------- conversation ---------- */
  let busy = null, avatar = null;
  const mood = (m) => avatar?.setState(m || (state.open ? 'attentive' : 'idle'));

  function ask(text) {
    text = text.trim(); if (!text || busy) return;
    state.messages.push({ role: 'user', text, at: Date.now() }); save();
    ui.input.value = ''; grow();
    if (state.messages.length === 1) render(); else ui.log.append(bubble('user', text, true));
    respond();
  }

  async function respond() {
    const run = busy = new AbortController(); ui.send.disabled = true; mood('thinking');
    ui.log.querySelectorAll('.note').forEach((n) => n.remove());
    const wait = el('div', { className: 'msg bot typing new', role: 'img', ariaLabel: 'Novi is typing' }, el('i'), el('i'), el('i'));
    ui.log.append(wait); toEnd();
    let node = null, text = '', done = null, quote = null, failed = '', queued = false;
    const paint = () => { queued = false; const stick = nearEnd(); node.replaceChildren(markdown(text)); if (stick) toEnd(); };
    const slow = setTimeout(() => run.abort('timeout'), 75_000);
    try {
      const res = await fetch(`${API}/api/chat`, { method: 'POST', signal: run.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: state.id ||= crypto.randomUUID(), page: PAGE, quote: state.quote?.status, messages: state.messages.slice(-40).map(({ role, text, sig }) => ({ role, text, sig })) }) });
      if (!res.ok) failed = res.status === 429 ? 'That’s a lot of messages in a short time. Give me a minute, then try again.' : 'I can’t answer right now.';
      else {
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
        for (;;) {
          const { value, done: end } = await reader.read(); if (end) break;
          buf += value; let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const [event, data] = buf.slice(0, i).split('\n'); buf = buf.slice(i + 2);
            const d = JSON.parse(data.slice(6));
            if (event === 'event: text') {
              if (!node) { node = bubble('assistant', ''); wait.replaceWith(node); mood('talking'); }
              text += d.t; if (!queued) { queued = true; requestAnimationFrame(paint); }
            } else if (event === 'event: quote') quote = d.fields;
            else if (event === 'event: done') done = d;
            else if (event === 'event: error') failed = d.code === 'busy' ? 'I’m a bit overloaded. Try again in a moment.' : 'I can’t answer right now.';
          }
        }
        if (!done && !failed) failed = 'The connection dropped.';
      }
    } catch { failed = navigator.onLine ? 'I can’t reach the studio right now.' : 'You appear to be offline.'; }
    clearTimeout(slow); wait.remove();
    if (busy !== run) { node?.remove(); return; } // a new chat was started
    busy = null; ui.send.disabled = !ui.input.value.trim();
    if (done) {
      state.messages.push({ role: 'assistant', text: done.text, sig: done.sig });
      if (node) node.replaceChildren(markdown(done.text));
      ui.live.textContent = done.text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '');
      if (!state.open) ui.root.classList.add('unread');
      if (quote) { state.quote = { fields: quote, status: 'sending', after: state.messages.length - 1 }; mood(); sendQuote(); return; }
      save(); setTimeout(() => { if (!busy) mood(); }, 500);
    } else {
      node?.remove(); mood(); avatar?.react('sorry');
      ui.log.append(el('div', { className: 'note' }, `${failed} You can also write to `, el('a', { href: `mailto:${EMAIL}` }, EMAIL), '.', el('br'),
        el('button', { type: 'button', className: 'chip', onclick: () => { if (!busy) respond(); } }, 'Try again')));
      ui.live.textContent = failed;
    }
    toEnd();
  }

  /* ---------- opening and closing ---------- */
  function place() { // where the character sits: its corner, or perched on the panel header
    if (!state.open) { for (const p of ['--x', '--y', '--s']) ui.novi.style.removeProperty(p); return; }
    const s = 0.72, w = innerWidth, h = innerHeight, small = w <= 560;
    const vv = window.visualViewport, kb = small && vv ? Math.max(0, h - vv.height - vv.offsetTop) : 0;
    if (small && vv) { ui.panel.style.setProperty('--vh', `${vv.height}px`); ui.panel.style.setProperty('--kb', `${kb}px`); }
    // Layout sizes, because the panel itself is mid-animation.
    const left = small ? 0 : w - 20 - ui.panel.offsetWidth, top = small ? h - kb - ui.panel.offsetHeight : h - 20 - ui.panel.offsetHeight;
    const css = getComputedStyle(ui.novi), homeX = w - parseFloat(css.right) - 112, homeY = h - parseFloat(css.bottom) - 124;
    ui.novi.style.setProperty('--x', `${left + 12 - homeX}px`); ui.novi.style.setProperty('--y', `${top + 64 - 124 * s - homeY}px`); ui.novi.style.setProperty('--s', s);
  }
  function setOpen(open, { instant = false, focus = true } = {}) {
    state.open = open; save(); hideTeaser();
    ui.root.classList.toggle('instant', instant); ui.root.classList.toggle('open', open); ui.root.classList.remove('unread');
    ui.panel.inert = !open; ui.novi.setAttribute('aria-expanded', open); ui.novi.tabIndex = open ? -1 : 0;
    place();
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => ui.root.classList.remove('instant')));
    if (!busy) mood();
    if (open) { toEnd(); if (!instant) avatar?.react('greet'); if (focus && matchMedia('(hover: hover)').matches) ui.input.focus({ preventScroll: true }); } else if (focus) ui.novi.focus({ preventScroll: true });
  }
  const grow = () => { ui.input.style.height = '36px'; ui.input.style.height = `${Math.min(116, ui.input.scrollHeight)}px`; ui.send.disabled = !!busy || !ui.input.value.trim(); };

  ui.novi.addEventListener('click', () => setOpen(true));
  ui.novi.addEventListener('pointerenter', () => { if (!state.open) avatar?.react('hover'); });
  $('.close').addEventListener('click', () => setOpen(false));
  $('.reset').addEventListener('click', () => { busy?.abort(); busy = null; state.id = null; state.messages = []; state.quote = null; save(); render(); mood(); ui.input.focus({ preventScroll: true }); });
  ui.panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  ui.form.addEventListener('submit', (e) => { e.preventDefault(); ask(ui.input.value); });
  ui.input.addEventListener('input', () => { grow(); if (!busy) mood(ui.input.value ? 'listening' : ''); });
  ui.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(ui.input.value); } });
  addEventListener('resize', place); window.visualViewport?.addEventListener('resize', place); window.visualViewport?.addEventListener('scroll', place);

  /* ---------- one gentle invitation per visit ---------- */
  const hideTeaser = () => ui.teaser.classList.remove('show');
  if (!state.teased && !state.messages.length) setTimeout(() => {
    if (state.open || state.messages.length || document.hidden) return;
    state.teased = true; save();
    ui.teaser.querySelector('.say').textContent = COPY[0]; ui.teaser.classList.add('show'); avatar?.react('greet');
    setTimeout(hideTeaser, 14_000);
  }, 9000);
  ui.teaser.querySelector('.say').addEventListener('click', () => setOpen(true));
  ui.teaser.querySelector('.no').addEventListener('click', hideTeaser);

  /* ---------- the live 3D character, loaded only once the page is idle ---------- */
  async function wake() {
    const c = navigator.connection;
    if (reduced.matches || c?.saveData || /2g/.test(c?.effectiveType || '')) return; // the still image stays
    try {
      const { createAvatar } = await import(`${BASE}js/novi-avatar.js`);
      avatar = await createAvatar(ui.canvas, { modelUrl: `${BASE}Assets/assistant/novi.glb` });
    } catch { return; } // no WebGL: the still image stays
    const run = () => (document.hidden ? avatar.stop() : avatar.start());
    ui.novi.classList.add('live'); run();
    mood(busy ? 'thinking' : ''); if (!state.open) avatar.react('greet');
    document.addEventListener('visibilitychange', run);
    ui.canvas.addEventListener('webglcontextlost', () => { avatar.stop(); ui.novi.classList.remove('live'); });
    addEventListener('pointermove', (e) => {
      const r = ui.canvas.getBoundingClientRect();
      avatar.lookAt((e.clientX - r.left - r.width / 2) / 420, -(e.clientY - r.top - r.height / 2) / 420);
    }, { passive: true });
  }
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 600));
  if (document.readyState === 'complete') idle(wake); else addEventListener('load', () => idle(wake, { timeout: 4000 }));

  // A quote that was mid-send when the page changed: the outcome is unknown, so let the visitor decide.
  if (state.quote?.status === 'sending') Object.assign(state.quote, { status: 'failed', reason: 'The page changed before we could confirm delivery.' });
  render();
  if (state.open) setOpen(true, { instant: true, focus: false });
  // A question that was still being answered when the page changed.
  const last = state.messages.at(-1);
  if (last?.role === 'user' && Date.now() - last.at < 180_000) respond();
})();
