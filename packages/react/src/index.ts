'use client';

import { lazy } from 'react';
import './fonts.css';
import './style.css';

export { PptAgentProvider, usePptAgent } from './runtime';
export { SlideView } from './slide-view';
export { MAX_SLIDES } from './useProject.js';
export { agents, agentIds, maxReviews } from './agents.js';
export { styles } from './deck.js';
export { isMapSlide, normalizeMapData, normalizeMapFeature, parseCoordinateRows } from './map-input.js';
export { defaultMapExtent } from './map-scene.js';
export const MapViewport = lazy(() => import('./MapViewport'));
export type * from './types';
