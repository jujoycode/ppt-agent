import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSlide } from '../src/deck.js';
import * as mapInput from '../src/map-input.js';

const point = (lat, lon) => ({ lat, lon });
const style = { id: 'area', label: 'Example', color: '#21748d' };
const base = { sourceId: 'test', extent: [0, 0, 1600, 1000], features: [], showReferenceLabels: true };
const slide = map => ({ kind: 'map', title: 'Airspace', map });

test('coordinate rows are atomic and never swapped', () => {
  assert.deepEqual(mapInput.parseCoordinateRows('37.5,127\n373000N 1270000E\n373000S 1270000W\n45,60'), {
    ok: true, points: [point(37.5, 127), point(37.5, 127), point(-37.5, -127), point(45, 60)],
  });
  const result = mapInput.parseCoordinateRows('37.5,127\r\n\r\n127,37.5');
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors.map(error => error.row), [3]);
  assert.equal('points' in result, false);
});

test('coordinates formatted by JavaScript stay editable after reopening', () => {
  const points = [point(0.0000001, 127), point(-0.000000001, 0.00000002)];
  const serialized = points.map(({ lat, lon }) => `${lat},${lon}`).join('\n');
  assert.deepEqual(mapInput.parseCoordinateRows(serialized), { ok: true, points });
});

test('coordinate parser rejects invalid numbers, DMS fields, and arc instructions', () => {
  for (const input of ['Infinity,127', '37.5,181', '90,127', '376000N 1270000E', '373060N 1270000E', '373000N 1270000E - 3 NM arc', '   ']) {
    assert.equal(mapInput.parseCoordinateRows(input).ok, false, input);
  }
});

test('map data survives project normalization without changing stored coordinates', () => {
  const route = { ...style, kind: 'route', points: [point(37.5, 127), point(37.7, 128), point(37.7, 128)], showAircraft: true };
  const map = { ...base, features: [route] };
  const restored = normalizeSlide(JSON.parse(JSON.stringify(slide(map))));
  assert.equal(restored.kind, 'map');
  assert.deepEqual(restored.map, map);
  assert.equal(normalizeSlide({ title: 'Cover', layout: 'cover' }).layout, 'cover');
  assert.equal(normalizeSlide({ title: 'Text' }).kind, undefined);
});

test('map normalization rejects degenerate or self-crossing shapes without discarding the type', () => {
  const p = (lat, lon) => point(lat, lon);
  const cases = [
    { ...style, kind: 'polygon', points: [p(36, 126), p(37, 127), p(36, 127), p(37, 126)] },
    { ...style, kind: 'polygon', points: [p(36, 126), p(36, 127), p(36, 128)] },
    { ...style, kind: 'route', points: [p(36, 126), p(36, 126)], showAircraft: false },
    { ...style, kind: 'circle', center: p(36, 126), radiusNm: 0 },
  ];
  for (const shape of cases) assert.equal(normalizeSlide(slide({ ...base, features: [shape] })), null, shape.kind);
  assert.equal(normalizeSlide(slide({ ...base, extent: [1600, 0, 0, 1000] })), null);
  const start = p(36, 126);
  const valid = { ...style, kind: 'polygon', points: [start, p(36, 127), p(37, 127), start] };
  assert.deepEqual(normalizeSlide(slide({ ...base, features: [valid] })).map.features[0].points, valid.points.slice(0, -1));
});
