const normal = (text: string) => text.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const particle = '(?:은|는|이|가|을|를|의|에|에서|와|과|도|로|으로)?';
const numberToken = /(?<![\p{L}\p{N}.+\-])-?\+?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![\d.])/gu;

export function quotedEvidence(texts: readonly string[], quote: string) {
  const needle = normal(quote);
  if (!needle) return false;
  // Prevent a quoted numeric fragment from matching part of a larger number.
  const prefix = /^[.,]?\d/.test(needle) ? '(?<![\\d.,+\\-])' : '';
  const suffix = /\d(?:[.,]\d*)?$/.test(needle) ? '(?!\\d|[.,]\\d)' : '';
  const pattern = new RegExp(`${prefix}${escape(needle)}${suffix}`, 'u');
  return texts.some(text => pattern.test(normal(text)));
}


export function includesLabel(text: string, label: string) {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(normal(label))}${particle}(?![\\p{L}\\p{N}])`, 'u').test(normal(text));
}

export function quotedPlace(texts: readonly string[], query: string, city: boolean) {
  const token = escape(normal(query));
  const tail = city ? '(?!\\s*(?:국제\\s*|민간\\s*|가상\\s*|국내\\s*)?(?:공항|비행장|airport)\\b|\\s*(?:국제\\s*|민간\\s*|가상\\s*|국내\\s*)?(?:공항|비행장))' : '';
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${token}${particle}(?![\\p{L}\\p{N}])${tail}`, 'u');
  return texts.some(text => pattern.test(normal(text)));
}

export function chartValue(quote: string, category: string, value: number, series?: string, unit?: string) {
  const text = normal(quote);
  if (!includesLabel(text, category) || (series && !includesLabel(text, series)) || (unit && !text.includes(normal(unit)))) return false;
  // Remove a numeric category/series label before interpreting the one value in its evidence.
  let data = text;
  for (const token of series && series.length > category.length ? [series, category] : [category, series]) {
    if (token) data = data.replace(normal(token), '');
  }
  const matches = [...data.matchAll(numberToken)];
  return matches.length === 1 && Number(matches[0][0].replaceAll(',', '')) === value;
}

export function coordinates(quote: string, lat: number, lon: number) {
  const text = normal(quote);
  const number = '([+-]?\\d+(?:\\.\\d+)?)';
  const pairs = [...text.matchAll(new RegExp(`(?<![\\d.+-])${number}\\s*[,/]\\s*${number}(?![\\d.])`, 'g'))];
  return pairs.length === 1 && Number(pairs[0][1]) === lat && Number(pairs[0][2]) === lon;
}

export function tableCells(quote: string, cells: string[]) {
  const text = normal(quote);
  let offset = 0;
  for (const cell of cells) {
    if (!cell.trim()) continue;
    const value = escape(normal(cell));
    const match = new RegExp(`(?<![\\p{L}\\p{N}.,+-])${value}${particle}(?![\\p{L}\\p{N}])`, 'u').exec(text.slice(offset));
    if (!match) return false;
    offset += match.index + match[0].length;
  }
  return true;
}
