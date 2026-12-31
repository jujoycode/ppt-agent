const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { createServer } = require('node:http');
const { once } = require('node:events');

const { createApp } = require('../dist/main');

const sample = { name: 'Opening', layout: 'cover', theme: 'mint', title: 'Start', subtitle: '', kicker: '', footer: '', details: [] };
const deck = { title: 'Deck', slides: [sample, sample] };
const design = { prompt: 'Create 1 slide about design', deck: { ...deck, slides: [] }, active: 0 };
const review = { prompt: 'Review the second slide', deck, editableSlides: [1], measurements: [], round: 1, images: [] };
const calls = [];
let app, url, provider, behavior;
let available = ['qwen3:4b', 'gpt-oss:120b', 'vision'];
let cancelled;
let workers = 0;
let concurrent = 0;

before(async () => {
  process.env.LLM_API_KEY = 'mock-only';
  process.env.LLM_MODEL = 'auto';
  delete process.env.LLM_MODE;
  delete process.env.LLM_VISION_MODEL;
  provider = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer mock-only');
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/models') {
      return res.end(JSON.stringify({ data: available.map(id => ({ id })) }));
    }
    assert.equal(req.url, '/v1/chat/completions');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const role = body.response_format.json_schema.name;
    calls.push({ role, model: body.model, content: body.messages[1].content });
    if (behavior === 'pending') {
      res.on('close', () => cancelled());
      return;
    }
    const results = {
      planner: { operation: 'deck', title: 'Test', outline: ['Start'] },
      visual: { slides: [{ layout: 'cover', theme: 'mint' }] },
      headline: { slides: [{ title: 'Hello' }] },
      labels: { slides: [{ kicker: 'Welcome', footer: '' }] },
      body: { slides: [{ subtitle: 'A new start', details: ['One', 'Two'] }] },
      review: { summary: 'Checked', score: 97, findings: [] },
      revision: { ...sample, title: 'Short' },
    };
    if (behavior === 'invalid') results.visual.slides[0].theme = 'unknown';
    if (behavior === 'outside') results.review.findings = [{ index: 0, feedback: 'Wrong slide' }];
    if (behavior === 'place') results.visual.slides = [
      { layout: 'statement', theme: 'mint' }, { layout: 'cards', theme: 'lavender' },
    ];
    if (behavior === 'grounded') {
      results.review = { summary: 'Improve spacing', score: 75, findings: [{ index: 1, feedback: 'Improve spacing' }] };
      results.revision = { ...sample, title: 'A different city', subtitle: '500 flights today', layout: 'cards' };
    }
    if (['visual','headline','labels','body'].includes(role)) {
      concurrent = Math.max(concurrent, ++workers);
      await new Promise(resolve => setTimeout(resolve, 40));
      workers--;
    }
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(results[role]) } }] }));
  });
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  process.env.LLM_BASE_URL = 'http://127.0.0.1:' + provider.address().port + '/v1/';
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl() + '/api/';
});

after(async () => {
  await app?.close();
  provider.closeAllConnections();
  provider.close();
});

const post = (path, body, signal) => fetch(url + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
});
async function events(path, body, base = url) {
  const response = await fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /ndjson/);
  return (await response.text()).trim().split('\n').map(line => JSON.parse(line));
}

test('prefers GPT-OSS and falls back to a listed local model', async () => {
  assert.deepEqual(await (await fetch(url + 'status')).json(), { mode: 'llm', model: 'gpt-oss:120b', vision: false });
  const original = available;
  try {
    available = ['nomic-embed-text', 'qwen3:4b'];
    assert.equal((await (await fetch(url + 'status')).json()).model, 'qwen3:4b');
    available = [];
    assert.equal((await (await fetch(url + 'status')).json()).mode, 'offline');
    assert.equal((await post('design', design)).status, 503);
  } finally {
    available = original;
  }
});

test('validates inputs before calling the model', async () => {
  assert.equal((await post('design', { ...design, prompt: '' })).status, 400);
  assert.equal((await post('review', { ...review, editableSlides: [2] })).status, 400);
  assert.equal((await post('review', { ...review, images: ['data:image/jpeg;base64,/9j/2Q==', 'data:image/jpeg;base64,/9j/2Q=='] })).status, 400);
  assert.equal(calls.length, 0);
});

test('streams plan and four parallel cursor agents as individual frames', async () => {
  const result = await events('design', design);
  assert.equal(result[0].type, 'plan');
  assert.equal(result.at(-1).type, 'done');
  assert.deepEqual(result.slice(1,-1).map(v => v.agent).sort(), ['body','headline','labels','visual']);
  assert.equal(concurrent, 4);
  assert.ok(calls.every(c => c.model === 'gpt-oss:120b'));
});

test('nonempty text decks cannot receive replacement plans', async () => {
  const frames = await events('design', { ...design, deck });
  assert.deepEqual(frames.map(frame => frame.type), ['error']);
  assert.match(frames[0].error, /new deck/i);
});

