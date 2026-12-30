import assert from 'node:assert/strict';
import test from 'node:test';
import * as projection from '../src/map-agent-deck.js';

const map = title => ({ kind: 'map', title, subtitle: 'private map annotation', map: {
  sourceId: 'private-wms', extent: [1, 2, 3, 4], features: [{ position: { lat: 37.1, lon: 127.2 } }],
} });
const mixedDeck = { title: 'Briefing', slides: [map('A'), { title: 'B' }, map('C'), { title: 'D' }] };

test('review indices round-trip across interleaved map slides', () => {
  const draft = projection.designContextDeck(mixedDeck);
  assert.deepEqual(draft.slides.map(slide => slide.title), ['A', 'B', 'C', 'D']);
  for (const slide of [draft.slides[0], draft.slides[2]]) {
    assert.equal('map' in slide, false);
    assert.equal('subtitle' in slide, false);
  }
  const review = projection.reviewContextDeck(mixedDeck, [3]);
  assert.deepEqual(review.deck.slides.map(slide => slide.title), ['B', 'D']);
  assert.deepEqual(review.editableSlides, [1]);
  assert.equal(review.toWire(3), 1);
  assert.equal(review.fromWire(1), 3);
  assert.throws(() => review.toWire(2));
  assert.throws(() => review.fromWire(2));
  assert.throws(() => review.fromWire('1'));
});

test('unsafe plans keep map slides out of automatic replacement', () => {
  assert.throws(() => projection.assertMapSafePlan(mixedDeck, 0, 'slide'), /map/i);
  assert.throws(() => projection.assertMapSafePlan(mixedDeck, 3, 'deck'), /map/i);
  assert.doesNotThrow(() => projection.assertMapSafePlan(mixedDeck, 0, 'append'));
  assert.doesNotThrow(() => projection.assertMapSafePlan(mixedDeck, 3, 'slide'));
});
