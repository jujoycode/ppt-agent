import assert from 'node:assert/strict';
import { test } from 'node:test';
import { places } from '@ppt-agent/places';
import { buildPlaceMapSlide } from '../src/place-deck.js';
import { buildMapScene } from '../src/map-scene.js';

test('every bundled place is inside the default map frame', () => {
  for (const place of places) {
    const slide = buildPlaceMapSlide(place, 'peninsula', true);
    assert.deepEqual(slide.map.features[0].position, place.position, place.id);
    const drawn = buildMapScene(slide).items.find(item => item.id === place.id);
    assert.equal(drawn?.label, place.name, place.id);
  }
});
