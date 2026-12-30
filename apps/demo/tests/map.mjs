import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { startEmbeddedHost } from './embedded-host.mjs';

const group = process.argv.find(arg => arg.startsWith('--group='))?.slice(8);
let host, browser;
before(async () => {
  host = await startEmbeddedHost({ hostEntry: 'tests/map-host.jsx' });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ||
    (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/chromium'),
  args: ['--no-sandbox'] });
});
after(async () => { await browser?.close(); await host?.close(); });

function png(width, height, value) {
  const size = Buffer.alloc(13);
  size.writeUInt32BE(width); size.writeUInt32BE(height, 4); size[8] = 8; size[9] = 0;
  const scan = Buffer.alloc(height * (width + 1), value);
  for (let i = 0; i < height; i++) scan[i * (width + 1)] = 0;
  const chunk = (type, data) => {
    const bytes = Buffer.concat([Buffer.from(type), data]);
    const total = Buffer.alloc(bytes.length + 8);
    total.writeUInt32BE(data.length); bytes.copy(total, 4); total.writeUInt32BE(crc32(bytes), bytes.length + 4);
    return total;
  };
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', size),
    chunk('IDAT', deflateSync(scan)), chunk('IEND', Buffer.alloc(0))]);
}

function scenario(suite, name, fn) {
  if (group && group !== suite) return;
  test(name, async () => {
    const page = await browser.newPage({ viewport: { width: 1450, height: 920 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(2600);
    const requests = [];
    let defer;
    await page.route('**/wms?*', async route => {
      const p = new URL(route.request().url()).searchParams;
      requests.push(p);
      if (p.get('LAYERS') === 'test:peninsula' && defer) await defer;
      if (p.get('LAYERS') === 'test:broken') {
        await route.fulfill({ contentType: 'text/xml', body: '<ServiceException>Layer not found</ServiceException>' });
      } else {
        await route.fulfill({ contentType: 'image/png', body: png(+p.get('WIDTH'), +p.get('HEIGHT'), p.get('LAYERS') === 'test:alternate' ? 180 : 224) });
      }
    });
    try { await fn({ page, requests, open: mode => page.goto(new URL('?mode=' + mode, host.url).href, { waitUntil: 'domcontentloaded' }), delay: value => { defer = value; } }); }
    finally { await page.close(); }
  });
}

scenario('preview', 'preview uses the same map bounds at different sizes', async ({ page, requests, open }) => {
  await open('map');
  await page.locator('.stage [data-map-background]').waitFor();
  await page.locator('.thumb-preview [data-map-background]').waitFor();
  const main = requests.find(p => +p.get('WIDTH') === 1080);
  const thumb = requests.find(p => +p.get('WIDTH') === 216);
  assert.equal(main.get('CRS'), 'EPSG:3857');
  assert.equal(main.get('LAYERS'), 'test:peninsula');
  assert.equal(+main.get('WIDTH') / +main.get('HEIGHT'), 1.6);
  const other = thumb.get('BBOX').split(',').map(Number);
  main.get('BBOX').split(',').map(Number).forEach((value, i) => assert.ok(Math.abs(value - other[i]) < .000001));
  assert.match(await page.locator('.stage').textContent(), /독도/);
  assert.match(await page.locator('.stage').textContent(), /Origin/);
  if (process.env.MAP_SCREENSHOT) await page.locator('.stage .ppt-map-slide').screenshot({ path: process.env.MAP_SCREENSHOT });
});

scenario('preview', 'stale WMS completion cannot replace the selected source', async ({ page, open, delay }) => {
  let release;
  delay(new Promise(resolve => { release = resolve; }));
  const started = page.waitForRequest(request => new URL(request.url()).searchParams.get('LAYERS') === 'test:peninsula');
  await open('probe');
  await started;
  await page.getByRole('button', { name: 'Switch layer' }).click();
  await page.locator('[data-map-background]').waitFor();
  release();
  await page.waitForLoadState('networkidle');
  assert.match(decodeURIComponent(await page.locator('[data-map-background]').getAttribute('href')), /test:alternate/);
});

scenario('preview', 'WMS XML exception and removed source are visible', async ({ page, requests, open }) => {
  await open('probe');
  await page.getByRole('button', { name: 'Broken layer' }).click();
  await page.getByText('Map background could not be loaded.').waitFor();
  const count = requests.length;
  await page.getByRole('button', { name: 'Remove layer' }).click();
  await page.getByText('Map source is not registered.').waitFor();
  assert.equal(requests.length, count);
  assert.equal(await page.locator('[data-map-background]').count(), 0);
});

scenario('preview', 'ordinary slides do not make WMS requests', async ({ page, requests, open }) => {
  await open('text');
  await page.locator('.stage .slide-title').getByText('Text example').waitFor();
  assert.equal(requests.length, 0);
});

scenario('editor', 'installed editor round-trips a map slide', async ({ page, open, requests }) => {
  await open('editor');
  await page.getByRole('button', { name: 'Add slide', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add map slide' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit map slide' });
  await dialog.getByRole('button', { name: 'Add feature' }).click();
  await dialog.getByLabel('Coordinates').fill('127,37.5');
  await dialog.getByRole('button', { name: 'Save slide' }).click();
  await dialog.getByText(/Row 1:/).waitFor();
  await dialog.getByLabel('Coordinates').fill('37.5,127\n37.7,128');
  await dialog.getByLabel('Show aircraft').check();
  const viewport = dialog.getByLabel('Map preview');
  await viewport.locator('.ol-layer canvas').waitFor();
  const initial = requests[0].get('BBOX').split(',').map(Number);
  const box = await viewport.boundingBox();
  const plottedRoute = dialog.locator('.ppt-map-viewport-overlay [data-map-feature] path').first();
  const beforePan = await plottedRoute.getAttribute('d');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 75, box.y + box.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  assert.notEqual(await plottedRoute.getAttribute('d'), beforePan, 'map overlay must move with the view');
  if (process.env.MAP_EDITOR_SCREENSHOT) await dialog.screenshot({ path: process.env.MAP_EDITOR_SCREENSHOT });
  await dialog.getByRole('button', { name: 'Save slide' }).click();
  await page.locator('.stage [data-map-background]').waitFor();
  const saved = JSON.parse(await page.locator('output').textContent()).deck.slides[1].map;
  assert.deepEqual(saved.features[0].points, [{ lat: 37.5, lon: 127 }, { lat: 37.7, lon: 128 }]);
  assert.equal(saved.features[0].showAircraft, true);
  assert.ok(Math.abs(saved.extent[0] + saved.extent[2] - initial[0] - initial[2]) > 1000,
    JSON.stringify({ initial, saved: saved.extent, requests: requests.map(p => p.get('BBOX')) }));
  await page.getByRole('button', { name: 'Options for slide 2' }).click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('map-editor-test')).deck.slides[0].kind === 'map');
  await page.reload();
  await page.locator('.stage [data-map-background]').waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('map-editor-test')).deck.slides[0].map), saved);
  await page.getByRole('button', { name: 'Present' }).click();
  await page.getByRole('dialog', { name: /Presentation/ }).locator('[data-map-background]').waitFor();
});

