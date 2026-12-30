# Novi, the Novifaro assistant

- `js/novi.js`: the chat widget, loaded by every page. `js/novi-avatar.js` is the 3D character (built from `avatar/avatar.js`).
- `server/`: a small Node server that answers chats with OpenAI. It holds the API key; the website never does.
- `server/knowledge.json`: everything Novi knows, generated from the site's pages.

Quote requests are checked and saved by the server, then the visitor's browser sends them through FormSubmit, the same service the contact form uses.

## Admin page

`admin.html` (linked from the About footer) hides projects, manages articles, and lists quotes, orders, requests and conversations from Novi.

- `server/auth.mjs` checks the password against `ADMIN_PASSWORD_HASH`. The password itself is stored nowhere. Five wrong tries lock a visitor out for 15 minutes; a login lasts 12 hours or until the server restarts.
- `server/store.mjs` keeps everything in `store.json` and `media/` under `DATA_DIR`, or the Railway volume if one is attached. **Without a volume, all of it is lost on every deploy.**
- `js/site-updates.js` applies the changes on the public pages. New articles open at `blog/article.html?a=…`.
- Hidden projects and removed articles disappear from the pages and from Novi, but their files stay in this repository.

Change the password: `printf '%s' 'new password' | node scripts/hash-password.mjs | railway variable set ADMIN_PASSWORD_HASH --stdin`

## Run locally

```
cp .env.example .env   # then fill in OPENAI_API_KEY and SIGNING_SECRET
npm install
npm run dev            # http://localhost:8787
```

Serve the site root from any localhost port. On localhost the widget uses the local server.

## After changing site content

```
npm run knowledge      # rebuild server/knowledge.json (needs the API key)
npm test
railway up             # publish the server
```

Novi keeps answering from the old content until both steps are done.

## Other tasks

- `npm run avatar`: rebuild `js/novi-avatar.js`.
- `scripts/prepare-character.py`: how `Assets/assistant/novi.glb` was made from the original model.

## Hosting

The server runs on Railway. Variables: `OPENAI_API_KEY`, `SIGNING_SECRET`, `ADMIN_PASSWORD_HASH`, `NODE_ENV=production`, `TRUST_PROXY=1`. Optional limits are in `.env.example`.
Its public address is `PRODUCTION_API` in `js/novi.js`. If that is empty, the widget stays off on the live site.

To replace the API key without printing it: `railway variable set OPENAI_API_KEY --stdin`, paste, then Ctrl-D.
