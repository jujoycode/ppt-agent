import React, { useEffect, useState } from 'react';
import { Check, CircleAlert, Maximize, MessageSquare, PanelRight, X } from 'lucide-react';
import { initialMessages, sample } from './deck.js';
import { QueryBoundary } from './QueryBoundary.jsx';
import { exportDeck } from './export.js';
import { Button } from './ui.js';
import { IconButton } from './Controls.jsx';
import { Toolbar } from './Toolbar.jsx';
import { ChatPanel } from './ChatPanel.jsx';
import { Canvas } from './Canvas.jsx';
import { SlideList } from './SlideList.jsx';
import { Presentation, RenameDialog, SlideEditor } from './Dialogs.jsx';
import { MAX_SLIDES, useProject } from './useProject.js';
import { useDesigner } from './useDesigner.js';

const blankSlide = {
  name: 'New slide', layout: 'statement', theme: 'lavender', title: 'New slide', kicker: '',
  subtitle: '', footer: '', details: [],
};

export function Slidecraft({ className, style, ...props }) {
  return <div data-slidecraft="editor" className={className} style={style}>
    <QueryBoundary>
      <Workspace key={props.storageKey ?? ''} {...props} />
    </QueryBoundary>
  </div>;
}

function Workspace(props) {
  const { project, setProject, saved } = useProject(props);
  const { deck, messages, needsReview } = project;
  const [active, setActive] = useState(0);
  const [screen, setScreen] = useState('canvas');
  const [presenting, setPresenting] = useState(false);
  const [editor, setEditor] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);
  const openCanvas = () => setScreen('canvas');
  const designer = useDesigner({
    apiBase: props.apiBase?.replace(/\/+$/, ''), fetcher: props.fetcher, queryScope: props.queryScope,
    deck, active, setProject, onReady: changeDeck, openCanvas,
  });
  const { live, preview } = designer;
  const isWorking = Boolean(live);
  const displayDeck = preview?.deck ?? deck;
  const displayIndex = preview?.index ?? active;
  const total = preview?.total ?? displayDeck.slides.length;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

  function changeDeck(next, index = active, needsReview = false) {
    setProject(previous => ({ ...previous, deck: next, needsReview }));
    setActive(Math.min(index, Math.max(0, next.slides.length - 1)));
  }

  function changeSlides(slides, index) {
    changeDeck({ ...deck, slides }, index);
  }

  function startDeck(isSample) {
    if (isWorking) return;
    setProject(isSample ? { deck: sample, messages: initialMessages } : {
      deck: { title: 'Untitled deck', slides: [] },
      messages: [{ id: crypto.randomUUID(), role: 'assistant', text: 'What would you like to present? Share a topic, an audience, or the slides you have in mind.' }],
    });
    setActive(0);
    designer.setInput('');
    if (!isSample) setScreen('chat');
  }

  async function download() {
    setExporting(true);
    try {
      await exportDeck(deck);
      setToast({ message: 'PowerPoint downloaded' });
    } catch (error) {
      setToast({ message: error.message || 'Could not export the presentation.', error: true });
    } finally {
      setExporting(false);
    }
  }

  function stepSlide(delta) {
    setActive(index => Math.max(0, Math.min(deck.slides.length - 1, index + delta)));
  }

  function navigate(event) {
    if (event.defaultPrevented || isWorking || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    stepSlide(event.key === 'ArrowLeft' ? -1 : 1);
  }

  function addSlide() {
    if (deck.slides.length < MAX_SLIDES) setEditor({ slide: blankSlide, index: deck.slides.length });
  }
  const editSlide = index => setEditor({ slide: deck.slides[index], index });
  const chooseSlide = index => { setActive(index); openCanvas(); };

  return <div className="sc-workspace">
    <Toolbar title={displayDeck.title} saved={props.storageKey ? saved : undefined} isWorking={isWorking}
      empty={!deck.slides.length} exporting={exporting} onDownload={download} onPresent={() => setPresenting(true)}
      onRename={() => setRenaming(true)} onStart={startDeck} />
    <nav className="mobile-tabs" aria-label="Workspace panels">
      {[['chat', 'Chat', MessageSquare], ['canvas', 'Canvas', Maximize], ['slides', 'Slides (' + total + ')', PanelRight]]
        .map(([name, label, Icon]) => <Button variant="ghost" type="button" key={name} aria-pressed={screen === name}
          className={screen === name ? 'shown' : ''} onClick={() => setScreen(name)}><Icon size={15} /> {label}</Button>)}
    </nav>

    <div className={'studio show-' + screen} onKeyDown={event => {
      if (event.target.closest('.canvas-panel, .thumb-target')) navigate(event);
    }}>
      <ChatPanel messages={messages} hasSlides={deck.slides.length > 0} live={live} input={designer.input}
        setInput={designer.setInput} mode={designer.mode} model={designer.model} onRetry={designer.retry} onNew={() => startDeck(false)}
        onStop={designer.stop} onSubmit={designer.submit} />
      <Canvas selected={displayDeck.slides[displayIndex]} displayIndex={displayIndex} total={total}
        needsReview={needsReview} drawing={preview?.drawing} live={live} onEdit={editSlide} onAdd={addSlide}
        onReplay={designer.replay} onStop={designer.stop} onStep={stepSlide} />
      <SlideList slides={displayDeck.slides} total={total} active={displayIndex} isWorking={isWorking}
        onAdd={addSlide} onEdit={editSlide} onSelect={chooseSlide} onChange={changeSlides} />
    </div>

    {presenting && <Presentation deck={deck} active={active} onStep={stepSlide} onKeyDown={navigate} onClose={() => setPresenting(false)} />}
    {editor && <SlideEditor slide={editor.slide} onClose={() => setEditor(null)} onSave={slide => {
      const slides = [...deck.slides];
      slides[editor.index] = slide;
      changeSlides(slides, editor.index);
      setEditor(null);
      openCanvas();
    }} />}
    {renaming && <RenameDialog title={deck.title} onClose={() => setRenaming(false)} onSave={title => {
      changeDeck({ ...deck, title }, active, needsReview);
      setRenaming(false);
    }} />}
    {toast && <div className="toast" role="status">
      {toast.error ? <CircleAlert size={16} /> : <Check size={16} />}{toast.message}
      <IconButton label="Dismiss notification" onClick={() => setToast(null)}><X size={14} /></IconButton>
    </div>}
  </div>;
}