scenario('editor', 'cancel does not publish map edits', async ({ page, open }) => {
  await open('map');
  await page.getByRole('button', { name: 'Options for slide 1' }).click();
  await page.getByRole('menuitem', { name: 'Edit slide' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit map slide' });
  await dialog.getByLabel('Coordinates').fill('36,126');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.locator('output').textContent(), 'null');
  assert.match(await page.locator('.stage').textContent(), /Origin/);
});

scenario('editor', 'a stale image from the same source does not clear the current WMS error', async ({ page, open }) => {
  await open('map');
  await page.locator('.stage [data-map-background]').waitFor();
  let released;
  const deferred = new Promise(resolve => { released = resolve; });
  const started = page.waitForRequest(request => {
    const url = new URL(request.url());
    const width = +url.searchParams.get('WIDTH');
    return url.pathname === '/wms' && width > 0 && width !== 1080 && width !== 216;
  });
  let latest;
  await page.route('**/wms?*', async route => {
    const params = new URL(route.request().url()).searchParams;
    const width = +params.get('WIDTH');
    if (width === 1080 || width === 216) return route.fallback();
    if (!latest) {
      latest = route.request().url();
      await deferred;
      await route.fulfill({ contentType: 'image/png', body: png(width, +params.get('HEIGHT'), 224) });
    } else {
      await route.fulfill({ contentType: 'text/xml', body: '<ServiceException>New extent failed</ServiceException>' });
    }
  });
  await page.getByRole('button', { name: 'Options for slide 1' }).click();
  await page.getByRole('menuitem', { name: 'Edit slide' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit map slide' });
  const originalRequest = (await started).url();
  const response = page.waitForResponse(r => r.url() === originalRequest);
  try {
    await dialog.locator('button[title="Zoom in"]').click();
    await dialog.getByText('Map background could not be loaded.').waitFor();
  } finally { released(); }
  await response;
  await page.waitForLoadState('networkidle');
  assert.ok(await dialog.getByText('Map background could not be loaded.').isVisible());
});

scenario('editor', 'resizing the dialog does not change the saved geographic bounds', async ({ page, open }) => {
  await open('resize');
  await page.waitForFunction(() => localStorage.getItem('map-resize-test') !== null);
  const original = await page.evaluate(() => JSON.parse(localStorage.getItem('map-resize-test')).deck.slides[0].map.extent);
  await page.getByRole('button', { name: 'Options for slide 1' }).click();
  await page.getByRole('menuitem', { name: 'Edit slide' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit map slide' });
  const viewport = dialog.getByLabel('Map preview');
  await viewport.locator('.ol-layer canvas').waitFor();
  const initialWidth = (await viewport.boundingBox()).width;
  await page.setViewportSize({ width: 930, height: 930 });
  await page.waitForFunction(width => document.querySelector('.ppt-map-target').clientWidth < width - 20, initialWidth);
  await viewport.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await dialog.getByLabel('Title', { exact: true }).fill('Resized map');
  await dialog.getByRole('button', { name: 'Save slide' }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('map-resize-test')).deck.slides[0].title === 'Resized map');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('map-resize-test')).deck.slides[0].map.extent), original);
});

scenario('editor', 'unconfigured host does not expose map creation', async ({ page, open }) => {
  await open('text');
  await page.getByRole('button', { name: 'Add slide', exact: true }).click();
  await page.getByRole('dialog', { name: 'Edit slide' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Add map slide' }).count(), 0);
});

scenario('agent', 'mixed review updates only the target text slide', async ({ page, open }) => {
  const calls = [];
  const review = { score: 60, passed: false, summary: 'Improve title', findings: [{ index: 1, feedback: 'Improve title' }] };
  const revised = { layout: 'statement', theme: 'lavender', title: 'Corrected text', name: 'Corrected text', details: [] };
  await page.route('**/model/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { mode: 'llm', vision: true } });
    const body = route.request().postDataJSON();
    calls.push({ path, body });
    const events = path.endsWith('/design') ? [
      { type: 'plan', operation: 'slide', title: 'Map briefing', count: 1, message: 'Designed' },
      { type: 'part', agent: 'visual', offset: 0, fields: { layout: 'statement', theme: 'lavender' } },
      { type: 'part', agent: 'headline', offset: 0, fields: { title: 'Review this title', name: 'Draft target' } },
      { type: 'part', agent: 'body', offset: 0, fields: { subtitle: 'Test subtitle', details: [] } },
      { type: 'part', agent: 'labels', offset: 0, fields: { kicker: '', footer: '' } },
    ] : body.round === 1 ? [
      { type: 'review', review }, { type: 'stage', stage: 'revise' }, { type: 'revision', index: 1, slide: revised },
    ] : [{ type: 'review', review: { score: 96, passed: true, summary: 'Fits', findings: [] } }];
    await route.fulfill({ contentType: 'application/x-ndjson', body: [...events, { type: 'done' }].map(JSON.stringify).join('\n') });
  });
  await open('agent');
  await page.getByRole('button', { name: 'Slide 4: Draft target' }).click();
  await page.getByLabel('Design prompt').fill('Edit this slide');
  await page.getByRole('button', { name: 'Send prompt' }).click();
  await page.locator('.stage .slide-title').getByText('Corrected text').waitFor();
  await page.waitForFunction(() => JSON.parse(document.querySelector('output').textContent)?.deck.slides[3]?.title === 'Corrected text');
  const finalDeck = JSON.parse(await page.locator('output').textContent()).deck;
  assert.deepEqual(finalDeck.slides.map(slide => slide.title), ['Airspace example', 'Text example', 'Second map', 'Corrected text']);
  assert.deepEqual(finalDeck.slides[0].map, finalDeck.slides[2].map);
  assert.deepEqual(finalDeck.slides[0].map.features[0].position, { lat: 37.5, lon: 127 });
  assert.deepEqual(calls.map(({ path }) => path), ['/model/design', '/model/review', '/model/review']);
  assert.deepEqual(calls[0].body.deck.slides.map(slide => slide.title), ['Airspace example', 'Text example', 'Second map', 'Draft target']);
  assert.equal(calls[0].body.active, 3);
  for (const { body } of calls) assert.ok(body.deck.slides.every(slide => !('map' in slide)));
  const reviews = calls.slice(1).map(entry => entry.body);
  assert.deepEqual(reviews.map(body => body.images.length), [2, 2]);
  assert.deepEqual(reviews.map(body => body.editableSlides), [[1], [1]]);
  assert.equal(reviews[1].previous.findings[0].index, 1);
});

const seoulPrompt = '지도에 서울을 표시하고 서울을 설명하는 PPT를 만들어줘';
const appendSeoul = seoulPrompt.replace('만들어줘', '추가해줘');
const seoulFeature = '[data-map-feature="geonames-1835848"]';
const originalMapPosition = { lat: 37.5, lon: 127 };
const placeFrame = { type: 'map-place', offset: 0, placeId: 'geonames-1835848' };
const placeParts = [
  { type: 'part', agent: 'visual', offset: 1, fields: { layout: 'statement', theme: 'mint' } },
  { type: 'part', agent: 'headline', offset: 1, fields: { title: '서울', name: '서울' } },
  { type: 'part', agent: 'body', offset: 1, fields: { subtitle: '서울: 대한민국의 수도.', details: ['출처|GeoNames'] } },
  { type: 'part', agent: 'labels', offset: 1, fields: { kicker: '장소 소개', footer: '' } },
];
const sendPrompt = async (page, prompt) => {
  await page.getByLabel('Design prompt').fill(prompt);
  await page.getByRole('button', { name: 'Send prompt' }).click();
};
function placeStorageKey(page) {
  const mode = new URL(page.url()).searchParams.get('mode');
  return mode === 'place-local' ? 'place-deck-test' : `${mode}-test`;
}
const readDeck = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).deck, placeStorageKey(page));
const waitForDeck = (page, count) => page.waitForFunction(([key, count]) =>
  JSON.parse(localStorage.getItem(key))?.deck.slides.length === count, [placeStorageKey(page), count]);