test('keeps text review image-free, applies measured fixes, and stops after round 3', async () => {
  const body = { ...review, measurements: [{ index: 1, clipped: ['title'], feedback: 'Too long' }] };
  const result = await events('review', body);
  assert.deepEqual(result.map(v => v.type), ['review','stage','revision','done']);
  assert.equal(result[0].review.passed, false);
  assert.equal(result[2].index, 1);
  assert.equal(result[2].slide.textScale.title, 0.85);
  assert.equal(typeof calls.at(-2).content, 'string');
  assert.equal(JSON.parse(calls.at(-2).content).images, undefined);
  const last = await events('review', { ...body, round: 3, previous: result[0].review });
  assert.deepEqual(last.map(v => v.type), ['review','done']);
  const clean = await events('review', { ...review, round: 2, previous: result[0].review,
    deck: { ...deck, slides: [sample, result[2].slide] } });
  assert.deepEqual(JSON.parse(calls.at(-1).content).deck.slides[1], { index: 1, text: 'Short' });
  assert.equal(clean[0].review.passed, true);
  assert.equal(JSON.parse(calls.at(-1).content).previous, undefined);
  assert.deepEqual(JSON.parse(calls.at(-1).content).measurements, []);
});

test('routes screenshots only to the configured vision model', async () => {
  const visionApp = await createApp({ visionModel: 'vision', model: 'qwen3:4b' });
  try {
    await visionApp.listen(0, '127.0.0.1');
    const base = await visionApp.getUrl() + '/api/';
    assert.equal((await (await fetch(base + 'status')).json()).model, 'qwen3:4b');
    const result = await events('review', { ...review, images: deck.slides.map(() => 'data:image/jpeg;base64,/9j/2Q==') }, base);
    assert.equal(result[0].review.passed, true);
    assert.equal(calls.at(-1).model, 'vision');
    assert.equal(calls.at(-1).content.filter(p => p.type === 'image_url').length, 2);
  } finally { await visionApp.close(); }
});

test('rejects invalid structured data and out-of-scope review', async () => {
  behavior = 'invalid';
  assert.equal((await events('design', design)).at(-1).type, 'error');
  behavior = 'outside';
  assert.equal((await events('review', review)).at(-1).type, 'error');
  behavior = undefined;
});

test('client cancellation terminates the upstream inference', { timeout: 8000 }, async () => {
  behavior = 'pending';
  const controller = new AbortController();
  const closed = new Promise(resolve => { cancelled = resolve; });
  const n = calls.length;
  const response = await post('design', design, controller.signal);
  while (calls.length === n) await new Promise(resolve => setTimeout(resolve, 5));
  controller.abort();
  await closed;
  assert.equal(response.status, 200);
});

test('streams map place plus grounded text for a mixed request', async () => {
  const n = calls.length;
  behavior = 'place';
  try {
    const result = await events('design', {
      ...design, deck: { title: 'Untitled', slides: [] },
      prompt: '지도에 서울을 표시하고 서울을 설명하는 PPT를 3장 만들어줘',
    });
    assert.equal(result[0].count, 3);
    assert.deepEqual(result[1], { type: 'map-place', offset: 0, placeId: 'geonames-1835848' });
    for (const offset of [1, 2]) {
      const parts = result.filter(frame => frame.type === 'part' && frame.offset === offset);
      assert.deepEqual(parts.map(frame => frame.agent).sort(), ['body', 'headline', 'labels', 'visual']);
      assert.match(parts.find(frame => frame.agent === 'headline').fields.title, /서울/);
      assert.match(parts.find(frame => frame.agent === 'body').fields.details.join(' '), /GeoNames/);
    }
    assert.equal(result.at(-1).type, 'done');
    const sent = calls.slice(n);
    assert.deepEqual(sent.map(call => call.role), ['visual']);
    assert.doesNotMatch(sent[0].content, /37\.566|126\.9784|sourceId|https?:/);
  } finally { behavior = undefined; }
});

test('rejects unlisted place before generating slide parts', async () => {
  const n = calls.length;
  const result = await events('design', { ...design, deck: { title: 'Untitled', slides: [] },
    prompt: '지도에 미수록공항을 표시하고 미수록공항을 설명하는 PPT를 만들어줘' });
  assert.deepEqual(result.map(frame => frame.type), ['error']);
  assert.match(result[0].error, /장소를 찾지 못했습니다/);
  assert.equal(calls.length, n);
});

test('grounded review cannot replace facts', async () => {
  const text = { ...sample, layout: 'statement', title: '서울', subtitle: '대한민국의 수도', details: ['출처|GeoNames'] };
  behavior = 'grounded';
  try {
    const result = await events('review', { ...review, deck: { ...deck, slides: [sample, text] }, preservePlaceCopy: true,
      measurements: [{ index: 1, feedback: 'Text is clipped', clipped: ['subtitle'] }] });
    assert.deepEqual(result.find(frame => frame.type === 'revision').slide, {
      ...text, layout: 'cards', textScale: { subtitle: .85 },
    });
  } finally { behavior = undefined; }
});
