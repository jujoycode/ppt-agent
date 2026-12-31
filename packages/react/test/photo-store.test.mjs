import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionPhotoStore, photoMime } from '../src/photo-store.js';

test('photo keys stay project scoped even when names match', async () => {
  const first = createSessionPhotoStore(), second = createSessionPhotoStore();
  const a = new Blob(['first']), b = new Blob(['second']);
  await first.putMany([{ id: 'same', blob: a }]);
  await second.putMany([{ id: 'same', blob: b }]);
  assert.equal(await (await first.get('same')).text(), 'first');
  await first.removeMany(['same']);
  assert.equal(await first.get('same'), undefined);
  assert.equal(await (await second.get('same')).text(), 'second');
});

test('photo sniffing refuses mislabeled and truncated files', async () => {
  assert.equal(await photoMime(new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])])), 'image/png');
  assert.equal(await photoMime(new Blob([new Uint8Array([255, 216, 255])])), 'image/jpeg');
  assert.equal(await photoMime(new Blob(['<svg/>'], { type: 'image/png' })), undefined);
  assert.equal(await photoMime(new Blob([new Uint8Array([137, 80])])), undefined);
});