async function routePlaceModel(page, { mapFrames = [placeFrame], holdReview, calls = [] } = {}) {
  await page.route('**/model/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { mode: 'llm', vision: true } });
    const body = route.request().postDataJSON();
    calls.push({ path, body });
    const design = path.endsWith('/design');
    if (!design && holdReview) {
      await holdReview;
      return route.abort().catch(() => {});
    }
    const events = design ? [
      { type: 'plan', operation: body.deck.slides.length ? 'append' : 'deck', title: body.deck.slides.length ? body.deck.title : '서울',
        count: 2, message: '서울 지도와 설명을 준비합니다.' },
      ...mapFrames, ...placeParts,
    ] : [{ type: 'review', review: { score: 96, passed: true, summary: 'Fits', findings: [] } }];
    await route.fulfill({ contentType: 'application/x-ndjson', body: [...events, { type: 'done' }].map(JSON.stringify).join('\n') });
  });
}

scenario('place-chat', 'place chat works without an API and with a model', async ({ page, open }) => {
  await routePlaceModel(page);
  for (const mode of ['place-local', 'place-remote']) {
    await open(mode);
    await sendPrompt(page, seoulPrompt);
    await waitForDeck(page, 2);
    await page.locator('.stage ' + seoulFeature).waitFor();
    const { slides: [map, text] } = await readDeck(page);
    assert.equal(map.kind, 'map');
    assert.equal(map.map.sourceId, 'peninsula');
    assert.deepEqual(map.map.features.map(feature => feature.position), [{ lat: 37.566, lon: 126.9784 }]);
    assert.equal(text.kind, undefined);
    assert.equal(text.title, '서울');
    assert.match(text.subtitle, /수도/);
  }
});

