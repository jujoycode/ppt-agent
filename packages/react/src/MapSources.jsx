import { createContext } from 'react';

/** @type {readonly import('./types').MapSource[]} */
export const noMapSources = [];
export const MapSources = createContext(noMapSources);
