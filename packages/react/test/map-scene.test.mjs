import assert from 'node:assert/strict';
import test from 'node:test';
import { fromLonLat, toLonLat } from 'ol/proj.js';
import { getDistance } from 'ol/sphere.js';
import * as scene from '../src/map-scene.js';

const geo = ([lon, lat]) => ({ lat, lon });
const meter = position => geo(toLonLat(position));
const make = (kind, fields) => ({ id: kind, label: kind, color: '#21748d', kind, ...fields });
const build = (extent, features) => scene.buildMapScene({ kind: 'map', title: 'Map', map: { sourceId: 'wms', extent, features, showReferenceLabels: false } });
const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, `${actual} differs from ${expected}`);

test('default extent fits the peninsula and islands', () => {
  const extent = scene.defaultMapExtent();
  for (const place of [[129.8, 43], [126.53, 33.45], [131.86956, 37.24078]]) {
    const [x, y] = fromLonLat(place);
    assert.ok(x > extent[0] && x < extent[2] && y > extent[1] && y < extent[3]);
  }
});

test('projected center lands at the same slide position', () => {
  const extent = [-8, -5, 8, 5];
  const chart = build(extent, [make('point', { position: meter([0, 0]) }), make('point', { id: 'north', position: meter([0, 3]) })]);
  close(chart.items[0].position[0], 596);
  close(chart.items[0].position[1], 489.5);
  assert.ok(chart.items[1].position[1] < chart.items[0].position[1]);
});

test('concave polygon clips into disconnected parts', () => {
  const points = [[-6, -3], [-3, -3], [-3, 8], [3, 8], [3, -3], [6, -3], [6, 10], [-6, 10]].map(meter);
  const { items: [area], frame } = build([-8, -5, 8, 5], [make('polygon', { points })]);
  assert.equal(area.polygons.length, 2);
  for (const [ring] of area.polygons) {
    assert.deepEqual(ring[0], ring.at(-1));
    for (const [x, y] of ring) assert.ok(x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height);
  }
});

test('route segments and aircraft retain direction after clipping', () => {
  const points = [[-2, -3], [-11, -3], [-11, 2], [2, 2], [2, 2]].map(meter);
  const { items: [route, aircraft], frame } = build([-8, -5, 8, 5], [make('route', { points, showAircraft: true })]);
  assert.equal(route.paths.length, 2);
  close(route.paths[0].at(-1)[0], frame.x);
  close(route.paths[1][0][0], frame.x);
  assert.deepEqual(aircraft.position, route.paths[1].at(-1));
  close(aircraft.headingDeg, 90);
});

test('circle fill extends toward an enclosed pole', () => {
  for (const hemisphere of [1, -1]) {
    const [_, lowY] = fromLonLat([0, 84 * hemisphere]);
    const [__, highY] = fromLonLat([0, 85 * hemisphere]);
    const extent = [-700000, Math.min(lowY, highY), 700000, Math.max(lowY, highY)];
    const { frame, items } = build(extent, [make('circle', { center: geo([0, 80 * hemisphere]), radiusNm: 1000 })]);
    assert.equal(items.length, 1, 'interior is present even when the perimeter is outside the view');
    const ring = items[0].polygons[0][0];
    close(Math.min(...ring.map(p => p[0])), frame.x);
    close(Math.max(...ring.map(p => p[0])), frame.x + frame.width);
    close(Math.min(...ring.map(p => p[1])), frame.y);
    close(Math.max(...ring.map(p => p[1])), frame.y + frame.height);
  }
});

test('circle radius is geodesic', () => {
  const extent = scene.defaultMapExtent();
  const center = [127, 37];
  const { items: [circle], frame } = build(extent, [make('circle', { center: geo(center), radiusNm: 40 })]);
  for (const [x, y] of circle.polygons[0][0]) {
    const lonLat = toLonLat([extent[0] + (x - frame.x) / frame.width * (extent[2] - extent[0]),
      extent[3] - (y - frame.y) / frame.height * (extent[3] - extent[1])]);
    close(getDistance(center, lonLat), 74_080, 1);
  }
});