scenario('place-chat', 'unexpected place ID leaves the deck unchanged', async ({ page, open }) => {
  for (const frames of [[{ ...placeFrame, placeId: 'oa-rksi' }], [{ ...placeFrame, placeId: 'not-listed' }], [], [placeFrame, placeFrame]]) {
    await routePlaceModel(page, { mapFrames: frames });
    await open('place-remote');
    await waitForDeck(page, 0);
    const errors = page.locator('.chat-error');
    const previous = await errors.count();
    await sendPrompt(page, seoulPrompt);
    await errors.nth(previous).waitFor();
    assert.deepEqual((await readDeck(page)).slides, []);
    await page.unroute('**/model/*');
  }
});

scenario('place-chat', 'stop after map preview keeps the original project', async ({ page, open }) => {
  let release;
  const holdReview = new Promise(resolve => { release = resolve; });
  await routePlaceModel(page, { holdReview });
  try {
    await open('place-stop');
    await waitForDeck(page, 2);
    const original = await readDeck(page);
    await Promise.all([
      page.waitForRequest('**/model/review', { timeout: 4000 }),
      sendPrompt(page, appendSeoul),
    ]);
    await page.locator('.thumb-preview ' + seoulFeature).waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Stop drawing' }).click();
    await page.getByRole('log').getByText(/작업을 중지했습니다/).waitFor();
    assert.deepEqual(await readDeck(page), original);
  } finally { release(); }
});

