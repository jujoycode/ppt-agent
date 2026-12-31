import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDeck } from '../src/check-deck.js';

test('missing assets block export with original slide numbers', async () => {
  const deck = { title: 'Briefing', slides: [
    { title: 'Opening' }, { title: 'Photo', photo: { assetId: 'gone', fit: 'contain' } },
    { kind: 'map', title: 'Map', map: { sourceId: 'missing' } },
  ] };
  const { issues } = await checkDeck(deck, { photoStore: { get: async () => undefined } });
  assert.deepEqual(issues.map(({ slideIndex, severity, code }) => [slideIndex, severity, code]),
    [[1, 'error', 'photo-missing'], [2, 'error', 'map-source-missing']]);
});

test('invalid charts report errors without rewriting values', async () => {
  const chart = { type: 'bar', categories: ['A', 'B'], series: [{ name: 'Broken', values: [-2.5] }] };
  const { issues } = await checkDeck({ title: 'Bad data', slides: [{ kind: 'chart', title: 'Broken chart', chart }] });
  assert.equal(issues[0].code, 'data-invalid');
  assert.equal(issues[0].severity, 'error');
  assert.deepEqual(chart.series[0].values, [-2.5]);
});
