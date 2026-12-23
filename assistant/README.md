# Novi, the Novifaro assistant

- `js/novi.js`: the chat widget, loaded by every page. `js/novi-avatar.js` is the 3D character (built from `avatar/avatar.js`).
- `server/`: a small Node server that answers chats with OpenAI. It holds the API key; the website never does.
- `server/knowledge.json`: everything Novi knows, generated from the site's pages.

Quote requests are checked by the server, then the visitor's browser sends them through FormSubmit, the same service the contact form uses.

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

The server runs on Railway. Variables: `OPENAI_API_KEY`, `SIGNING_SECRET`, `NODE_ENV=production`, `TRUST_PROXY=1`. Optional limits are in `.env.example`.
Its public address is `PRODUCTION_API` in `js/novi.js`. If that is empty, the widget stays off on the live site.

To replace the API key without printing it: `railway variable set OPENAI_API_KEY --stdin`, paste, then Ctrl-D.