scenario('place-chat', 'append preserves existing slides and reviews only text', async ({ page, open }) => {
  const calls = [];
  await routePlaceModel(page, { calls });
  await open('place-append');
  await waitForDeck(page, 2);
  const original = await readDeck(page);
  await sendPrompt(page, appendSeoul);
  await waitForDeck(page, 4);
  const { slides } = await readDeck(page);
  assert.deepEqual(slides.slice(0, 2), original.slides);
  assert.deepEqual(slides[0].map.features[0].position, originalMapPosition);
  assert.equal(slides[2].map.features[0].id, 'geonames-1835848');
  assert.equal(slides[3].title, '서울');
  assert.ok(calls[0].body.deck.slides.every(slide => !('map' in slide)));
  assert.deepEqual(calls[1].body.deck.slides.map(slide => slide.title), ['Text example', '서울']);
  assert.deepEqual(calls[1].body.editableSlides, [1]);
  assert.equal(calls[1].body.images.length, 2);
  assert.equal(calls[1].body.preservePlaceCopy, true);
});

scenario('place-chat', 'place preflight keeps the previous deck', async ({ page, open }) => {
  for (const [mode, prompt, count, message] of [
    ['place-no-map', seoulPrompt, 0, /배경/],
    ['place-local', seoulPrompt.replaceAll('서울', '미수록공항'), 0, /찾지 못했습니다/],
    ['place-local', '지도에 서울을 표시해줘', 0, /지도 슬라이드/],
    ['place-full', appendSeoul, 11, /2장 이상/],
    ['place-existing', seoulPrompt, 2, /덮어쓰지 않습니다/],
  ]) {
    await open(mode);
    await waitForDeck(page, count);
    const original = await readDeck(page);
    await sendPrompt(page, prompt);
    await page.locator('.chat-error').filter({ hasText: message }).waitFor();
    assert.deepEqual(await readDeck(page), original);
  }
  await open('place-local');
  await sendPrompt(page, '서울 소개 PPT 1장 만들어줘');
  await waitForDeck(page, 1);
  assert.equal((await readDeck(page)).slides[0].kind, undefined);
});

scenario('place-chat', 'place deck survives reload and exports native marker', async ({ page, open, requests }) => {
  await open('place-local');
  await sendPrompt(page, seoulPrompt);
  await waitForDeck(page, 2);
  const original = await readDeck(page);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('place-deck-test'))?.deck.slides.length === 2);
  await page.reload();
  await waitForDeck(page, 2);
  assert.deepEqual(await readDeck(page), original);
  await page.locator('.stage [data-map-background]').waitFor();
  await page.getByRole('button', { name: 'Options for slide 1' }).click();
  await page.getByRole('menuitem', { name: 'Edit slide' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit map slide' });
  assert.equal(await dialog.getByLabel('Selected feature').inputValue(), 'geonames-1835848');
  assert.equal(await dialog.getByLabel('Label', { exact: true }).inputValue(), '서울');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PPTX' }).click();
  const file = await pending;
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await readFile(await file.path()));
  const map = await zip.file('ppt/slides/slide1.xml').async('string');
  const rels = await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string');
  const text = await zip.file('ppt/slides/slide2.xml').async('string');
  assert.match(map, /<p:pic>/);
  assert.doesNotMatch(rels, /TargetMode="External"/);
  assert.ok(Object.keys(zip.files).some(name => /^ppt\/media\/.+\.png$/.test(name)));
  const objects = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return [...doc.getElementsByTagName('p:sp')].map(node => [
      node.getElementsByTagName('p:cNvPr')[0]?.getAttribute('name'),
      node.getElementsByTagName('a:t')[0]?.textContent ?? null,
    ]);
  }, map);
  assert.ok(objects.some(([name, text]) => name === 'geonames-1835848' && text === null));
  assert.ok(objects.some(([name, text]) => name === 'geonames-1835848:label' && text === '서울'));
  assert.match(text, /대한민국의 수도/);
  assert.match(text, /GeoNames/);
  const bounds = width => requests.find(p => +p.get('WIDTH') === width).get('BBOX').split(',').map(Number);
  bounds(1080).forEach((value, i) => assert.ok(Math.abs(value - bounds(2160)[i]) < .000001));
});

