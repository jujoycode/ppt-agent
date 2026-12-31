import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@ppt-agent/react/styles.css';
import { PptEditor } from '@/components/ppt-agent/PptEditor';
import './theme.css';

const flags = new URLSearchParams(location.search);
const withApi = flags.get('mode') !== 'demo';
const slides = [{ title: 'Original 1' }, { title: 'Original 2' }];
const sources = [{ id: 'map', name: 'Local map', url: '/wms', layers: 'test:map' }];
const failStore = {
  async get() { return undefined; },
  async putMany() { throw new Error('Photo storage is full.'); },
  async removeMany() {},
};
function Host() {
  const [key, setKey] = useState('alpha');
  const [project, setProject] = useState(null);
  return <main>
    <button id="switch-project" onClick={() => setKey(key === 'alpha' ? 'beta' : 'alpha')}>Switch project</button>
    <PptEditor style={{ height: 780 }} storageKey={key} initialProject={{ deck: { title: 'Fixture', slides } }}
      mapSources={sources} apiBase={withApi ? '/tool-api' : undefined} onProjectChange={setProject}
      photoStore={flags.get('mode') === 'broken-store' ? failStore : undefined} />
    <output>{JSON.stringify(project)}</output>
  </main>;
}
createRoot(document.getElementById('root')).render(<Host />);
