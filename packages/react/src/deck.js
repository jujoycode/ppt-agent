import { normalizeMapData } from './map-input.js';
import { normalizeDataSlide } from './data-slide.js';

export const styles = {
  photo: { bg: '#26243e', ink: '#ffffff', sub: '#e5e1f1', accent: '#d8ccff', line: '#ccc5df' },
  lavender: { bg: '#eae4fa', ink: '#2e1d4a', sub: '#514368', accent: '#6d43b6', line: '#c5b9dc' },
  peach: { bg: '#f9e7db', ink: '#392641', sub: '#614c66', accent: '#a25269', line: '#d4b9bc' },
  midnight: { bg: '#282040', ink: '#faf6ff', sub: '#d6cce9', accent: '#c9acf8', line: '#77688f' },
  mint: { bg: '#ddefe9', ink: '#19382d', sub: '#335a4e', accent: '#367a65', line: '#9bbfb3' },
  bold: { bg: '#5530a1', ink: '#ffffff', sub: '#f2e8ff', accent: '#fbd795', line: '#bba4e5' },
};
/** @type {import('./types').Deck} */
export const sample = {
  title: 'The Art of Slow Travel',
  slides: [
    { name: 'The Art of Slow Travel', layout: 'cover', theme: 'photo', kicker: 'THE SLOW TRAVEL CLUB', title: 'The Art of\nSlow Travel.', subtitle: 'A more intentional way to see the world.', footer: 'BRAND PITCH  /  2025' },
    { name: 'The Problem', layout: 'statement', theme: 'lavender', kicker: '01 / THE PROBLEM', title: 'The rush is\nthe problem.', subtitle: 'Somewhere along the way, travel became a checklist.', details: ['Too many stops', 'Too little time', 'Too few real connections'] },
    { name: 'Our Approach', layout: 'cards', theme: 'peach', kicker: '02 / OUR APPROACH', title: 'Go deeper. Go slower.', subtitle: 'We make the space for a place to become familiar.', details: ['Stay longer|One home base and time to get to know it.', 'Go local|Small groups led by people who live there.', 'Leave room|Flexible days with space for the unexpected.'] },
    { name: 'The Invitation', layout: 'closing', theme: 'midnight', kicker: '03 / THE INVITATION', title: 'Less distance.\nMore discovery.', subtitle: 'Come see what happens when you slow down.', footer: 'THE SLOW TRAVEL CLUB' },
  ],
};
/** @type {import('./types').Message[]} */
export const initialMessages = [
  { role: 'user', text: 'Create a 4-slide pitch deck for a slow travel brand. Give it a cinematic, editorial feel.' },
  { role: 'assistant', text: 'I’ll build a story about going further by slowing down, with a cinematic cover and a soft lavender palette.', count: 4 },
].map((message, index) => ({ ...message, id: 'sample-' + index }));

const layouts = new Set(['cover', 'statement', 'cards', 'closing']);
const photoFrame = { x: 55, y: 14, w: 38, h: 70 };
const cleanText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
/** @returns {import('./types').Slide | null} */
export function normalizeSlide(value) {
  if (!value || typeof value !== 'object' || !cleanText(value.title, 120)) return null;
  const textScale = Object.fromEntries(Object.entries(value.textScale || {}).filter(([key, scale]) =>
    /^[a-z][a-z0-9-]{0,29}$/.test(key) && Number.isFinite(scale) && scale >= 0.65 && scale < 1
  ));
  /** @type {import('./types').TextSlide} */
  const content = {
    ...(Object.keys(textScale).length ? { textScale } : {}),
    name: cleanText(value.name, 55) || cleanText(value.title.replace(/\n/g, ' '), 55),
    layout: layouts.has(value.layout) ? value.layout : 'statement',
    theme: Object.hasOwn(styles, value.theme) ? value.theme : 'lavender',
    kicker: cleanText(value.kicker, 55),
    title: cleanText(value.title, 120),
    subtitle: cleanText(value.subtitle, 190),
    footer: cleanText(value.footer, 55),
    details: Array.isArray(value.details) ? value.details.slice(0, 3).map(item => cleanText(item, 170)).filter(Boolean) : [],
  };
  if (value.kind === 'table') return normalizeDataSlide({ ...content, kind: 'table', table: value.table });
  if (value.kind === 'chart') return normalizeDataSlide({ ...content, kind: 'chart', chart: value.chart });
  if (value.kind !== 'map') {
    if (value.photo?.fit === 'contain' && typeof value.photo.assetId === 'string' && /^[a-zA-Z0-9:_-]{1,80}$/.test(value.photo.assetId)) {
      content.photo = { assetId: value.photo.assetId, fit: 'contain' };
    }
    return content;
  }
  const map = normalizeMapData(value.map);
  return map ? { ...content, kind: 'map', map } : null;
}

