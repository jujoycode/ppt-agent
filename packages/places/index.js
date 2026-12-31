import { places } from './catalogue.js';

export { places };

function key(value) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').replace(/(?<=[가-힣]) (?=[가-힣])/g, '');
}

const byName = new Map();
const byId = new Map();
for (const place of places) {
  byId.set(place.id, place);
  const qualified = [`${place.region.ko} ${place.name}`, `${place.englishName}, ${place.region.en}`];
  for (const alias of new Set([place.name, place.englishName, ...qualified, ...place.aliases, ...Object.values(place.codes ?? {})].map(key))) {
    const matches = byName.get(alias);
    if (matches) matches.push(place);
    else byName.set(alias, [place]);
  }
}

const koMarker = /지도(?:\s*위)?\s*(?:에서|에|상에)\s*([^.!?;\n]*?)(?:표시|표기|마킹|찍)/u;
const enMarker = /\b(?:mark|pin|plot|show)\s+([^.!?;\n]+?)\s+(?:on|in)\s+(?:the |a )?map\b/i;
const mapOnly = /^\s*(?:지도\s*슬라이드(?:를)?\s*(?:만들어|추가해)(?:\s*(?:줘|주세요))?|(?:please\s+)?(?:create|add) a map slide)[.!?\s]*$/i;
const mapPlacement = /지도(?:\s*위)?\s*(?:에서|에|상에|로)[^.!?;\n]*(?:보여|그려|배치|얹)|\b(?:map)\b[^.!?;\n]*(?:pin|mark|plot|location|marker)\b/i;
const explanation = /설명|소개|개요|\b(?:explain|describe|introduce|overview)\b/i;
const append = /(?:^|\s)추가(?:해(?:\s*(?:줘|주세요|주십시오))?|하(?:자|세요|십시오))?[.!?\s]*$|^\s*(?:please\s+)?(?:add|append|insert)\b/i;
const placeList = /[,/;&+]|(?:와|과|및|그리고)\s+|\s+and\s+/i;

