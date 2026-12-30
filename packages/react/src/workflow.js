import { agentFields, agentIds, maxReviews } from './agents.js';
import { buildDemo, normalizeSlide } from './deck.js';
import { canvasLayers, partialLayers, planDrawing } from './drawing.js';
import { captureDeck } from './capture.jsx';
import { reviewDemo, reviseDemo } from './review.js';
import { assertMapSafePlan, designContextDeck, reviewContextDeck } from './map-agent-deck.js';
import { isMapSlide } from './map-input.js';

function delay(ms, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function* requestEvents(path, body, { signal, apiBase, fetcher }) {
  const response = await fetcher(apiBase + path, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || error.error || 'Could not start the design stream.');
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let partial = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      const lines = (partial + (value || '')).split('\n');
      partial = done ? '' : lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new Error(event.error);
        if (event.type === 'done') return;
        yield event;
      }
      if (done) throw new Error('The design stream was interrupted.');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function* demoDraft({ prompt, deck, active, korean, signal }) {
  const result = buildDemo(prompt, deck, active);
  const message = korean
    ? '데모 레이아웃으로 초안을 그리고 화면을 검토할게요.'
    : 'I’ll draw the draft with demo layouts and check how the slides fit.';
  yield { type: 'plan', operation: result.operation, count: result.slides.length, title: result.title, message };
  for (const [offset, slide] of result.slides.entries()) {
    for (const agent of agentIds) {
      await delay(30, signal);
      yield { type: 'part', agent, offset, fields: agentFields(agent, slide) };
    }
  }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function playSlide(deck, index, signal, preview, previousSlide) {
  const layers = canvasLayers(deck.slides[index], index, deck.slides.length);
  const previous = previousSlide ? canvasLayers(previousSlide, index, deck.slides.length) : [];
  const drawing = reducedMotion() ? null : {
    ...planDrawing(layers, previous), layers, id: crypto.randomUUID(), started: performance.now(),
  };
  preview({ deck, index, drawing });
  await delay(drawing?.duration ?? 70, signal);
  preview({ deck, index });
}

// Local writers can independently repeat a headline in the smaller text
// fields. Keep the heading and use the supporting copy on the opening slide.
function reconcileCopy(slide, title) {
  if (slide.kicker === slide.title) slide.kicker = title === slide.title ? '' : title.slice(0, 55);
  if (slide.subtitle === slide.title) slide.subtitle = '';
  if (slide.layout === 'cover' || slide.layout === 'closing') {
    if (!slide.subtitle && slide.details[0]) slide.subtitle = slide.details[0].replace('|', ' — ');
    slide.details = [];
  }
  return slide;
}

async function draft(input, { update, preview, openCanvas }) {
  const { prompt, deck, active, signal, korean, remote } = input;
  const events = remote ? requestEvents('/design', { prompt, deck: designContextDeck(deck), active }, input) : demoDraft(input);
  let plan;
  let first;
  let total;
  let pending;
  let nextDeck;
  let written = 0;
  let current;
  const counts = {};
  for await (const event of events) {
    signal.throwIfAborted();
    if (event.type === 'plan' && !plan) {
      assertMapSafePlan(deck, active, event.operation);
      plan = event;
      const slides = plan.operation === 'deck' ? [] : [...deck.slides];
      first = plan.operation === 'append' ? slides.length : plan.operation === 'slide' ? active : 0;
      total = Math.max(slides.length, first + plan.count);
      if (!Number.isInteger(plan.count) || plan.count < 1 || total > 12) {
        throw new Error(korean ? '덱에는 최대 12장까지 추가할 수 있습니다.' : 'A deck can have up to 12 slides.');
      }
      pending = Array.from({ length: plan.count }, () => ({}));
      nextDeck = { title: plan.title || deck.title, slides };
      update({ message: plan.message, count: plan.count, counts: {}, label: korean ? '초안 작성 중' : 'Drafting slides' });
      openCanvas();
      continue;
    }

    const { agent, fields, offset } = event;
    if (!plan || event.type !== 'part' || !agentIds.includes(agent) || !Number.isInteger(offset) ||
        !pending[offset] || pending[offset][agent]) throw new Error('Unexpected drawing update.');
    pending[offset][agent] = agentFields(agent, fields);
    counts[agent] = (counts[agent] || 0) + 1;
    update({ counts: { ...counts } });

    // Accept out-of-order worker results. Start painting as soon as the layout
    // is known, but finish each slide before advancing to the next one.
    while (pending[written]?.visual) {
      const parts = pending[written];
      const complete = agentIds.every(id => parts[id]);
      if (reducedMotion() && !complete) break;
      const index = first + written;
      const slide = {
        name: (korean ? '슬라이드 ' : 'Slide ') + (index + 1), title: '', details: [],
        ...parts.visual, ...parts.headline, ...parts.labels,
        ...(parts.headline && parts.body),
      };
      const slides = [...nextDeck.slides];
      const merged = complete && remote ? reconcileCopy(slide, nextDeck.title) : slide;
      slides[index] = complete ? normalizeSlide(merged) : merged;
      const frameDeck = { title: nextDeck.title, slides };
      const layers = canvasLayers(slides[index], index, total);
      const visible = complete ? layers : partialLayers(layers, parts);
      if (!current) {
        current = { id: crypto.randomUUID(), started: performance.now() };
        update({ label: korean ? '슬라이드 ' + (index + 1) + ' 작성 중' : 'Drawing slide ' + (index + 1) });
      }
      const elapsed = performance.now() - current.started;
      const timing = planDrawing(visible, [], current, elapsed);
      current.animation = timing.animation;
      const drawing = reducedMotion() ? null : { ...timing, id: current.id, started: current.started, layers: visible };
      preview({ deck: frameDeck, index, total, drawing });
      if (!complete) break;
      await delay(drawing ? Math.max(0, drawing.duration - elapsed) : 70, signal);
      nextDeck = frameDeck;
      preview({ deck: nextDeck, index, total });
      current = null;
      written++;
    }
  }
  if (!plan || written !== plan.count) throw new Error('Incomplete draft.');
  const editableSlides = pending.map((_, offset) => first + offset);
  return { deck: nextDeck, editableSlides, plan };
}

async function* demoReview(request, input) {
  const review = reviewDemo(request.deck, request.editableSlides, { ...input, measurements: request.measurements });
  await delay(310, input.signal);
  yield { type: 'review', review };
  if (review.passed || request.round === maxReviews) return;
  yield { type: 'stage', stage: 'revise' };
  await delay(250, input.signal);
  for (const revision of reviseDemo(request.deck, review)) yield { type: 'revision', ...revision };
}

function beats(candidate, best) {
  if (!best || candidate.review.passed) return true;
  if (candidate.clipped !== best.clipped) return candidate.clipped < best.clipped;
  if (candidate.review.score !== best.review.score) return candidate.review.score > best.review.score;
  return candidate.review.findings.length <= best.review.findings.length;
}

async function reviewDeck(draft, input, { preview, update }) {
  const { prompt, korean, vision, signal } = input;
  const { editableSlides, plan } = draft;
  let deck = draft.deck;
  const seen = new Set();
  const history = [];
  let best;
  let stop;

  for (let round = 1; round <= maxReviews; round++) {
    signal.throwIfAborted();
    seen.add(JSON.stringify(deck));
    const reviewLabel = vision ? (korean ? '화면 검토' : 'Visual review') : (input.remote ? (korean ? '내용 및 레이아웃 검토' : 'Content and layout review') : (korean ? '레이아웃 검사' : 'Layout check'));
    update({ stage: 'review', round, label: reviewLabel + ' · ' + round + '/' + maxReviews });
    const context = reviewContextDeck(deck, editableSlides);
    const capture = await captureDeck(context.deck, context.editableSlides, input);
    const last = history.at(-1);
    const previous = last && { ...last, findings: last.findings.map(f => ({ ...f, index: context.toWire(f.index) })) };
    const request = { prompt, deck: context.deck, editableSlides: context.editableSlides, operation: plan.operation, round, previous, ...capture };
    const events = input.remote ? requestEvents('/review', request, input) :
      demoReview(request, { ...input, operation: plan.operation });
    const changes = new Map();
    let review;
    for await (const event of events) {
      signal.throwIfAborted();
      if (event.type === 'review') {
        review = { ...event.review, findings: event.review.findings.map(f => ({ ...f, index: context.fromWire(f.index) })) };
        history.push(review);
        update({ review: { ...review, history: [...history] } });
      } else if (event.type === 'stage' && event.stage === 'revise') {
        update({ stage: 'revise', label: korean ? '피드백 반영 중' : 'Applying feedback' });
      } else if (event.type === 'revision') {
        const index = context.fromWire(event.index);
        const slide = normalizeSlide(event.slide);
        if (!slide || isMapSlide(slide) || !editableSlides.includes(index) || changes.has(index) ||
            !review?.findings.some(f => f.index === index)) throw new Error('Unexpected slide revision.');
        if (JSON.stringify(slide) !== JSON.stringify(deck.slides[index])) changes.set(index, slide);
      } else throw new Error('Unexpected review event.');
    }
    if (!review) throw new Error('Incomplete visual review.');
    const candidate = { deck, review, round, clipped: capture.measurements.length };
    if (beats(candidate, best)) best = candidate;
    if (review.passed) { stop = 'passed'; break; }
    if (round === maxReviews) { stop = 'limit'; break; }
    const next = { ...deck, slides: deck.slides.map((slide, i) => changes.get(i) || slide) };
    if (!changes.size || seen.has(JSON.stringify(next))) { stop = 'stalled'; break; }

    for (const [index, slide] of changes) {
      const before = deck.slides[index];
      deck = { ...deck, slides: [...deck.slides] };
      deck.slides[index] = slide;
      update({ label: korean ? '슬라이드 ' + (index + 1) + ' 수정 중' : 'Refining slide ' + (index + 1) });
      await playSlide(deck, index, signal, preview, before);
    }
  }
  const revisions = editableSlides.filter(i =>
    JSON.stringify(best.deck.slides[i]) !== JSON.stringify(draft.deck.slides[i])).length;
  return {
    deck: best.deck, revisions,
    review: { ...best.review, history, stop, selectedRound: best.round, vision },
  };
}

export async function createDeck(input, controls) {
  const proposal = await draft(input, controls);
  const result = await reviewDeck(proposal, input, controls);
  input.signal.throwIfAborted();
  return { ...result, plan: proposal.plan, first: proposal.editableSlides[0] };
}
