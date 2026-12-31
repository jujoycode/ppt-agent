import { strict as assert } from 'node:assert';
import { chromium } from 'playwright-core';
import { startEmbeddedHost } from './embedded-host.mjs';

// Install the registry files into a separate host. The host owns its
// entry, shadcn primitives, Tailwind stylesheet, alias, API and deployment path.
let server, browser;
try {
  server = await startEmbeddedHost();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1520, height: 820 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const errors = [];
  const calls = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) errors.push('Unexpected API request');
  });
  await page.route('**/company/slides/*', async route => {
    const request = route.request();
    calls.push([new URL(request.url()).pathname, request.headers()['x-host']]);
    if (request.url().endsWith('/status')) return route.fulfill({ json: { mode: 'llm', vision: true } });
    const body = request.postDataJSON();
    const events = [];
    if (request.url().endsWith('/design')) {
      if (body.prompt === 'pending') return;
      if (body.prompt === 'fail') return route.fulfill({ status: 503, json: { message: 'Generation stopped' } });
      events.push({ type: 'plan', count: 1, operation: 'deck', title: 'Remote deck', message: 'Designed' });
      for (const [agent, fields] of Object.entries({
        visual: { layout: 'cover', theme: 'photo' },
        headline: { title: 'From the host', name: 'One' },
        body: { subtitle: 'Review this', details: [] },
        labels: { kicker: '', footer: '' },
      })) events.push({ type: 'part', offset: 0, agent, fields });
    } else {
      if (!body.images?.[0]?.startsWith('data:image/jpeg;')) errors.push('Missing review image');
      events.push({ type: 'review', review: { score: 96, passed: true, summary: 'Fits', findings: [] } });
    }
    events.push({ type: 'done' });
    await route.fulfill({ contentType: 'application/x-ndjson', body: events.map(e => JSON.stringify(e)).join('\n') });
  });
  await page.goto(server.url, { waitUntil: 'networkidle' });
  const one = page.locator('.one');
  const two = page.locator('.two');
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const menu = name => page.getByRole('menuitem', { name, exact: true });
  const output = page.locator('output');
  const titles = async () => page.locator('.stage .slide-title').allTextContents();
  assert.equal(await output.textContent(), 'No edits');
  assert.deepEqual(await titles(), ['First', 'The Art of\nSlow Travel.']);
  assert.equal(await one.locator('.mobile-tabs').isVisible(), false);
  assert.equal(await two.locator('.mobile-tabs').isVisible(), true);
  assert.equal(await page.locator('#outside').evaluate(el => getComputedStyle(el).display), 'inline-block');
  assert.equal(await two.locator('.stage img').evaluate(img => img.naturalWidth > 0), true);
  assert.ok(await page.evaluate(async () => {
    const fonts = await document.fonts.load('800 16px "PPT Agent Manrope"');
    return fonts.some(font => font.status === 'loaded');
  }));
  await page.locator('#outside').press('ArrowRight');
  assert.deepEqual(await titles(), ['First', 'The Art of\nSlow Travel.']);
  await one.locator('.canvas-panel').press('ArrowRight');
  assert.deepEqual(await titles(), ['Second', 'The Art of\nSlow Travel.']);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await button(two, 'Replay').click();
  await two.locator('.drawing-cursor[data-mode="type"]').first().waitFor();
  assert.equal(await two.locator('.drawing-cursor').count(), 4);
  assert.equal(await one.locator('.drawing-cursor').count(), 0);
  await button(two, 'Stop').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await button(one, 'Options for slide 2').click();
  await menu('Edit slide').click();
  await page.getByLabel('Headline').fill('Edited');
  await page.getByRole('combobox', { name: 'Theme' }).click();
  await page.getByRole('option', { name: 'Mint' }).click();
  await button(page, 'Save slide').click();
  const project = JSON.parse(await output.textContent());
  assert.equal(project.deck.slides[1].title, 'Edited');
  assert.equal(project.deck.slides[1].theme, 'mint');
  await page.locator('#switch').click();
  assert.equal((await titles())[0], 'First');
  await page.waitForFunction(() => localStorage.getItem('beta') !== null);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.beta).deck.slides[1].title), 'Second');
  await page.locator('#switch').click();
  await button(one, 'Next slide').click();
  assert.equal((await titles())[0], 'Edited');
  await button(one, 'First deck').click();
  await menu('Rename deck').click();
  await page.getByLabel('Deck name').fill('New name');
  await button(page, 'Save name').click();
  await button(one, 'New name').waitFor();

  await button(one, 'Present').click();
  await page.getByRole('dialog', { name: /Presentation/ }).waitFor();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('.presentation-controls span').textContent(), '1 / 2');
  await page.keyboard.press('Escape');
  await button(one, 'Next slide').click();

  await button(two, 'Chat').click();
  await two.getByRole('complementary', { name: 'Design chat' }).getByRole('button', { name: 'New deck' }).click();
  await two.getByLabel('Design prompt').fill('compose');
  await button(two, 'Send prompt').click();
  await two.locator('.stage .slide-title').filter({ hasText: 'From the host' }).waitFor();
  await button(two, 'Replay').waitFor();
  assert.deepEqual(calls, ['status', 'design', 'review'].map(path => ['/company/slides/' + path, 'custom']));
  assert.deepEqual(await titles(), ['Edited', 'From the host']);
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), ['alpha', 'beta']);
  assert.equal(JSON.parse(await output.textContent()).deck.title, 'New name');
  const download = page.waitForEvent('download');
  await button(two, 'Export PPTX').click();
  assert.equal((await download).suggestedFilename(), 'Remote deck.pptx');

  await button(two, 'Chat').click();
  await two.getByLabel('Design prompt').fill('fail');
  await button(two, 'Send prompt').click();
  await two.getByText('Generation stopped', { exact: true }).waitFor();
  assert.equal(calls.filter(([path]) => path.endsWith('/design')).length, 2);
  assert.deepEqual(await titles(), ['Edited', 'From the host']);
  await two.getByLabel('Design prompt').fill('pending');
  const failed = page.waitForEvent('requestfailed', request => request.url().endsWith('/design'));
  const started = page.waitForRequest(request => request.url().endsWith('/design'));
  await button(two, 'Send prompt').click();
  await started;
  await page.locator('#outside').click();
  await failed;
  assert.equal(await two.count(), 0);
  await page.locator('#outside').click();
  await button(two, 'Chat').click();
  await two.getByText('AI Designer', { exact: true }).waitFor();
  assert.equal(calls.filter(([path]) => path.endsWith('/status')).length, 1);
  assert.deepEqual(errors, []);
  console.log('PASS registry source install, composed React host, Live Draw, dialogs, storage, API, screenshots, PPTX and unmount.');
} finally {
  await browser?.close();
  await server?.close();
}
