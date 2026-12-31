export const isPlainTextSlide = slide => Boolean(slide && (!slide.kind || slide.kind === 'text') && !slide.photo);

/** @param {import('./types').Deck} deck */
export function designContextDeck(deck) {
  if (deck.slides.every(isPlainTextSlide)) return deck;
  return { title: deck.title, slides: deck.slides.map(slide => isPlainTextSlide(slide)
    ? slide : { title: slide.title, layout: 'statement', theme: 'lavender' }) };
}

/** @param {import('./types').Deck} deck @param {number} active @param {string} operation */
export function assertSafePlan(deck, active, operation) {
  if (operation === 'slide' && !isPlainTextSlide(deck.slides[active])) {
    throw new Error('Use the editor or chat tools to change slides with maps, photos, tables, or charts.');
  }
  if (operation === 'deck' && deck.slides.length) {
    throw new Error('Start a new deck to replace slides, or ask to add or edit a slide.');
  }
}

/** @param {import('./types').Deck} deck @param {number[]} editableSlides */
export function reviewContextDeck(deck, editableSlides) {
  const wireToOriginal = [];
  const originalToWire = [];
  const slides = [];
  for (const [index, slide] of deck.slides.entries()) {
    if (!isPlainTextSlide(slide)) continue;
    originalToWire[index] = slides.length;
    wireToOriginal.push(index);
    slides.push(slide);
  }
  function indexIn(mapping, index) {
    const target = Number.isInteger(index) ? mapping[index] : undefined;
    if (target === undefined) throw new Error('Unexpected review slide index.');
    return target;
  }
  const toWire = index => indexIn(originalToWire, index);
  const fromWire = index => indexIn(wireToOriginal, index);
  return { deck: slides.length === deck.slides.length ? deck : { title: deck.title, slides },
    editableSlides: editableSlides.map(toWire), toWire, fromWire };
}
