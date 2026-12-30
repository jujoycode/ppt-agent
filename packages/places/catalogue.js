import { airports, asOf, cities } from './records.js';

function city([id, country, ko, en, name, englishName, lat, lon]) {
  const capital = id === 1835848 || id === 1871859;
  const nation = country === 'KR' ? '대한민국' : '북한';
  const nationEn = country === 'KR' ? 'South Korea' : 'North Korea';
  const aliases = [name.endsWith('시') ? name.slice(0, -1) : name + '시'];
  if (name === '광주광역시') aliases.push('광주', '광주시');
  if (id === 1841810) aliases.push('경기 광주', '경기도 광주', '경기 광주시', 'Gwangju, Gyeonggi');
  if (id === 1846266) aliases.push('Jeju');
  if (country === 'KP') aliases.push(`북한 ${name}`);
  return {
    id: 'geonames-' + id, name, englishName, kind: 'city', country, aliases,
    region: { ko, en }, position: { lat, lon },
    source: { name: 'GeoNames', url: `https://www.geonames.org/${id}/`, asOf },
    summary: capital ? {
      ko: `${name}: ${nation}의 수도.`, en: `${englishName} is the capital of ${nationEn}.`,
    } : {
      ko: `${name}: ${ko === name || ko.startsWith(name) ? nation + '의 도시' : ko + '에 있는 도시'}.`,
      en: `${englishName} is a city in ${en === englishName ? nationEn : `${en}, ${nationEn}`}.`,
    },
  };
}

function airport([icao, iata, country, ko, en, name, englishName, lat, lon, ...aliases]) {
  return {
    id: 'oa-' + icao.toLowerCase(), name, englishName, kind: 'airport', country, aliases,
    region: { ko, en }, position: { lat, lon }, codes: { iata, icao },
    source: { name: 'OurAirports', url: `https://ourairports.com/airports/${icao}/`, asOf },
    summary: {
      ko: `${name}: ${ko}에 있는 민간 여객공항.`,
      en: `${englishName} is a civil passenger airport in ${en}.`,
    },
  };
}

export const places = [...cities.map(city), ...airports.map(airport)];
