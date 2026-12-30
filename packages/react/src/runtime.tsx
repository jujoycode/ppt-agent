import { createContext, useContext, useState } from 'react';
import { initialMessages, normalizeSlide, sample } from './deck.js';
import { exportDeck } from './export.js';
import { QueryBoundary } from './QueryBoundary.jsx';
import { MapSources, noMapSources } from './MapSources.jsx';
import type { Deck, RuntimeOptions, Slide, PptAgentProviderProps } from './types';
import { useDesigner } from './useDesigner.js';
import { MAX_SLIDES, useProject } from './useProject.js';

const PptAgentContext = createContext<ReturnType<typeof useRuntime> | null>(null);

export function PptAgentProvider({ children, ...options }: PptAgentProviderProps) {
  return (
    <QueryBoundary>
      <MapSources.Provider value={options.mapSources ?? noMapSources}>
        <RuntimeProvider key={options.storageKey} options={options}>
          {children}
        </RuntimeProvider>
      </MapSources.Provider>
    </QueryBoundary>
  );
}

function RuntimeProvider({ children, options }: {
  children: PptAgentProviderProps['children'];
  options: RuntimeOptions;
}) {
  return <PptAgentContext.Provider value={useRuntime(options)}>{children}</PptAgentContext.Provider>;
}

export function usePptAgent() {
  const runtime = useContext(PptAgentContext);
  if (!runtime) throw new Error('usePptAgent must be used inside a PptAgentProvider.');
  return runtime;
}

function useRuntime(options: RuntimeOptions) {
  const { project, setProject, saved } = useProject(options);
  const { deck } = project;
  const [activeIndex, setActiveIndex] = useState(0);
  const [panel, setPanel] = useState<'chat' | 'canvas' | 'slides'>('canvas');
  const active = Math.min(activeIndex, Math.max(0, deck.slides.length - 1));

  const designer = useDesigner({
    apiBase: options.apiBase?.replace(/\/+$/, ''),
    fetcher: options.fetcher,
    queryScope: options.queryScope,
    mapSources: options.mapSources,
    deck, active, setProject,
    onReady: changeDeck,
    openCanvas: () => setPanel('canvas'),
  });
  const isWorking = designer.live !== null;
  const displayDeck = designer.preview?.deck ?? deck;
  const displayIndex = designer.preview?.index ?? active;
  const total = designer.preview?.total ?? displayDeck.slides.length;

  function changeDeck(next: Deck, index: number, needsReview = false) {
    setProject(previous => ({ ...previous, deck: next, needsReview }));
    setActiveIndex(Math.max(0, Math.min(index, next.slides.length - 1)));
  }

  function changeSlides(slides: Slide[], index: number) {
    if (isWorking || slides.length > MAX_SLIDES) return;
    const normalized = slides.map(normalizeSlide);
    if (normalized.some(slide => slide === null)) return;
    changeDeck({ ...deck, slides: normalized.filter(slide => slide !== null) }, index);
  }

  function renameDeck(title: string) {
    if (!isWorking && title.trim()) {
      changeDeck({ ...deck, title: title.trim().slice(0, 100) }, active, project.needsReview);
    }
  }

  function startDeck(useSample = false) {
    if (isWorking) return;
    setProject(useSample ? { deck: sample, messages: initialMessages } : {
      deck: { title: 'Untitled deck', slides: [] },
      messages: [{
        id: crypto.randomUUID(), role: 'assistant',
        text: 'What would you like to present? Share a topic, an audience, or the slides you have in mind.',
      }],
    });
    setActiveIndex(0);
    designer.setInput('');
    if (!useSample) setPanel('chat');
  }

  function selectSlide(index: number) {
    if (isWorking || !deck.slides[index]) return;
    setActiveIndex(index);
    setPanel('canvas');
  }

  function stepSlide(delta: number) {
    if (isWorking) return;
    setActiveIndex(index => Math.max(0, Math.min(deck.slides.length - 1, index + delta)));
  }

  async function downloadPptx() {
    if (!isWorking && deck.slides.length) await exportDeck(deck, options.mapSources);
  }

  return {
    project, saved: options.storageKey ? saved : undefined,
    active, displayDeck, displayIndex, total,
    panel, setPanel,
    mapSources: options.mapSources ?? noMapSources,
    isWorking, designer,
    changeSlides, renameDeck, startDeck, selectSlide, stepSlide, downloadPptx,
  };
}
