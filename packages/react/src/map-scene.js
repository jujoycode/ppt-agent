import { fromLonLat } from 'ol/proj.js';
import { getDistance, offset } from 'ol/sphere.js';
import polygonClipping from 'polygon-clipping';

/** @typedef {[number, number]} XY */
/** @typedef {import('./types').MapExtent} MapExtent */
/** @typedef {{id: string, label: string, color: string, labelPosition: XY}} SceneAppearance */
/** @typedef {SceneAppearance & (
 *   {kind: 'point' | 'aircraft', position: XY, outline: XY[], headingDeg?: number} |
 *   {kind: 'route', paths: XY[][], waypoints: XY[]} |
 *   {kind: 'polygon' | 'circle', polygons: XY[][][]}
 * )} MapSceneItem */
/** @typedef {{id: string, label: string, kind: import('./types').MapFeature['kind'], color: string, altitude?: string}} MapLegendRow */

export const MAP_FRAME = { x: 56, y: 152, width: 1080, height: 675 };
export const mapKindName = { point: 'Position', route: 'Route', polygon: 'Airspace', circle: 'Radius', aircraft: 'Aircraft' };
const mapRatio = MAP_FRAME.width / MAP_FRAME.height;
const nauticalMile = 1852;
const radians = Math.PI / 180;
const worldWidth = 2 * fromLonLat([180, 0])[0];
const sameXY = (a, b) => a[0] === b[0] && a[1] === b[1];
const project = ({ lon, lat }) => fromLonLat([lon, lat]);
const references = [
  { id: ':jeju', label: '제주도', position: { lon: 126.53, lat: 33.45 }, color: '#284b55' },
  { id: ':dokdo', label: '독도', position: { lon: 131.86956, lat: 37.24078 }, color: '#284b55' },
];
const pointOutline = [[0, -6], [6, 0], [0, 6], [-6, 0]];
const aircraftOutline = [[0, -13], [2, -9], [2, -3], [11, 2], [11, 5], [2, 2], [2, 8], [5, 10], [5, 12], [0, 10], [-5, 12], [-5, 10], [-2, 8], [-2, 2], [-11, 5], [-11, 2], [-2, -3], [-2, -9]];
const neutralAircraft = [[-10, -2], [-4, -2], [-2, -7], [2, -7], [4, -2], [10, -2], [10, 2], [4, 2], [2, 7], [-2, 7], [-4, 2], [-10, 2]];

const right = MAP_FRAME.x + MAP_FRAME.width;
const bottom = MAP_FRAME.y + MAP_FRAME.height;
const sceneRing = [[MAP_FRAME.x, MAP_FRAME.y], [right, MAP_FRAME.y], [right, bottom], [MAP_FRAME.x, bottom], [MAP_FRAME.x, MAP_FRAME.y]];

/** @param {XY[]} outline @returns {XY[]} */
export function clipMapSymbol(outline) {
  if (outline.every(([x, y]) => x >= MAP_FRAME.x && x <= right && y >= MAP_FRAME.y && y <= bottom)) return outline;
  return polygonClipping.intersection([outline], [sceneRing])[0]?.[0] ?? [];
}

/** @param {SceneAppearance} item */
export function mapLabelBox(item) {
  const width = Math.max(30, Math.min(320, item.label.length * 20));
  return { width, x: Math.max(MAP_FRAME.x + 3, Math.min(right - width - 3, item.labelPosition[0])),
    baseline: Math.max(MAP_FRAME.y + 22, Math.min(bottom - 5, item.labelPosition[1])) };
}

export function mapLegendRow(index, count) {
  const columns = count > 24 ? 3 : count > 12 ? 2 : 1;
  const rows = Math.ceil(count / columns);
  const spacing = Math.min(57, 610 / Math.max(1, rows));
  const width = 360 / columns;
  return { x: 1170 + Math.floor(index / rows) * width, y: 225 + index % rows * spacing,
    width, compact: columns > 1, size: Math.min(columns > 1 ? 13 : 21, spacing * .53) };
}

/** @param {MapExtent} extent @returns {MapExtent} */
export function fitMapExtent(extent) {
  const [minX, minY, maxX, maxY] = extent;
  const width = maxX - minX, height = maxY - minY;
  const delta = width - height * mapRatio;
  if (Math.abs(delta) <= width * 1e-12) return extent;
  if (delta < 0) return [minX + delta / 2, minY, maxX - delta / 2, maxY];
  return [minX, minY - delta / (2 * mapRatio), maxX, maxY + delta / (2 * mapRatio)];
}

/** @returns {MapExtent} */
export function defaultMapExtent() {
  const [minX, minY] = fromLonLat([117.5, 32.85]);
  const [maxX, maxY] = fromLonLat([137.3, 43.3]);
  return fitMapExtent([minX, minY, maxX, maxY]);
}

/** @param {XY} a @param {XY} b @param {MapExtent} box @returns {[XY, XY] | null} */
function clipSegment(a, b, box) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const sides = [-dx, dx, -dy, dy];
  const gaps = [a[0] - box[0], box[2] - a[0], a[1] - box[1], box[3] - a[1]];
  let start = 0, end = 1;
  for (let i = 0; i < 4; i++) {
    if (sides[i] === 0) {
      if (gaps[i] < 0) return null;
      continue;
    }
    const ratio = gaps[i] / sides[i];
    if (sides[i] < 0) start = Math.max(start, ratio);
    else end = Math.min(end, ratio);
    if (start >= end) return null;
  }
  return [start === 0 ? a : [a[0] + dx * start, a[1] + dy * start],
    end === 1 ? b : [a[0] + dx * end, a[1] + dy * end]];
}

