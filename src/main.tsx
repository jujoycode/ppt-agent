import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './host.css';
import { Slidecraft } from './slidecraft';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Slidecraft apiBase="/api" storageKey="slidecraft-project-v1" />
  </StrictMode>,
);