scenario('place-chat', 'new place deck does not export a failed WMS background', async ({ page, open }) => {
  const downloads = [];
  page.on('download', download => downloads.push(download));
  await open('place-broken');
  await sendPrompt(page, seoulPrompt);
  await waitForDeck(page, 2);
  await page.getByRole('button', { name: 'Export PPTX' }).click();
  await page.locator('.toast').getByText('Map background could not be loaded.').waitFor();
  assert.equal(downloads.length, 0);
});

scenario('pptx', 'PPTX preserves map registration and native objects', async ({ page, open, requests }) => {
  await open('pptx');
  await page.locator('.stage [data-map-background]').waitFor();
  const path = await page.locator('.stage [data-map-feature="route-h"] path').getAttribute('d');
  const [webX, webY] = path.slice(1).split('L')[0].split(',').map(Number);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PPTX' }).click();
  const file = await download;
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await readFile(await file.path()));
  const xml = await zip.file('ppt/slides/slide1.xml').async('string');
  const relations = await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string');
  const { imageCount, shapes } = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const first = (node, name) => node?.getElementsByTagName(name)[0];
    const attribute = (node, name) => node?.getAttribute(name);
    return {
      imageCount: doc.getElementsByTagName('p:pic').length,
      shapes: [...doc.getElementsByTagName('p:sp')].map(node => {
        const shapeName = attribute(first(node, 'p:cNvPr'), 'name');
        const path = first(first(node, 'a:custGeom'), 'a:path');
        const off = first(node, 'a:off'), point = first(first(path, 'a:moveTo'), 'a:pt');
        return {
          name: shapeName, custom: Boolean(path), width: Number(attribute(path, 'w')), height: Number(attribute(path, 'h')),
          x: Number(attribute(off, 'x')) + Number(attribute(point, 'x')),
          y: Number(attribute(off, 'y')) + Number(attribute(point, 'y')), text: first(node, 'a:t')?.textContent,
        };
      }),
    };
  }, xml);
  assert.equal(imageCount, 1);
  assert.ok(Object.keys(zip.files).some(name => /^ppt\/media\/.+\.png$/.test(name)));
  assert.doesNotMatch(relations, /TargetMode="External"/);
  const native = names => shapes.filter(shape => names.includes(shape.name) && shape.custom).map(shape => shape.name).sort();
  const expected = ['aircraft-a1', 'area-p1', 'route-h', 'route-v'];
  assert.deepEqual(native(expected), expected);
  const horizontal = shapes.find(shape => shape.name === 'route-h');
  const vertical = shapes.find(shape => shape.name === 'route-v');
  assert.ok(horizontal.height > 0 && vertical.width > 0);
  assert.ok(Math.abs(horizontal.x * 1600 / (13.333333 * 914400) - webX) <= 1);
  assert.ok(Math.abs(horizontal.y * 900 / (7.5 * 914400) - webY) <= 1);
  assert.ok(shapes.some(shape => shape.name === 'origin'));
  assert.ok(shapes.some(shape => shape.text === 'Aircraft A1'));
  assert.match(await zip.file('ppt/slides/slide2.xml').async('string'), /Text example/);
  const exportRequest = requests.find(p => +p.get('WIDTH') === 2160);
  const previewRequest = requests.find(p => +p.get('WIDTH') === 1080);
  assert.ok(exportRequest);
  const exportBounds = exportRequest.get('BBOX').split(',').map(Number);
  previewRequest.get('BBOX').split(',').map(Number).forEach((value, i) => assert.ok(Math.abs(value - exportBounds[i]) < .000001));
});

scenario('pptx', 'WMS failure stops export without a download', async ({ page, open }) => {
  const downloads = [];
  page.on('download', download => downloads.push(download));
  for (const [mode, error] of [['pptx-broken', 'Map background could not be loaded.'], ['pptx-missing', 'Map source is not registered.']]) {
    await open(mode);
    await page.getByRole('button', { name: 'Export PPTX' }).click();
    await page.locator('.toast').getByText(error).waitFor();
    assert.equal(downloads.length, 0);
  }
});
