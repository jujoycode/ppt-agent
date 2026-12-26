import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './theme.css';
import '@ppt-agent/react/styles.css';
import { PptAgentProvider, usePptAgent } from '@ppt-agent/react';
import { PptEditor } from '@/components/ppt-agent/PptEditor';
import { DeckChat } from '@/components/ppt-agent/DeckChat';
import { DeckCanvas } from '@/components/ppt-agent/DeckCanvas';
import { DeckSlides } from '@/components/ppt-agent/DeckSlides';

const client = new QueryClient({ defaultOptions: { mutations: { retry: 2 } } });

function ComposedEditor() {
  const { panel, setPanel, downloadPptx } = usePptAgent();
  return <div data-ppt-agent="editor" className="two" style={{ width: 420, height: 750 }}>
    <div className="sc-workspace">
      <button type="button" onClick={downloadPptx}>Export PPTX</button>
      <div className="mobile-tabs">
        <button type="button" onClick={() => setPanel('chat')}>Chat</button>
        <button type="button" onClick={() => setPanel('canvas')}>Canvas</button>
        <button type="button" onClick={() => setPanel('slides')}>Slides</button>
      </div>
      <div className={'studio show-' + panel}>
        <DeckChat />
        <DeckCanvas />
        <DeckSlides />
      </div>
    </div>
  </div>;
}

function Host() {
  const [changed, setChanged] = useState(null);
  const [show, setShow] = useState(true);
  const [key, setKey] = useState('alpha');
  return <>
    <button className="sidebar" id="outside" onClick={() => setShow(!show)}>Host</button>
    <button id="switch" onClick={() => setKey(key === 'alpha' ? 'beta' : 'alpha')}>Switch</button>
    <output>{changed ? JSON.stringify(changed) : 'No edits'}</output>
    <div style={{ display: 'flex', gap: 16 }}>
      <PptEditor className="one" style={{ width: 1050, height: 750 }} storageKey={key}
        initialProject={{ deck: { title: 'First deck', slides: [{ title: 'First' }, { title: 'Second' }] } }}
        onProjectChange={project => setChanged(project)} />
      <QueryClientProvider client={client}>
        {show && <PptAgentProvider queryScope="account"
        apiBase="/company/slides/" fetcher={(url, init) => fetch(url, {
          ...init, headers: { ...init.headers, 'X-Host': 'custom' },
        })}><ComposedEditor /></PptAgentProvider>}
      </QueryClientProvider>
    </div>
  </>;
}

createRoot(document.getElementById('root')).render(<StrictMode><Host /></StrictMode>);
