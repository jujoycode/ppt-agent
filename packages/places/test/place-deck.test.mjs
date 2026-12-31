import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeExplanation, places, resolvePlaceDeckRequest } from '../index.js';

const mixed = (place, count = '') => `지도에 ${place}을 표시하고 ${place}을 설명하는 PPT를 ${count} 만들어줘`;
const resolve = (prompt, existing = 0) => resolvePlaceDeckRequest(prompt, existing, 12);

test('Seoul requests use the published reference point', () => {
  for (const prompt of [mixed('서울'), '지도에서 서울에 표시하고 서울에 대한 설명을 ppt로 만들어봐']) {
    const plan = resolve(prompt);
    assert.equal(plan.kind, 'place');
    assert.equal(plan.place.id, 'geonames-1835848');
    assert.deepEqual(plan.place.position, { lat: 37.566, lon: 126.9784 });
    assert.equal(plan.operation, 'deck');
    assert.equal(plan.count, 2);
  }
});

test('civil airport aliases and codes resolve to the same point', () => {
  for (const name of ['인천국제공항', '인천 국제 공항', 'icn', 'ＲＫＳＩ']) {
    const { place } = resolve(mixed(name));
    assert.equal(place.id, 'oa-rksi');
    assert.deepEqual(place.position, { lat: 37.469101, lon: 126.450996 });
  }
  assert.equal(resolve('Mark ICN on the map and explain it in a presentation').place.id, 'oa-rksi');
  assert.equal(resolve(mixed('평양')).place.id, 'geonames-1871859');
  assert.equal(resolve(mixed('평양')).place.country, 'KP');
});

test('unlisted airport does not become a city', () => {
  assert.equal(resolve(mixed('서울 가상공항')).reason, 'unknown');
  assert.equal(resolve('지도에 서울 가상공항 위치를 보여주고 서울 가상공항을 설명하는 PPT를 만들어줘').kind, 'rejected');
  assert.equal(resolve(mixed('미수록공항')).reason, 'unknown');
});

test('map and explanation must name the same place', () => {
  assert.equal(resolve('지도에 서울을 표시하고 부산을 설명하는 PPT').reason, 'multiple');
  assert.equal(resolve('Mark Seoul on the map, then explain Busan in a PPT.').reason, 'multiple');
  assert.equal(resolve('Mark Seoul on the map and explain it, then mark Busan on the map.').kind, 'rejected');
  assert.equal(resolve(mixed('서울과 부산')).reason, 'multiple');
  assert.equal(resolve(mixed('서울, 미수록도시')).kind, 'rejected');
  assert.equal(resolve('지도에 서울을 표시하고 가상도시를 설명하는 PPT').kind, 'rejected');
});

test('a city name shared across regions requires a qualified name', () => {
  assert.equal(resolve(mixed('광주')).reason, 'ambiguous');
  assert.match(resolve(mixed('광주')).message, /경기/);
  assert.notEqual(resolve(mixed('경기 광주')).place.id, resolve(mixed('광주광역시')).place.id);
  assert.equal(resolve(mixed('전라남도 순천')).place?.country, 'KR');
  assert.equal(resolve(mixed('평안남도 순천')).place?.country, 'KP');
});

test('map subjects do not turn text-only presentations into location requests', () => {
  assert.equal(resolve('서울 소개 PPT').kind, 'text');
  assert.equal(resolve('지도 제작의 역사 발표').kind, 'text');
  assert.equal(resolve('지도 슬라이드 만드는 법을 설명하는 PPT').kind, 'text');
  assert.equal(resolve('지도에 서울을 표시해줘').reason, 'map-only');
});

test('map counts toward append capacity', () => {
  const prompt = mixed('서울').replace('만들어줘', '추가해줘');
  assert.equal(resolve(prompt, 10).count, 2);
  assert.equal(resolve(prompt, 10).operation, 'append');
  assert.equal(resolve(prompt, 11).reason, 'capacity');
  assert.equal(resolve(mixed('서울'), 1).reason, 'needs-append');
  assert.equal(resolve(`${mixed('서울')}. 기존 덱에 추가 말고 새 덱으로 만들어줘`, 1).reason, 'needs-append');
  for (const count of [1, 13]) assert.equal(resolve(mixed('서울', `${count}장`)).reason, 'capacity');
  for (const count of [3, 12]) assert.equal(resolve(mixed('서울', `${count}장`)).count, count);
  assert.equal(resolve(mixed('서울', '2.5장')).reason, 'capacity');
});

test('explanation always includes grounded copy and visible source', () => {
  const { place } = resolve(mixed('서울'));
  for (const count of [1, 2, 11]) {
    const slides = placeExplanation(place, count, true);
    assert.equal(slides.length, count);
    assert.equal(new Set(slides.map(s => s.title)).size, count);
    assert.match(slides[0].subtitle, /수도/);
    assert.match(slides[0].details.join(' '), /GeoNames/);
    assert.doesNotMatch(JSON.stringify(slides), /37\.566|126\.9784/);
  }
});

test('released records can be attributed and have valid point coordinates', () => {
  const ids = new Set(), codes = new Set();
  for (const entry of places) {
    assert.ok(!ids.has(entry.id), entry.id);
    ids.add(entry.id);
    for (const code of Object.values(entry.codes ?? {})) {
      assert.ok(!codes.has(code), code);
      codes.add(code);
    }
    assert.ok(Number.isFinite(entry.position.lat) && Math.abs(entry.position.lat) <= 90, entry.id);
    assert.ok(Number.isFinite(entry.position.lon) && Math.abs(entry.position.lon) <= 180, entry.id);
    assert.match(entry.source.url, /^https:\/\//);
    assert.match(entry.source.asOf, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.source.name && entry.name && entry.englishName && entry.region);
  }
});