export function getDesign(slide, index, total) {
  const palette = styles[slide.theme] || styles.lavender;
  const layers = [];
  const details = slide.details || [];
  const words = (id, text, x, y, w, h, size, color, options = {}) => {
    const scale = slide.textScale?.[id] || 1;
    if (text) layers.push({ id, type: 'text', text, x, y, w, h, size: size * scale, color, ...options });
  };
  const shape = (id, type, x, y, w, h, color, options = {}) =>
    layers.push({ id, type, x, y, w, h, color, ...options });
  const photo = slide.theme === 'photo';
  if (photo) shape('image', 'image', 0, 0, 100, 100, palette.bg);

  const label = { weight: 750, spacing: 0.23 };
  words('kicker', slide.kicker, 6, 9, 84, 6, 1.4, palette.accent, label);
  if (slide.layout === 'cover' || slide.layout === 'closing') {
    if (!photo) {
      for (let i = 0; i < 3; i++) {
        const size = 32 + i * 10;
        shape('orbit-' + i, 'ellipse', 77 - size / 2, 49 - size * 8 / 9, size, size * 16 / 9, palette.line);
      }
    }
    words('title', slide.title, 6, 26, slide.title.length > 55 ? 87 : photo ? 82 : 71, 43, slide.title.length > 55 ? 5.6 : slide.title.length > 37 ? 6.9 : 9.25, palette.ink, { weight: 800, tracking: -0.065 });
    words('subtitle', slide.subtitle, 6.35, 73, photo ? 75 : 82, 12, 2.42, palette.sub, { weight: 500 });
    shape('rule', 'line', 6.35, 86, 87.3, 0.15, palette.line);
    words('footer', slide.footer, 6.35, 90, 71, 5, 1.26, palette.sub, label);
  } else if (slide.layout === 'cards') {
    words('title', slide.title, 6, 20, 88, 24, slide.title.length > 40 ? 5.15 : 6.34, palette.ink, { weight: 800, tracking: -0.06 });
    words('subtitle', slide.subtitle, 6.35, 45, 87, 10, 2.25, palette.sub);
    const cardWidth = (88 - 3 * (details.length - 1)) / Math.max(1, details.length);
    details.forEach((detail, idx) => {
      const [heading, ...copy] = detail.split('|');
      const x = 6 + idx * (cardWidth + 3);
      shape('card-rule-' + idx, 'line', x, 59, cardWidth, 0.25, palette.line);
      words('card-num-' + idx, '0' + (idx + 1), x, 62, cardWidth, 5, 1.45, palette.accent, label);
      words('card-title-' + idx, heading, x, 68, cardWidth, 9, heading.length > 30 ? 1.8 : 2.5, palette.ink, { weight: 750 });
      words('card-copy-' + idx, copy.join(' | '), x, 77.5, cardWidth, 12, 1.75, palette.sub);
    });
  } else {
    words('title', slide.title, 6, 24, 62, 45, slide.title.length > 43 ? 5.25 : 8.0, palette.ink, { weight: 800, tracking: -0.07 });
    words('subtitle', slide.subtitle, 6.35, 73, 52, 15, 2.4, palette.sub);
    details.forEach((detail, idx) => {
      const y = 31 + idx * 17;
      shape('detail-rule-' + idx, 'line', 69, y, 24, 0.22, palette.line);
      words('detail-num-' + idx, '0' + (idx + 1), 69, y + 3, 4, 5, 1.25, palette.accent, label);
      words('detail-' + idx, detail.replace('|', ' — '), 73, y + 3, 20, 13, detail.length > 58 ? 1.43 : 1.65, palette.ink, { weight: 650 });
    });
  }
  words('number', String(index + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), 84, 90, 9.6, 5, 1.23, palette.sub, { ...label, align: 'right' });
  if (slide.photo) {
    // Keep the existing typography and reserve the right-hand frame for the attachment.
    for (const layer of layers) if (layer.type !== 'image' && layer.id !== 'number') {
      layer.x *= .55;
      layer.w *= .55;
      if (layer.size) layer.size *= .77;
    }
    layers.push({ id: 'placed-photo', type: 'photo', assetId: slide.photo.assetId, color: palette.line, ...photoFrame });
  }
  return { background: palette.bg, layers };
}

