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
  const slides = mode === 'agent' ? [mapSlide, textSlide, { ...mapSlide, title: 'Second map' }, { title: 'Draft target' }] :
    [mode === 'text' || mode === 'editor' ? textSlide : mapSlide];
  const initialProject = { deck: { title: 'Map briefing', slides } };
  return <main><PptEditor className="map-host" style={{ height: 780 }} mapSources={mode === 'text' ? [] : sources}
    apiBase={mode === 'agent' ? '/model' : undefined}
    storageKey={mode === 'editor' ? 'map-editor-test' : undefined} initialProject={initialProject} onProjectChange={setProject} />
    <output>{JSON.stringify(project)}</output></main>;
}

createRoot(document.getElementById('root')).render(mode === 'probe' ? <Probe /> : <Host />);
