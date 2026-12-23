import crypto from 'node:crypto';
import OpenAI from 'openai';
import { SYSTEM, TOOLS } from './prompt.mjs';
import { search, format, pages } from './knowledge.mjs';
import { buildQuote } from './quote.mjs';
import { dashFilter, plainDashes } from './dashes.mjs';

const MODEL = process.env.ASSISTANT_MODEL || 'gpt-6.2-sol';
const EFFORT = process.env.ASSISTANT_EFFORT || 'low';
const SECRET = process.env.SIGNING_SECRET || crypto.randomBytes(32).toString('hex');
const MAX_TURNS = 40, MAX_USER = 2000, MAX_STEPS = 4;
const client = new OpenAI({ maxRetries: 2, timeout: 60_000 });

export class BadRequest extends Error {}

// Replies are signed, so a browser can't put words in the assistant's mouth.
const sign = (text) => crypto.createHmac('sha256', SECRET).update(text).digest('base64url');
const signed = (m) => {
  const a = Buffer.from(sign(m.text)), b = Buffer.from(String(m.sig || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

export function parseBody(body) {
  if (!Array.isArray(body?.messages) || !body.messages.length) throw new BadRequest('messages required');
  const history = body.messages.slice(-MAX_TURNS).filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .filter((m) => m.role === 'user' || (m.role === 'assistant' && m.text.length < 20_000 && signed(m)))
    .map((m) => ({ role: m.role, content: m.role === 'user' ? m.text.trim().slice(0, MAX_USER) : m.text }));
  while (history[0]?.role === 'assistant') history.shift();
  if (history.at(-1)?.role !== 'user') throw new BadRequest('last message must be from the visitor');
  const page = pages.find((p) => p.url === body.page);
  const quote = ['sent', 'failed'].includes(body.quote) ? body.quote : null;
  return { history, page, quote };
}

async function context({ history, page, quote }) {
  const asked = history.filter((m) => m.role === 'user').map((m) => m.content);
  let hits = await search(asked.at(-1), { client });
  // Short follow-ups ("how does it work?") need the previous question to be searchable.
  if (hits.length < 3 && asked.length > 1) hits = await search(`${asked.at(-1)} ${asked.at(-2)}`, { client });
  return [
    page ? `The visitor is on this page: ${page.title} (${page.url}).` : '',
    quote === 'sent' ? 'The quote request from this conversation was emailed to the team successfully. Do not submit it again unless the visitor asks for changes or a new one.' : '',
    quote === 'failed' ? 'The page could not email the quote request. The visitor can press "Try again" on it, or email isstudio.reg@gmail.com.' : '',
    hits.length ? `Website excerpts that may be relevant to the latest message:\n\n${format(hits)}` : 'No website excerpts matched the latest message.',
  ].filter(Boolean).join('\n\n');
}

// Quote fields Novi writes. Names, companies and contact details stay exactly as typed.
const PROSE = ['project_description', 'business_objectives', 'technical_requirements', 'estimated_scope', 'timeline_and_budget', 'additional_information'];

/** Runs one reply. emit(event, data) receives text, quote and done. */
export async function reply(request, emit, signal) {
  const { history } = request;
  const visitorText = history.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
  // Nothing is stored by OpenAI (store: false), so each step replays the whole input.
  const input = [...history, { role: 'developer', content: await context(request) }];

  let full = '', quote = null;
  const say = (t) => { full += t; emit('text', { t }); };

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = await client.responses.create({
      stream: true,
      prompt_cache_key: 'novi',
      model: MODEL,
      reasoning: { effort: EFFORT },
      max_output_tokens: 6000,
      store: false,
      instructions: SYSTEM,
      tools: TOOLS,
      input,
    }, { signal });
    let first = true, response;
    const clean = dashFilter(say);
    for await (const event of stream) {
      if (event.type === 'response.completed' || event.type === 'response.incomplete' || event.type === 'response.failed') response = event.response;
      if (event.type !== 'response.output_text.delta') continue;
      if (first && full && !/\s$/.test(full)) say('\n\n');
      first = false;
      clean.write(event.delta);
    }
    clean.end();
    if (!response || response.status === 'failed') throw new Error(`Response ended early: ${response?.error?.code ?? 'no final event'}`);
    if (process.env.LOG_USAGE) console.log('usage', JSON.stringify({ status: response.status, in: response.usage?.input_tokens, cached: response.usage?.input_tokens_details?.cached_tokens, out: response.usage?.output_tokens }));

    const refused = response.output.some((o) => o.type === 'message' && o.content.some((c) => c.type === 'refusal'));
    if (refused && !full.trim()) say("That one's outside my beat. I can help with Novifaro's services, projects and articles, or start a quote request. What are you working on?");
    const calls = response.output.filter((o) => o.type === 'function_call');
    if (response.status !== 'completed' || !calls.length) break;

    input.push(...response.output);
    for (const call of calls) {
      let args = null, output;
      try { args = JSON.parse(call.arguments); } catch { /* reported to the model below */ }
      if (call.name === 'search_knowledge' && typeof args?.query === 'string') {
        output = format(await search(args.query, { limit: 7, client })) || 'Nothing on the website matches that.';
      } else if (call.name === 'submit_quote_request' && args) {
        for (const key of PROSE) if (typeof args[key] === 'string') args[key] = plainDashes(args[key]);
        const built = buildQuote(args, visitorText);
        if (built.fields) { quote = built.fields; output = 'Handed to the page.'; } else output = `Not submitted. ${built.error}`;
      } else output = 'Invalid tool call.';
      input.push({ type: 'function_call_output', call_id: call.call_id, output });
    }
    if (quote) break; // the page takes over and reports the real outcome
  }

  if (!full.trim()) say(quote ? 'Sending this to the team now.' : 'Sorry, I lost the signal there. Could you ask that again?');
  if (quote) emit('quote', { fields: quote });
  emit('done', { text: full, sig: sign(full) });
}
