import { defaultMapExtent } from './map-scene.js';

/** @param {import('@ppt-agent/places').Place} place
 * @param {string} sourceId
 * @param {boolean} korean
 * @returns {import('./types').MapSlide}
 */
export function buildPlaceMapSlide(place, sourceId, korean) {
  const label = korean ? place.name : place.englishName;
  const title = korean ? `${label} 위치` : `${label} on the map`;
  return {
    kind: 'map', name: title.slice(0, 55), title,
    layout: 'statement', theme: 'lavender', subtitle: '', kicker: '', footer: '', details: [],
    map: {
      sourceId, extent: defaultMapExtent(), showReferenceLabels: false,
      features: [{ kind: 'point', id: place.id, label, color: '#21748d', position: { ...place.position } }],
    },
  };
}
