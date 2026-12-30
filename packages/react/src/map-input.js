import { fromLonLat } from 'ol/proj.js';

const limitLatitude = 85.05112878;
const maxFeatures = 48;
const maxVertices = 2048;
const decimal = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i;
const dms = /^(\d{2})(\d{2})(\d{2}(?:\.\d+)?)([NS])(?:\s*,\s*|\s+)(\d{3})(\d{2})(\d{2}(?:\.\d+)?)([EW])$/i;
const samePoint = (a, b) => a.lat === b.lat && a.lon === b.lon;
const validCoordinate = p => Number.isFinite(p?.lat) && Math.abs(p.lat) <= limitLatitude &&
  Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
const copyCoordinate = ({ lat, lon }) => ({ lat, lon });
const featureId = /^[A-Za-z0-9_-]{1,64}$/;
const colorHex = /^#[0-9a-f]{6}$/i;

function degrees(degree, minute, second, direction) {
  if (+minute >= 60 || +second >= 60) return NaN;
  return (/[SW]/i.test(direction) ? -1 : 1) * (+degree + +minute / 60 + +second / 3600);
}

/** @param {string} input
 * @returns {{ok: true, points: import('./types').LatLon[]} | {ok: false, errors: {row: number, message: string}[]}}
 */
export function parseCoordinateRows(input) {
  const points = [];
  const errors = [];
  input.split(/\r?\n/).forEach((value, index) => {
    const row = value.trim();
    if (!row) return;
    const dd = decimal.exec(row);
    const parts = dd ? null : dms.exec(row);
    const point = dd ? { lat: +dd[1], lon: +dd[2] } : parts ? {
      lat: degrees(parts[1], parts[2], parts[3], parts[4]),
      lon: degrees(parts[5], parts[6], parts[7], parts[8]),
    } : null;
    if (!validCoordinate(point)) errors.push({ row: index + 1, message: 'Enter latitude, longitude or a compact DMS pair.' });
    else if (points.length === maxVertices) errors.push({ row: index + 1, message: `Enter at most ${maxVertices} coordinates.` });
    else points.push(point);
  });
  if (!points.length && !errors.length) errors.push({ row: 1, message: 'Enter at least one coordinate.' });
  return errors.length ? { ok: false, errors } : { ok: true, points };
}

const orientation = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const onSegment = (a, b, c) => c.every((n, i) => n >= Math.min(a[i], b[i]) && n <= Math.max(a[i], b[i]));
function intersects(a, b, c, d) {
  const x = orientation(a, b, c), y = orientation(a, b, d);
  const u = orientation(c, d, a), v = orientation(c, d, b);
  return (x === 0 && onSegment(a, b, c)) || (y === 0 && onSegment(a, b, d)) ||
    (u === 0 && onSegment(c, d, a)) || (v === 0 && onSegment(c, d, b)) ||
    (x * y < 0 && u * v < 0);
}

function simplePolygon(points) {
  if (points.length < 3) return false;
  const projected = points.map(({ lat, lon }) => fromLonLat([lon, lat]));
  let area = 0;
  for (let i = 0; i < projected.length; i++) {
    const a = projected[i], b = projected[(i + 1) % projected.length];
    if (samePoint(points[i], points[(i + 1) % points.length])) return false;
    area += orientation(projected[0], a, b);
    for (let j = i + 2; j < projected.length; j++) {
      if (i === 0 && j === projected.length - 1) continue;
      if (intersects(a, b, projected[j], projected[(j + 1) % projected.length])) return false;
    }
  }
  return area !== 0;
}

function altitude(value) {
  return typeof value === 'string' && value.trim() ? { altitude: value.trim().slice(0, 80) } : {};
}

function normalizeFeature(item, allowance) {
  if (typeof item?.id !== 'string' || !featureId.test(item.id) ||
      typeof item.label !== 'string' || !item.label.trim() ||
      typeof item.color !== 'string' || !colorHex.test(item.color)) return null;
  const common = { id: item.id, label: item.label.trim().slice(0, 80), color: item.color };
  switch (item.kind) {
    case 'point':
    case 'aircraft': {
      if (!validCoordinate(item.position)) return null;
      if (item.kind === 'point') return { ...common, kind: 'point', position: copyCoordinate(item.position) };
      if (item.headingDeg !== undefined && (!Number.isFinite(item.headingDeg) || item.headingDeg < 0 || item.headingDeg >= 360)) return null;
      return { ...common, kind: 'aircraft', position: copyCoordinate(item.position),
        ...(item.headingDeg === undefined ? {} : { headingDeg: item.headingDeg }) };
    }
    case 'circle':
      return validCoordinate(item.center) && Number.isFinite(item.radiusNm) && item.radiusNm > 0 && item.radiusNm <= 5400
        ? { ...common, kind: 'circle', center: copyCoordinate(item.center), radiusNm: item.radiusNm, ...altitude(item.altitude) }
        : null;
    case 'route':
    case 'polygon': {
      const vertices = item.points;
      if (!Array.isArray(vertices) || vertices.length < 2 || vertices.length > allowance || !vertices.every(validCoordinate)) return null;
      if (item.kind === 'route') {
        if (!vertices.some(p => !samePoint(p, vertices[0]))) return null;
        return { ...common, kind: 'route', points: vertices.map(copyCoordinate), showAircraft: item.showAircraft === true };
      }
      const points = samePoint(vertices[0], vertices.at(-1)) ? vertices.slice(0, -1) : vertices;
      return simplePolygon(points) ? { ...common, kind: 'polygon', points: points.map(copyCoordinate), ...altitude(item.altitude) } : null;
    }
    default: return null;
  }
}

/** @param {unknown} input @returns {import('./types').MapFeature | null} */
export function normalizeMapFeature(input) {
  return normalizeFeature(input, maxVertices);
}

/** @param {unknown} input @returns {import('./types').MapData | null} */
export function normalizeMapData(input) {
  if (!input || typeof input !== 'object') return null;
  const { sourceId, extent, features, showReferenceLabels } = /** @type {Partial<import('./types').MapData>} */ (input);
  if (typeof sourceId !== 'string' || !sourceId.trim() ||
      !Array.isArray(extent) || extent.length !== 4 || !extent.every(Number.isFinite) ||
      !(extent[2] > extent[0] && extent[3] > extent[1]) ||
      !Array.isArray(features) || features.length > maxFeatures) return null;
  const ids = new Set();
  const normalized = [];
  let allowance = maxVertices;
  for (const item of features) {
    const feature = normalizeFeature(item, allowance);
    if (!feature || ids.has(feature.id)) return null;
    ids.add(feature.id);
    if ('points' in feature) allowance -= item.points.length;
    normalized.push(feature);
  }
  return { sourceId, extent: [...extent], features: normalized, showReferenceLabels: showReferenceLabels !== false };
}

/** @param {import('./types').Slide | null | undefined} slide @returns {slide is import('./types').MapSlide} */
export function isMapSlide(slide) {
  return slide?.kind === 'map';
}
