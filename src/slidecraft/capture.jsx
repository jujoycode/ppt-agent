import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Slide } from './Slide.jsx';

function inspectText(node, index, korean) {
  const clipped = [];
  const overlap = [];
  const boxes = [];
  for (const text of node.querySelectorAll('.slide-text')) {
    const id = text.dataset.layer;
    if (text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1) {
      clipped.push(id);
    }
    // Text containers can share unused space. Test only the visible line fragments.
    const bounds = text.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(text);
    for (const line of range.getClientRects()) {
      const box = {
        left: Math.max(bounds.left, line.left), top: Math.max(bounds.top, line.top),
        right: Math.min(bounds.right, line.right), bottom: Math.min(bounds.bottom, line.bottom),
      };
      for (const other of boxes) {
        if (other.id === id) continue;
        const width = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
        const height = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
        if (height > 1 && width > 1) overlap.push(other.id + ' / ' + id);
      }
      boxes.push({ id, box });
    }
  }
  const issues = [];
  if (clipped.length) {
    issues.push({ index, clipped, feedback: korean ? clipped.join(', ') + ' 텍스트가 잘립니다.' : 'Clipped text in ' + clipped.join(', ') + '.' });
  }
  if (overlap.length) {
    issues.push({ index, feedback: korean ? overlap.join(', ') + ' 텍스트 영역이 겹칩니다.' : 'Overlapping text boxes in ' + overlap.join(', ') + '.' });
  }
  return issues;
}

// Render the actual slide component at presentation size, without editor chrome,
// zoom transforms or cursors. Images live only for the current review request.
export async function captureDeck(deck, editableSlides, { vision, signal, korean }) {
  const host = document.createElement('div');
  host.dataset.slidecraft = 'capture';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-1400px;top:0;width:1280px;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(deck.slides.map((slide, index) =>
      <Slide key={index} slide={slide} index={index} total={deck.slides.length} />
    )));
    await document.fonts.ready;
    await Promise.all(Array.from(host.querySelectorAll('img'), img => img.decode()));
    signal.throwIfAborted();
    const slides = [...host.children];
    const measurements = editableSlides.flatMap(index => inspectText(slides[index], index, korean));
    const images = [];
    if (vision) {
      const { toJpeg, getFontEmbedCSS } = await import('html-to-image');
      const fontEmbedCSS = await getFontEmbedCSS(host, { signal });
      for (const node of slides) {
        signal.throwIfAborted();
        const image = await toJpeg(node, { pixelRatio: 1, quality: .88, fontEmbedCSS, signal, timeout: 12000 });
        if (!image.startsWith('data:image/jpeg;base64,')) throw new Error('Slide capture failed.');
        images.push(image);
      }
    }
    return { measurements, images };
  } finally {
    root.unmount();
    host.remove();
  }
}