function unquote(text) {
  return text.trim().replace(/^["'“‘「『]+|["'”’」』]+$/g, '').trim();
}

function matchesFor(target) {
  const exact = byName.get(key(unquote(target)));
  if (exact) return exact;
  const stripped = target.trim().replace(/(?:에서|을|를|에|의)\s*$/, '');
  return byName.get(key(unquote(stripped))) ?? [];
}

export function getPlaceById(id) {
  return byId.get(id);
}

export function lookupPlace(query) {
  const candidates = matchesFor(query);
  if (candidates.length === 1) return { kind: 'found', place: candidates[0] };
  return candidates.length ? { kind: 'ambiguous', candidates: [...candidates] } : { kind: 'missing' };
}

function parseTargets(prompt, match, korean) {
  const before = prompt.slice(0, match.index).trim();
  const tail = prompt.slice(match.index + match[0].length);
  const subject = match[1].trim() || (korean ? before.replace(/^(?:기존 덱에|현재 덱에|이 덱에)\s*/, '') : '');
  const secondary = korean
    ? tail.replace(/^(?:하고|한 뒤|한 후|한 다음|해(?:서|주고)?|고|어(?:서|주고)?)[,;\s]*/, '').match(/^(.*?)\s*(?:(?:에\s*(?:대한|관한|대해)|[을를]|의)\s*)?(?:설명|소개|개요)/)?.[1]
    : tail.match(/^[,;\s]*(?:and\s+)?(?:then\s+)?(?:explain|describe|introduce)\s+(.+?)(?:\s+(?:in|on|for|with)\b|[,;.!?]|$)/i)?.[1];
  return { subject, secondary: secondary?.trim(), tail };
}

export function resolvePlaceDeckRequest(prompt, existingCount, maxSlides) {
  prompt = prompt.normalize('NFKC');
  const ko = koMarker.exec(prompt);
  const marker = ko ?? enMarker.exec(prompt);
  const korean = /[가-힣]/u.test(prompt);
  const reject = (reason, koMessage, enMessage) => ({ kind: 'rejected', reason, message: korean ? koMessage : enMessage });
  if (!marker && !mapOnly.test(prompt) && !mapPlacement.test(prompt)) return { kind: 'text' };
  if (!explanation.test(prompt)) {
    return reject('map-only', '지도만 만들려면 슬라이드 추가 메뉴의 지도 슬라이드를 선택하세요.', 'To create only a map, choose Add map slide in the editor.');
  }
  const unknown = () => reject('unknown', '목록에서 장소를 찾지 못했습니다. 도시명이나 민간 공항 이름·코드를 확인한 뒤 다시 요청해 주세요.',
    'Place not found. Check the city name or civil airport name or code and try again.');
  const multiple = () => reject('multiple', '지도와 설명에 같은 장소 한 곳만 지정해 주세요.', 'Use the same single place for the map and explanation.');
  const ambiguous = candidates => {
    const label = p => `${korean ? p.name : p.englishName} (${korean ? p.region.ko : p.region.en}${p.codes?.iata ? ` · ${p.codes.iata}` : ''})`;
    const names = candidates.map(label).join(', ');
    return reject('ambiguous', `장소 후보가 여러 개입니다: ${names}. 지역이나 공항 코드를 포함해 다시 요청해 주세요.`,
      `More than one place matches: ${names}. Include the region or airport code and try again.`);
  };
  if (!marker) return unknown();
  const { subject, secondary, tail } = parseTargets(prompt, marker, Boolean(ko));
  if (koMarker.test(tail) || enMarker.test(tail) || mapPlacement.test(tail)) return multiple();
  if (!secondary) return unknown();
  const candidates = matchesFor(subject);
  if (!candidates.length) return placeList.test(subject) ? multiple() : unknown();
  if (candidates.length > 1) return ambiguous(candidates);
  const [place] = candidates;
  if (secondary && !/^(?:it|this place|이\s*(?:장소|곳))$/i.test(secondary)) {
    const other = matchesFor(secondary);
    if (!other.length) return placeList.test(secondary) ? multiple() : unknown();
    if (!other.includes(place)) return multiple();
    if (other.length > 1) return ambiguous(other);
  }
  const operation = existingCount ? 'append' : 'deck';
  if (existingCount && (!append.test(prompt) || /추가\s*(?:말고|하지\s*마)|\b(?:do not|don't)\s+(?:add|append|insert)\b/i.test(prompt))) {
    return reject('needs-append', '새 덱을 시작하거나 요청에 ‘추가해줘’를 넣어 주세요. 기존 슬라이드는 덮어쓰지 않습니다.',
      'Start a new deck or ask to add the slides. Existing slides will not be replaced.');
  }
  const requested = [...prompt.matchAll(/(-?\d+(?:\.\d+)?)\s*(?:[- ]?slides?\b|장|페이지)/gi)];
  const count = requested.length ? Number(requested[0][1]) : 2;
  const available = maxSlides - existingCount;
  if (!Number.isInteger(count) || count < 2 || count > available || requested.some(entry => Number(entry[1]) !== count)) {
    const koMessage = available >= 2 ? `지도 포함 2~${available}장을 요청할 수 있습니다.` : '지도와 설명을 함께 추가하려면 빈 자리가 2장 이상 필요합니다.';
    const enMessage = available >= 2 ? `Request 2–${available} slides including the map.` : 'Adding a map and explanation needs at least two free slide slots.';
    return reject('capacity', koMessage, enMessage);
  }
  return { kind: 'place', place, operation, count, korean };
}

export function placeExplanation(place, textCount, korean) {
  const lang = korean ? 'ko' : 'en';
  const name = korean ? place.name : place.englishName;
  const region = place.region[lang];
  const country = place.country === 'KR' ? (korean ? '대한민국' : 'South Korea') : (korean ? '북한' : 'North Korea');
  const kind = place.kind === 'city' ? (korean ? '도시' : 'City') : (korean ? '민간 여객공항' : 'Civil passenger airport');
  const codes = [place.codes?.iata, place.codes?.icao].filter(Boolean).join(' / ');
  const info = place.summary[lang];
  const source = `${korean ? '출처' : 'Source'}|${place.source.name}`;
  const point = korean ? '지도 표식은 소개 자료의 대표 위치입니다.' : 'The dot is a reference point for this presentation.';
  const scope = korean ? '표식은 항법이나 운항 판단에 사용할 수 없습니다.' : 'This marker is not for navigation or flight decisions.';
  const labels = korean ? ['지역', '장소 유형', '한글 이름', '영문 이름', '지도 표식', '자료 출처', '스냅샷 기준', '사용 범위', '요약']
    : ['Region', 'Place type', 'Korean name', 'English name', 'Map marker', 'Data source', 'Snapshot date', 'Intended use', 'Summary'];
  const facts = [
    `${region} · ${country}`, kind, place.name, place.englishName, point, place.source.name, place.source.asOf, scope, info,
  ];
  const topics = labels.map((label, index) => [label, facts[index]]);
  topics.splice(2, 0, codes ? [korean ? '공항 코드' : 'Airport codes', codes] : [korean ? '소속 국가' : 'Country', country]);
  const kicker = korean ? '장소 소개' : 'PLACE OVERVIEW';
  const lead = { title: name, subtitle: info, kicker, footer: '', details: [
    `${korean ? '지역' : 'Region'}|${region} · ${country}`,
    `${kind}|${codes || (korean ? place.englishName : place.name)}`,
    source,
  ] };
  return [lead, ...topics.slice(0, textCount - 1).map(([label, subtitle]) => ({
    title: `${name} · ${label}`, subtitle, kicker, footer: '', details: [source],
  }))];
}
