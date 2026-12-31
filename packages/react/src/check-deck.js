import { buildMapScene } from './map-scene.js';
import { loadMapBackground, mapLoadError, missingMapSource } from './map-source.js';
import { normalizeDataSlide } from './data-slide.js';
import { photoMime } from './photo-store.js';

/** @typedef {{slideIndex:number,code:string,severity:'warning'|'error',message:string}} DeckIssue */
/** @typedef {{blob:Blob,width:number,height:number}} CheckedPhoto */
/** @typedef {{issues:DeckIssue[],mapImages:Map<number,HTMLImageElement>,photos:Map<string,CheckedPhoto|null>}} DeckCheck */
/** @param {import('./types').Deck} deck
 * @param {{mapSources?:readonly import('./types').MapSource[],photoStore?:Pick<import('./types').PhotoStore,'get'>,signal?:AbortSignal,measure?:boolean}} options
 * @returns {Promise<DeckCheck>}
 */
export async function checkDeck(deck, { mapSources = [], photoStore, signal, measure = false } = {}) {
  /** @type {DeckIssue[]} */
  const issues = [];
  /** @type {Map<number,HTMLImageElement>} */
  const mapImages = new Map();
  /** @type {Map<string,CheckedPhoto | null>} */
  const photos = new Map();
  function issue(slideIndex, code, message, severity = 'error') {
    issues.push({ slideIndex, code, message, severity });
  }
  for (const [index, slide] of deck.slides.entries()) {
    signal?.throwIfAborted();
    if (slide.kind === 'map') {
      const source = mapSources.find(item => item.id === slide.map?.sourceId);
      if (!source) { issue(index, 'map-source-missing', missingMapSource); continue; }
      try {
        const scene = buildMapScene(slide);
        const deadline = AbortSignal.timeout(10000);
        const loading = signal ? AbortSignal.any([deadline, signal]) : deadline;
        mapImages.set(index, await loadMapBackground(source, scene.extent, scene.frame.width * 2, loading));
      } catch {
        signal?.throwIfAborted();
        issue(index, 'map-background-missing', mapLoadError);
      }
    } else if (slide.kind === 'table' || slide.kind === 'chart') {
      if (!normalizeDataSlide(slide)) issue(index, 'data-invalid', 'Slide data is invalid.');
      else if (slide.kind === 'chart' && slide.chart.categories.some(label => label.length > 28)) {
        issue(index, 'chart-label-fit', 'Long chart labels may be hard to read.', 'warning');
      }
    } else if (slide.photo) {
      const id = slide.photo.assetId;
      if (!photos.has(id)) {
        try {
          const blob = await photoStore?.get(id);
          if (!blob || !await photoMime(blob)) photos.set(id, null);
          else {
            const image = await createImageBitmap(blob);
            photos.set(id, { blob, width: image.width, height: image.height });
            image.close();
          }
        } catch { photos.set(id, null); }
      }
      if (!photos.get(id)) issue(index, 'photo-missing', 'Photo could not be loaded.');
    }
  }
  signal?.throwIfAborted();
  if (measure && !issues.some(item => item.severity === 'error')) {
    const indices = deck.slides.flatMap((slide, index) => slide.kind === 'map' ? [] : [index]);
    if (indices.length) {
      const { captureDeck } = await import('./capture.jsx');
      const local = { title: deck.title, slides: indices.map(index => deck.slides[index]) };
      const measured = await captureDeck(local, indices.map((_, index) => index),
        { vision: false, signal: signal ?? new AbortController().signal, korean: /[가-힣]/.test(deck.title) });
      for (const finding of measured.measurements) issue(indices[finding.index], 'layout', finding.feedback, 'warning');
    }
  }
  return { issues, mapImages, photos };
}
