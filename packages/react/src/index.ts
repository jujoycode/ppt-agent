'use client';

import './fonts.css';
import './style.css';

export { PptAgentProvider, usePptAgent } from './runtime';
export { SlideView } from './slide-view';
export { MAX_SLIDES } from './useProject.js';
export { agents, agentIds, maxReviews } from './agents.js';
export { styles } from './deck.js';
export { isMapSlide, normalizeMapData, parseCoordinateRows } from './map-input.js';
export { defaultMapExtent } from './map-scene.js';
export type * from './types';
