'use client';

import React, { useState } from 'react';
import {
  AudioWaveform, Check, ChevronLeft, ChevronRight, CircleAlert, Maximize, Minus, Plus, RotateCcw, Square,
} from 'lucide-react';
import { Badge, Button, Separator } from './ui';
import { AddSlideMenu, Brand, IconButton } from './Controls';
import { SlideView, usePptAgent } from '@ppt-agent/react';

export function DeckCanvas({ onEdit, onAdd, onAddMap }: { onEdit?: (index: number) => void; onAdd?: () => void; onAddMap?: () => void } = {}) {
  const { displayDeck, displayIndex, total, project, designer, stepSlide } = usePptAgent();
  const { needsReview } = project;
  const { live, preview } = designer;
  const selected = displayDeck.slides[displayIndex];
  const drawing = preview?.drawing;
  const [zoom, setZoom] = useState(100);
  const isWorking = Boolean(live);
  return <section tabIndex={-1} className="canvas-panel" aria-label="Canvas">
    <div className="panel-heading canvas-heading">
      <div className="panel-title"><div className="canvas-symbol"><Maximize size={16} /></div><h1>Canvas</h1></div>
      <div className="canvas-actions">
        <Badge variant="secondary" className={'live-pill ' + (isWorking ? 'live-active' : '')}><span /> Live Draw</Badge>
        {isWorking ? <Button type="button" variant="outline" className="sc-button replay-button" onClick={designer.stop}><Square size={12} /><span>Stop</span></Button>
          : selected && (!selected.kind || selected.kind === 'text') && !selected.photo && <Button type="button" variant="outline" className="sc-button replay-button" onClick={designer.replay}><RotateCcw size={14} /><span>Replay</span></Button>}
      </div>
    </div>
    <div className="canvas-area">
      <div className="stage-scroll">
        {selected ? <div className="stage" style={{ '--zoom': zoom / 100 } as React.CSSProperties}>
          <div className="stage-caption"><span><span className="slide-index">SLIDE {String(displayIndex + 1).padStart(2, '0')}</span><span className="caption-divider" />{selected.name}</span><span className="aspect">16:9</span></div>
          <div className="slide-frame" onDoubleClick={() => !isWorking && onEdit?.(displayIndex)}>
            <SlideView key={displayIndex} slide={selected} index={displayIndex} total={total}
              drawing={drawing} korean={live?.korean} />
          </div>
          <div className="stage-state" role="status">
            {live && <><span className="state-live"><AudioWaveform size={14} /></span>{live.label}…</>}
            {!isWorking && needsReview && <><span className="pending-review"><CircleAlert size={14} /></span>Needs review</>}
            {!isWorking && !needsReview && <><span><Check size={14} /></span>Design complete</>}
          </div>
        </div> : <div className="empty-canvas">
          <Brand size={45} /><h2>Your canvas is ready</h2><p>Describe your presentation in chat, or add a slide to start from scratch.</p>
          {onAdd && <AddSlideMenu onAdd={onAdd} onAddMap={onAddMap}>
            <Button type="button" variant="outline" className="sc-button" disabled={isWorking}
              onClick={onAddMap ? undefined : onAdd}><Plus size={16} /> Add a slide</Button>
          </AddSlideMenu>}
        </div>}
      </div>
      <div className="zoom-bar" aria-label="Canvas controls">
        <IconButton label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(value => value - 10)}><Minus size={16} /></IconButton>
        <Button variant="ghost" type="button" className="zoom-value" title="Reset zoom" onClick={() => setZoom(100)}>{zoom}%</Button>
        <IconButton label="Zoom in" disabled={zoom >= 160} onClick={() => setZoom(value => value + 10)}><Plus size={16} /></IconButton>
        <Separator orientation="vertical" className="vertical-divider" />
        <IconButton label="Fit to canvas" onClick={() => setZoom(100)}><Maximize size={15} /></IconButton>
      </div>
    </div>
    <footer className="canvas-footer">
      <span><span className={'footer-dot ' + (isWorking ? 'purple-dot' : '')} />{isWorking ? 'Drawing' : 'Ready'}</span>
      <div className="footer-pages">
        <IconButton label="Previous slide" disabled={isWorking || displayIndex <= 0} onClick={() => stepSlide(-1)}><ChevronLeft size={16} /></IconButton>
        <span>{total ? displayIndex + 1 : 0} / {total}</span>
        <IconButton label="Next slide" disabled={isWorking || displayIndex >= total - 1} onClick={() => stepSlide(1)}><ChevronRight size={16} /></IconButton>
      </div>
      <span className="footer-format">Widescreen <span>·</span> 16:9</span>
    </footer>
  </section>;
}