function clipRoute(points, box) {
  const paths = [];
  let current;
  for (let i = 1; i < points.length; i++) {
    if (sameXY(points[i - 1], points[i])) continue;
    const segment = clipSegment(points[i - 1], points[i], box);
    if (!segment) { current = undefined; continue; }
    if (current && sameXY(current.at(-1), segment[0])) current.push(segment[1]);
    else { current = segment; paths.push(current); }
  }
  return paths;
}

function circleCopies(center, radiusNm, extent) {
  const origin = [center.lon, center.lat];
  const radius = radiusNm * nauticalMile;
  const ring = [];
  let previous = center.lon;
  for (let i = 0; i < 96; i++) {
    const [lon, lat] = offset(origin, radius, i / 96 * 2 * Math.PI);
    previous = lon + Math.round((previous - lon) / 360) * 360;
    ring.push(fromLonLat([previous, lat]));
  }
  const pole = Math.sign(center.lat);
  const first = ring[0];
  if (pole && getDistance(origin, [center.lon, pole * 90]) < radius) {
    // The boundary winds around the pole. Close toward the pole, not directly across longitude.
    const endX = first[0] + Math.round((ring.at(-1)[0] - first[0]) / worldWidth) * worldWidth;
    const cap = pole * Math.max(Math.abs(extent[1]), Math.abs(extent[3]), ...ring.map(p => Math.abs(p[1])));
    ring.push([endX, first[1]], [endX, cap], [first[0], cap]);
  }
  ring.push(first);
  const minX = Math.min(...ring.map(p => p[0]));
  const maxX = Math.max(...ring.map(p => p[0]));
  const nearest = Math.round((extent[0] + extent[2] - minX - maxX) / (2 * worldWidth));
  return [nearest - 1, nearest, nearest + 1].flatMap(wrap => {
    const shift = wrap * worldWidth;
    if (maxX + shift <= extent[0] || minX + shift >= extent[2]) return [];
    return [[shift ? ring.map(([x, y]) => [x + shift, y]) : ring]];
  });
}

/** @param {import('./types').MapSlide} slide
 * @returns {{extent: MapExtent, frame: typeof MAP_FRAME, items: MapSceneItem[], legend: MapLegendRow[]}}
 */
export function buildMapScene(slide) {
  const extent = fitMapExtent(slide.map.extent);
  const frame = MAP_FRAME;
  const [minX, minY, maxX, maxY] = extent;
  /** @returns {XY} */
  const toScene = ([x, y]) => [
    frame.x + Math.max(0, Math.min(1, (x - minX) / (maxX - minX))) * frame.width,
    frame.y + Math.max(0, Math.min(1, (maxY - y) / (maxY - minY))) * frame.height,
  ];
  const isVisible = ([x, y]) => x >= minX && x <= maxX && y >= minY && y <= maxY;
  const frameRing = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]];
  /** @type {MapSceneItem[]} */
  const items = [];
  /** @type {MapLegendRow[]} */
  const legend = [];

  function addSymbol(feature, kind, coordinate, headingDeg) {
    if (!isVisible(coordinate)) return;
    const position = toScene(coordinate);
    const angle = (headingDeg ?? 0) * radians;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const path = kind === 'point' ? pointOutline : headingDeg === undefined ? neutralAircraft : aircraftOutline;
    const outline = clipMapSymbol(path.map(([x, y]) => [position[0] + x * cos - y * sin, position[1] + x * sin + y * cos]));
    items.push({ id: feature.id, label: feature.label, color: feature.color, kind, position, outline,
      labelPosition: [position[0] + 14, position[1] - 9], ...(headingDeg === undefined ? {} : { headingDeg }) });
  }

  for (const feature of slide.map.features) {
    const { id, label, color, kind } = feature;
    legend.push({ id, label, color, kind, ...('altitude' in feature ? { altitude: feature.altitude } : {}) });
    switch (kind) {
      case 'point':
      case 'aircraft':
        addSymbol(feature, kind, project(feature.position), kind === 'aircraft' ? feature.headingDeg : undefined);
        break;
      case 'route': {
        const projected = feature.points.map(project);
        const paths = clipRoute(projected, extent).map(line => line.map(toScene));
        if (paths.length) {
          const last = paths.at(-1).at(-1);
          const waypoints = projected.filter((p, i) => isVisible(p) && (!i || !sameXY(p, projected[i - 1]))).map(toScene);
          items.push({ id, label, color, kind, paths, waypoints, labelPosition: [last[0] + 12, last[1] + 9] });
        }
        if (feature.showAircraft) {
          const last = projected.at(-1);
          const previous = projected.findLast(p => !sameXY(last, p));
          if (previous) {
            const headingDeg = (Math.atan2(last[0] - previous[0], last[1] - previous[1]) / radians + 360) % 360;
            addSymbol({ id: `${id}:aircraft`, label: '', color }, 'aircraft', last, headingDeg);
          }
        }
        break;
      }
      case 'circle':
      case 'polygon': {
        let areas;
        if (kind === 'polygon') {
          const ring = feature.points.map(project);
          ring.push(ring[0]);
          areas = [[ring]];
        } else {
          areas = circleCopies(feature.center, feature.radiusNm, extent);
        }
        if (!areas.length) break;
        const polygons = polygonClipping.intersection(areas, [frameRing]).map(poly => poly.map(line => line.map(toScene)));
        if (polygons.length) {
          const outline = polygons[0][0];
          const anchor = outline[Math.floor(outline.length / 2)];
          items.push({ id, label, color, kind, polygons, labelPosition: [anchor[0] + 10, anchor[1] - 7] });
        }
        break;
      }
    }
  }
  if (slide.map.showReferenceLabels) {
    for (const feature of references) addSymbol(feature, 'point', project(feature.position));
  }
  return { extent, frame, items, legend };
}
