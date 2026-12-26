import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './host.css';
import '@ppt-agent/react/styles.css';
import { PptEditor } from '@/components/ppt-agent/PptEditor';

const storageKey = 'ppt-agent-project-v1';

try {
  // Keep decks saved by the first demo available under the new name.
  if (localStorage.getItem(storageKey) === null) {
    const previous = localStorage.getItem('slidecraft-project-v1');
    if (previous !== null) localStorage.setItem(storageKey, previous);
  }
} catch {
  // The editor still works when browser storage is unavailable.
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PptEditor apiBase="/api" storageKey={storageKey} />
  </StrictMode>,
);
