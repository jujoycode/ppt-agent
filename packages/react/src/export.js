import cover from './assets/cover.jpg?no-inline';
import { getDesign } from './deck.js';
import { isMapSlide } from './map-input.js';
import { appendMapSlide } from './map-pptx.js';
import { missingMapSource } from './map-source.js';

const slideWidth = 13.333333;
const slideHeight = 7.5;
const colorValue = color => color.replace('#', '');

async function readImage(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('The cover photo could not be downloaded.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** @param {import('./types').Deck} deck @param {readonly import('./types').MapSource[]} mapSources */
export async function exportDeck(deck, mapSources = []) {
  const { default: PowerPoint } = await import('pptxgenjs');
  const pptx = new PowerPoint();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  pptx.author = 'PPT Agent';
  const coverData = deck.slides.some(slide => !isMapSlide(slide) && slide.theme === 'photo') ? await readImage(typeof cover === 'string' ? cover : cover.src) : null;

  for (const [index, data] of deck.slides.entries()) {
    if (isMapSlide(data)) {
      const source = mapSources.find(item => item.id === data.map.sourceId);
      if (!source) throw new Error(missingMapSource);
      await appendMapSlide(pptx, data, source);
      continue;
    }
    const design = getDesign(data, index, deck.slides.length);
    const slide = pptx.addSlide();
    slide.background = { color: colorValue(design.background) };
    for (const layer of design.layers) {
      const box = { x: layer.x * slideWidth / 100, y: layer.y * slideHeight / 100, w: layer.w * slideWidth / 100, h: layer.h * slideHeight / 100 };
      const color = colorValue(layer.color);
      if (layer.type === 'image') {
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
  await pptx.writeFile({ fileName: name + '.pptx' });
}
