import { buildMapScene, clipMapSymbol, mapLabelBox, mapLegendRow, mapKindName } from './map-scene.js';
import { loadMapBackground, mapLoadError } from './map-source.js';

const inchX = 13.333333 / 1600;
const inchY = 7.5 / 900;
const font = size => size * inchY * 72;
const box = (x, y, w, h) => ({ x: x * inchX, y: y * inchY, w: w * inchX, h: h * inchY });
const fontFace = value => /[가-힣]/.test(value) ? 'Malgun Gothic' : 'Aptos';
const colorOf = color => color.replace('#', '');

function text(target, value, bounds, size, options = {}) {
  if (!value) return;
  target.addText(value, { ...box(...bounds), fontFace: fontFace(value), fontSize: font(size),
    margin: 0, color: '294550', valign: 'mid', fit: 'shrink', ...options });
}

function drawPath(target, type, paths, { objectName, color, closed, transparency, weight, dashType }) {
  if (!paths.length || !paths[0].length) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const path of paths) for (const [x, y] of path) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const points = paths.flatMap(path => {
    const out = path.map(([x, y], i) => ({ x: (x - minX) * inchX, y: (y - minY) * inchY, ...(i ? {} : { moveTo: true }) }));
    if (closed) out.push({ close: true });
    return out;
  });
  target.addShape(type.custGeom, { ...box(minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY)),
    objectName, points, line: { color, width: weight, ...(dashType ? { dashType } : {}) },
    fill: { color, transparency } });
}

async function backgroundData(source, scene) {
  const image = await loadMapBackground(source, scene.extent, scene.frame.width * 2);
  const canvas = document.createElement('canvas');
  canvas.width = scene.frame.width * 2;
  canvas.height = scene.frame.height * 2;
  try {
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch (error) {
    throw new Error(mapLoadError, { cause: error });
  }
}

/** @param {import('pptxgenjs').default} pptx
 * @param {import('./types').MapSlide} slide
 * @param {import('./types').MapSource} source
 */
export async function appendMapSlide(pptx, slide, source) {
  const scene = buildMapScene(slide);
  const { frame } = scene;
  const data = await backgroundData(source, scene);
  const target = pptx.addSlide();
  const type = pptx.ShapeType;
  target.background = { color: 'FFFFFF' };
  target.addImage({ data, ...box(frame.x, frame.y, frame.width, frame.height), objectName: 'Map background' });
  target.addShape(type.rect, { ...box(frame.x, frame.y, frame.width, frame.height), line: { color: '91A8AC', width: .5 },
    fill: { color: 'FFFFFF', transparency: 100 }, objectName: 'Map frame' });
  text(target, slide.title, [56, 30, 1488, 71], 61, { bold: true, color: '19343E', objectName: 'Map title' });
  target.addShape(type.line, { ...box(56, 120, 1488, 0), line: { color: '274954', width: 1.8 } });
  text(target, 'Map legend', [1170, 158, 360, 35], 26, { bold: true });
  target.addShape(type.line, { ...box(1170, 198, 360, 0), line: { color: 'A8BEC1', width: .6 } });

  for (const item of scene.items) {
    const color = colorOf(item.color);
    if ('polygons' in item) {
      drawPath(target, type, item.polygons.flat(), { objectName: item.id, color, closed: true, transparency: 77,
        weight: 1.7, dashType: item.kind === 'circle' ? 'dash' : undefined });
    } else if ('paths' in item) {
      drawPath(target, type, item.paths, { objectName: item.id, color, transparency: 100, weight: 2.1 });
      for (const [index, [x, y]] of item.waypoints.entries()) {
        if (x - 4 >= frame.x && y - 4 >= frame.y && x + 4 <= frame.x + frame.width && y + 4 <= frame.y + frame.height) {
          target.addShape(type.ellipse, { ...box(x - 4, y - 4, 8, 8), fill: { color: 'FFFFFF' },
            line: { color, width: 1.2 }, objectName: `${item.id}:waypoint:${index + 1}` });
        } else {
          const outline = Array.from({ length: 16 }, (_, i) => [x + 4 * Math.cos(i * Math.PI / 8), y + 4 * Math.sin(i * Math.PI / 8)]);
          drawPath(target, type, [clipMapSymbol(outline)], { objectName: `${item.id}:waypoint:${index + 1}`, color,
            closed: true, transparency: 0, weight: .6 });
        }
      }
    } else {
      drawPath(target, type, [item.outline], { objectName: item.id, color, closed: true, transparency: 0, weight: .35 });
    }
    const label = mapLabelBox(item);
    text(target, item.label, [label.x, label.baseline - 22, label.width, 25], 20,
      { objectName: `${item.id}:label`, bold: true, color });
  }
  for (const [index, row] of scene.legend.entries()) {
    const { x, y, width, compact, size } = mapLegendRow(index, scene.legend.length);
    const swatch = compact ? 10 : 16;
    const left = x + (compact ? 15 : 25);
    target.addShape(type.rect, { ...box(x, y - 12, swatch, swatch),
      fill: { color: colorOf(row.color) }, line: { transparency: 100 }, objectName: `${row.id}:legend` });
    text(target, row.label, [left, y - size, width - 28, size * 1.2], size, { bold: true });
    text(target, row.altitude ? `${mapKindName[row.kind]} · ${row.altitude}` : mapKindName[row.kind],
      [left, y + size * .14, width - 28, size * .84], size * .72, { color: '4D6770' });
  }
  text(target, source.attribution, [56, 845, 1488, 24], 16, { color: '49646F', objectName: 'Map attribution' });
}
