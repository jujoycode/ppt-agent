import cover from './assets/cover.jpg?no-inline';
import { getDesign, styles } from './deck.js';
import { dataSlideFrame, seriesColors } from './data-slide.js';
import { checkDeck } from './check-deck.js';
import { isMapSlide } from './map-input.js';
import { appendMapSlide } from './map-pptx.js';

const slideWidth = 13.333333;
const slideHeight = 7.5;
const colorValue = color => color.replace('#', '');

function readDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function readImage(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('The cover photo could not be downloaded.');
  return readDataURL(await response.blob());
}

const slideBox = ({ x, y, w, h }) => ({ x: x * slideWidth / 100, y: y * slideHeight / 100, w: w * slideWidth / 100, h: h * slideHeight / 100 });

function appendDataSlide(pptx, data) {
  const slide = pptx.addSlide();
  const palette = styles[data.theme] ?? styles.lavender;
  const fontFace = /[가-힣]/.test(data.title) ? 'Malgun Gothic' : 'Aptos';
  slide.background = { color: colorValue(palette.bg) };
  slide.addText(data.title, { ...slideBox({ x: 6, y: 5, w: 88, h: 16 }), margin: 0,
    fontFace, fontSize: 39, bold: true, color: colorValue(palette.ink), fit: 'shrink', objectName: 'Slide title' });
  const frame = slideBox(dataSlideFrame);
  if (data.kind === 'table') {
    const head = data.table.headers.map(text => ({ text, options: { bold: true, fill: { color: colorValue(palette.line) } } }));
    slide.addTable([head, ...data.table.rows.map(row => row.map(text => ({ text })))], {
      ...frame, colW: frame.w / head.length, rowH: frame.h / (data.table.rows.length + 1),
      margin: .05, fontFace: 'Malgun Gothic', fontSize: 11, color: colorValue(palette.ink), autoPage: false,
      border: { type: 'solid', pt: .4, color: colorValue(palette.line) }, objectName: 'Editable table',
    });
  } else {
    const { chart } = data;
    slide.addChart(pptx.ChartType[chart.type], chart.series.map(item => ({
      name: item.name, labels: chart.categories, values: item.values,
    })), {
      ...frame, barDir: 'col', barGrouping: 'clustered', legendPos: 'b', showLegend: true,
      chartColors: seriesColors.map(colorValue), showTitle: false, showValAxisTitle: Boolean(chart.unit),
      valAxisTitle: chart.unit, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, objectName: 'Editable chart',
    });
  }
}

/** @param {import('./types').Deck} deck @param {readonly import('./types').MapSource[]} mapSources
 * @param {Pick<import('./types').PhotoStore,'get'>} [photoStore] @param {() => void} [assertCurrent]
 * @param {import('./check-deck').DeckCheck} [checked] */
export async function exportDeck(deck, mapSources = [], photoStore, assertCurrent, checked) {
  const [{ default: PowerPoint }, { issues, mapImages, photos }] = await Promise.all([
    import('pptxgenjs'), checked ?? checkDeck(deck, { mapSources, photoStore }),
  ]);
  const problem = issues.find(item => item.severity === 'error');
  if (problem) throw new Error(`Slide ${problem.slideIndex + 1}: ${problem.message}`);
  assertCurrent?.();
  const pptx = new PowerPoint();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  pptx.author = 'PPT Agent';
  const coverData = deck.slides.some(slide => (!slide.kind || slide.kind === 'text') && slide.theme === 'photo')
    ? await readImage(typeof cover === 'string' ? cover : cover.src) : null;
  const photoData = new Map();

  for (const [index, data] of deck.slides.entries()) {
    if (isMapSlide(data)) {
      const source = mapSources.find(item => item.id === data.map.sourceId);
      appendMapSlide(pptx, data, source, mapImages.get(index));
      continue;
    }
    if (data.kind === 'chart' || data.kind === 'table') {
      appendDataSlide(pptx, data);
      continue;
    }
    const design = getDesign(data, index, deck.slides.length);
    const slide = pptx.addSlide();
    slide.background = { color: colorValue(design.background) };
    for (const layer of design.layers) {
      const box = slideBox(layer);
      const color = colorValue(layer.color);
      if (layer.type === 'photo') {
        const asset = photos.get(layer.assetId);
        let data = photoData.get(layer.assetId);
        if (!data) {
          data = await readDataURL(asset.blob);
          photoData.set(layer.assetId, data);
        }
        const ratio = Math.min(box.w / asset.width, box.h / asset.height);
        const w = asset.width * ratio, h = asset.height * ratio;
        slide.addImage({ data, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h, objectName: 'Attached photo' });
      } else if (layer.type === 'image') {
        slide.addImage({ data: coverData, ...box });
      } else if (layer.type === 'text') {
        slide.addText(layer.text, {
          ...box, color, margin: 0, fontFace: /[가-힣]/.test(layer.text) ? 'Malgun Gothic' : 'Aptos',
          fontSize: layer.size * slideWidth * 72 / 100, bold: layer.weight >= 650,
          charSpacing: (layer.spacing || 0) * 2.5, valign: 'top', align: layer.align || 'left',
          breakLine: false, fit: 'shrink',
        });
      } else if (layer.type === 'ellipse') {
        slide.addShape(pptx.ShapeType.ellipse, { ...box, line: { color, width: 0.65 }, fill: { color, transparency: 100 } });
      } else {
        slide.addShape(pptx.ShapeType.rect, { ...box, line: { transparency: 100 }, fill: { color } });
      }
    }
  }
  const name = deck.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim() || 'PPT Agent';
  assertCurrent?.();
  await pptx.writeFile({ fileName: name + '.pptx' });
}
