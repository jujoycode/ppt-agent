function styleLabel(slide) {
  return (slide.kicker || slide.name).replace(/^\d{1,2}\s*\/\s*/, '').trim();
}

export function reviewDemo(deck, indices, { korean, operation, prompt, measurements = [], preservePlaceCopy = false }) {
  const findings = [];
  const sectionLabels = deck.slides.some(slide => /^\d{1,2}\s*\//.test(slide.kicker || ''));
  const reference = operation === 'append' ? deck.slides.slice(0, indices[0]) : [];
  const requestedPalette = /mint|green|peach|pink|lavender|purple|dark|blue|bold|민트|초록|분홍|보라|어둡|강렬/i.test(prompt);
  for (const index of indices) {
    const slide = deck.slides[index];
    const label = styleLabel(slide);
    const changes = {};
    const notes = [];
    for (const item of measurements.filter(issue => issue.index === index)) {
      notes.push(item.feedback);
      if (item.clipped) {
        changes.textScale = { ...slide.textScale };
        for (const key of item.clipped) {
          changes.textScale[key] = Math.max(.65, (changes.textScale[key] || 1) * .8);
        }
      }
    }
    if (!preservePlaceCopy && sectionLabels && index > 0 && slide.layout !== 'cover' && label) {
      const kicker = String(index).padStart(2, '0') + ' / ' + label.toUpperCase();
      if (kicker !== slide.kicker) {
        changes.kicker = kicker;
        notes.push(korean ? '다른 슬라이드와 같은 번호 및 섹션 라벨 형식을 적용합니다.' : 'Match the numbered section labels used on the other slides.');
      }
    }
    if (!requestedPalette && reference.length && !reference.some(item => item.theme === slide.theme)) {
      const match = reference.find(item => item.layout === slide.layout && item.theme !== 'photo')
        || reference.find(item => item.theme !== 'photo');
      if (match) {
        changes.theme = match.theme;
        notes.push(korean ? '같은 레이아웃의 기존 슬라이드와 색상 팔레트를 맞춥니다.' : 'Match the palette of the existing deck.');
      }
    }
    if (notes.length) findings.push({ index, feedback: notes.join(' '), changes });
  }
  const summary = findings.length
    ? (korean ? '화면 구성과 스타일에서 조정할 부분이 있습니다.' : 'I found areas to adjust in the slide layout or styling.')
    : (korean ? '텍스트 영역, 색상, 섹션 라벨 검사를 통과했습니다.' : 'Text fits and the palette and section labels are consistent.');
  return { summary, findings, passed: findings.length === 0 };
}

export function reviseDemo(deck, review) {
  return review.findings.map(({ index, changes }) => ({ index, slide: { ...deck.slides[index], ...changes } }));
}