function deckTopic(prompt) {
  const quoted = prompt.match(/["“『「](.{2,65}?)["”』」]/);
  if (quoted) return quoted[1];
  const topic = prompt.match(/(?:about|on the topic of|on)\s+(.+?)(?:[.!?\n]|$)/i);
  if (topic) return topic[1].trim().slice(0, 65);
  const korean = prompt.match(/(.+?)(?:에 (?:대한|대해|관한)|를 주제로|을 주제로)/);
  if (korean) return korean[1].trim().slice(0, 65);
  return prompt
    .replace(/^(please\s+)?(create|make|build|design|generate)\s+(me\s+)?(a\s+)?/i, '')
    .replace(/\b\d{1,2}[- ]slide(s)?\b/gi, '')
    .replace(/^(pitch\s+)?(deck|presentation|ppt)\s+(for|about|on)\s+/i, '')
    .replace(/\s*(PPT|발표자료|발표 자료|발표|슬라이드|피치덱|프레젠테이션|만들어\s*줘|만들어|제작해\s*줘|제작해).*/i, '')
    .trim().slice(0, 60) || 'Untitled presentation';
}

const copySlide = (base, changes) => ({ ...base, ...changes });
export function buildDemo(prompt, deck, active) {
  const korean = /[가-힣]/.test(prompt);
  const add = /^(add|insert|append)\b|추가/.test(prompt.toLowerCase());
  const bolder = /bold|more contrast|대비|강렬|강조/i.test(prompt);
  const recolor = /green|mint|peach|pink|lavender|purple|dark|blue|민트|초록|분홍|보라|어둡/i.test(prompt);
  const explicitCreate = /\b(create|make|build|design|generate)\b.*\b(deck|presentation|ppt|slides)\b|(?:PPT|발표자료|프레젠테이션|피치덱|슬라이드).*만들|만들.*(?:PPT|발표자료|프레젠테이션|피치덱|슬라이드)/i.test(prompt);
  const titleEdit = prompt.match(/(?:title|제목).*?(?:to|으로|로|:)\s*["“]?([^"”]+)["”]?/i);
  if (add && deck.slides.length) {
    const topic = deckTopic(prompt.replace(/^(add|insert|append)\s+(a\s+)?(new\s+)?slide\s*/i, ''));
    const name = topic === 'Untitled presentation' ? (korean ? '다음 단계' : 'Next steps') : topic;
    const slide = copySlide(sample.slides[2], { name, title: name, kicker: korean ? '실행 계획' : 'ACTION PLAN', theme: 'mint', subtitle: korean ? '작게 시작하고, 확인하며 개선합니다.' : 'Start small, learn from feedback, and build on what works.', details: korean ? ['범위 정하기|우선순위와 담당자를 정합니다.', '검증하기|작은 규모로 먼저 실행합니다.', '개선하기|결과를 모아 다음 계획에 반영합니다.'] : ['Define the scope|Agree on a priority and an owner.', 'Run a pilot|Test the approach at a manageable scale.', 'Review and refine|Use the findings to plan the next step.'] });
    return { operation: 'append', title: deck.title, slides: [slide] };
  }
  if ((bolder || recolor || titleEdit) && !explicitCreate && deck.slides.length) {
    const theme = bolder ? 'bold' : /mint|green|민트|초록/i.test(prompt) ? 'mint' : /peach|pink|분홍/i.test(prompt) ? 'peach' : /dark|blue|어둡/i.test(prompt) ? 'midnight' : 'lavender';
    const target = titleEdit || /this slide|current slide|이 슬라이드/i.test(prompt);
    if (target) {
      const slide = { ...deck.slides[active], theme: bolder || recolor ? theme : deck.slides[active].theme };
      if (titleEdit) {
        slide.title = titleEdit[1].trim().slice(0, 120);
        slide.name = slide.title.slice(0, 55);
      }
      return { operation: 'slide', index: active, title: deck.title, slides: [slide] };
    }
    return { operation: 'deck', title: deck.title, slides: deck.slides.map((slide, i) => ({ ...slide, theme: i % 2 ? (bolder ? 'midnight' : theme) : theme })) };
  }
  const count = Math.max(1, Math.min(12, Number(prompt.match(/(\d{1,2})\s*(?:[- ]?slides?\b|장|페이지)/i)?.[1]) || 4));
  if (/slow travel|느린 여행|슬로우\s*트래블/i.test(prompt) && !korean) {
    return { operation: 'deck', title: sample.title, slides: Array.from({ length: count }, (_, i) => sample.slides[i === count - 1 && i > 0 ? 3 : i % 3]) };
  }
  const title = deckTopic(prompt);
  const cover = copySlide(sample.slides[0], { name: korean ? '표지' : 'Cover', title, theme: 'midnight', kicker: korean ? '프레젠테이션' : 'PRESENTATION', subtitle: korean ? '핵심 배경부터 실행 계획까지' : 'Context, priorities, and a plan to move forward.', footer: '' });
  const pages = korean ? [
    ['배경과 과제', '왜 지금 중요한가', '논의의 출발점과 해결해야 할 문제를 정리합니다.', ['현재 상황 파악', '이해관계자 확인', '핵심 과제 합의']],
    ['접근 방식', '무엇부터 시작할까', '가장 영향이 큰 과제부터 작은 규모로 검증합니다.', ['범위 설정|대상과 성공 기준을 정합니다.', '실행|짧은 기간에 결과를 확인합니다.', '피드백|관찰한 내용을 다음 계획에 반영합니다.']],
    ['실행 계획', '계획을 실행으로', '담당자, 일정, 확인할 지표를 구체화합니다.', ['우선순위와 담당 지정', '첫 점검 날짜 결정', '결과 공유 및 조정']],
  ] : [
    ['Context', 'Why it matters', 'Clarify the opportunity and agree on the problem to address.', ['Map the current situation', 'Identify the audience', 'Agree on the priority']],
    ['Approach', 'Where to start', 'Begin with the highest-impact opportunity you can test.', ['Set the scope|Define the audience and a clear success measure.', 'Run the test|Watch how people respond to the first iteration.', 'Apply the feedback|Use what you learn to improve the approach.']],
    ['Roadmap', 'From idea to action', 'Turn the plan into owners, timelines, and measures of progress.', ['Assign clear ownership', 'Set a review date', 'Share results and adapt']],
  ];
  const closing = { ...sample.slides[3], name: korean ? '다음 단계' : 'Next steps', kicker: korean ? '마무리' : 'NEXT STEPS', title: korean ? '첫걸음을 정합니다.' : 'Take the first step.', subtitle: korean ? '첫 실행 과제와 공유 일정을 합의합니다.' : 'Agree on the first action and a time to review progress.', footer: title };
  const content = Array.from({ length: Math.max(0, count - 2) }, (_, i) => {
    const [name, heading, subtitle, details] = pages[i % pages.length];
    const theme = ['lavender', 'peach', 'mint'][i % pages.length];
    if (i < pages.length) return { name, title: heading, subtitle, details, theme, layout: i === 1 ? 'cards' : 'statement', kicker: String(i + 1).padStart(2, '0') + ' / ' + name.toUpperCase() };
    const supplement = korean ? ['사례 검토', '성과 지표', '필요 자원', '위험 요인', '담당자와 역할', '피드백', '중간 점검'] : ['Examples to review', 'Success measures', 'Resources needed', 'Risks to track', 'Roles and ownership', 'Feedback', 'Review milestones'];
    return { name: supplement[i - pages.length], title: supplement[i - pages.length], subtitle: korean ? '논의할 내용을 정리하고 다음 결정을 기록합니다.' : 'Capture the decisions and open questions for this part of the plan.', theme, layout: 'statement', kicker: String(i + 1).padStart(2, '0') + ' / ' + (korean ? '실행 가이드' : 'IMPLEMENTATION GUIDE') };
  });
  return { operation: 'deck', title, slides: count === 1 ? [cover] : [cover, ...content, closing] };
}
