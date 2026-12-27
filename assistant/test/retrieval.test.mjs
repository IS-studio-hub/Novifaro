// Live check of retrieval quality. Needs OPENAI_API_KEY; without it only the keyword half runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import OpenAI from 'openai';
import { search } from '../server/knowledge.mjs';

const client = process.env.OPENAI_API_KEY ? new OpenAI() : null;
const cases = [
  ['AI assistant for my plumbing business', /sewer-squad|project=08/],
  ['Tell me about Lonely Ghost', /lonely-ghost|project=06/],
  ['Unreal Engine game', /arbitrium/],
  ['real estate site in Hebrew', /dahari|project=05/],
  ['what is generative engine optimization', /generative-engine/],
  ['how do I measure ROI', /measure-digital-marketing-roi/],
  ['Google Maps ranking for my shop', /local-seo/],
  ['skincare website', /oil-and-water|blair/],
  ['Rumors privacy policy', /privacy-rumors/],
  ['does the Gatorade site use cookies', /privacy-gatorade/],
  ['what personal information does Sewer Squad collect', /privacy-sewer-squad/],
];
const semantic = [
  ['where are you located', /contact|About/],
  ['What services do you offer?', /About/],
  ['האם אתם בונים אתרי נדלן?', /dahari|project=05/],
  ['my phone never rings and nobody finds me online', /seo|ads|About|convert/],
];
for (const [q, expected] of [...cases, ...(client ? semantic : [])]) {
  test(q, async () => {
    const hits = await search(q, { client });
    assert.ok(hits.slice(0, 4).some((h) => expected.test(h.chunk.url)), hits.map((h) => h.chunk.url).join('\n'));
  });
}
