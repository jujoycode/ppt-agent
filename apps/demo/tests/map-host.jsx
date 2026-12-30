import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { defaultMapExtent, SlideView } from '@ppt-agent/react';
import '@ppt-agent/react/styles.css';
import { PptEditor } from '@/components/ppt-agent/PptEditor';
import './theme.css';

const sources = [
  { id: 'peninsula', name: 'Peninsula', url: '/wms', layers: 'test:peninsula', attribution: 'Test map' },
  { id: 'alternate', name: 'Alternate', url: '/wms', layers: 'test:alternate' },
  { id: 'broken', name: 'Broken', url: '/wms', layers: 'test:broken' },
];
const mapSlide = { kind: 'map', title: 'Airspace example', map: { sourceId: 'peninsula', extent: defaultMapExtent(), showReferenceLabels: true, features: [
  { kind: 'point', id: 'origin', label: 'Origin', color: '#21748d', position: { lat: 37.5, lon: 127 } },
] } };
const textSlide = { title: 'Text example' };
const mode = new URLSearchParams(location.search).get('mode');
const pt = (lat, lon) => ({ lat, lon });
const pptxSlide = { ...mapSlide, map: { ...mapSlide.map, sourceId: mode === 'pptx-broken' ? 'broken' : mode === 'pptx-missing' ? 'missing' : 'peninsula',
  features: [
    ...mapSlide.map.features,
    { kind: 'polygon', id: 'area-p1', label: 'Zone', color: '#21748d', points: [pt(35, 125), pt(36, 125), pt(36, 126)] },
    { kind: 'route', id: 'route-h', label: 'Horizontal', color: '#664485', points: [pt(35, 127), pt(35, 130)], showAircraft: false },
    { kind: 'route', id: 'route-v', label: 'Vertical', color: '#664485', points: [pt(35, 128), pt(38, 128)], showAircraft: false },
    { kind: 'aircraft', id: 'aircraft-a1', label: 'Aircraft A1', color: '#664485', position: pt(36, 128), headingDeg: 45 },
  ] } };

function Probe() {
  const [sourceId, setSourceId] = useState('peninsula');
  return <main style={{ width: 1000 }}>
    <button onClick={() => setSourceId('alternate')}>Switch layer</button>
    <button onClick={() => setSourceId('broken')}>Broken layer</button>
    <button onClick={() => setSourceId('missing')}>Remove layer</button>
    <SlideView slide={{ ...mapSlide, map: { ...mapSlide.map, sourceId } }} mapSources={sources} />
  </main>;
}

function Host() {
  const [project, setProject] = useState(null);
  const placeChat = mode?.startsWith('place-');
  const slides = placeChat
    ? ['place-append', 'place-stop', 'place-existing'].includes(mode) ? [mapSlide, textSlide]
      : mode === 'place-full' ? Array.from({ length: 11 }, () => textSlide) : []
    : mode === 'agent' ? [mapSlide, textSlide, { ...mapSlide, title: 'Second map' }, { title: 'Draft target' }] :
      mode?.startsWith('pptx') ? [pptxSlide, textSlide] : [mode === 'text' || mode === 'editor' ? textSlide : mapSlide];
  const initialProject = { deck: { title: 'Map briefing', slides } };
  return <main><PptEditor className="map-host" style={{ height: 780 }} mapSources={mode === 'text' || mode === 'place-no-map'
    ? [] : mode === 'place-broken' ? [sources[2]] : sources}
    apiBase={['agent', 'place-remote', 'place-append', 'place-stop'].includes(mode) ? '/model' : undefined}
    storageKey={mode === 'editor' ? 'map-editor-test' : mode === 'resize' ? 'map-resize-test' :
      mode === 'place-local' ? 'place-deck-test' : placeChat ? `${mode}-test` : undefined}
    initialProject={initialProject} onProjectChange={setProject} />
    <output>{JSON.stringify(project)}</output></main>;
}

createRoot(document.getElementById('root')).render(mode === 'probe' ? <Probe /> : <Host />);
