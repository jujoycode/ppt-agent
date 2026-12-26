import React from 'react';
import { ArrowDown, ArrowUp, Copy, Ellipsis, PanelRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { IconButton } from './Controls.jsx';
import { Slide } from './Slide.jsx';
import { MAX_SLIDES } from './useProject.js';
import { Badge, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui.js';

export function SlideList({ slides, total, active, isWorking, onAdd, onEdit, onSelect, onChange }) {
  const full = total >= MAX_SLIDES;
  function duplicate(index) {
    const next = [...slides];
    next.splice(index + 1, 0, { ...slides[index] });
    onChange(next, index + 1);
  }
  function move(index, delta) {
    const next = [...slides];
    next.splice(index, 1);
    next.splice(index + delta, 0, slides[index]);
    onChange(next, index + delta);
  }
  function remove(index) {
    onChange(slides.filter((_, i) => i !== index), active > index ? active - 1 : active);
  }
  return <aside className="sidebar slides-panel" aria-label="Slides">
    <div className="panel-heading">
      <div className="panel-title">
        <PanelRight size={17} /><h2>Slides</h2><Badge variant="secondary" className="count">{total}</Badge>
      </div>
      <IconButton label="Add slide" disabled={isWorking || full} onClick={onAdd}><Plus size={19} /></IconButton>
    </div>
    <div className="slides-list">
      {slides.map((slide, index) => <div className={'thumb-item ' + (active === index ? 'selected' : '')} key={index}>
        <Button variant="ghost" type="button" className="thumb-target" onClick={() => onSelect(index)}
          disabled={isWorking} aria-label={'Slide ' + (index + 1) + ': ' + slide.name} aria-current={active === index ? 'true' : undefined}>
          <div className="thumb-preview"><Slide slide={slide} index={index} total={total} small /></div>
          <div className="thumb-caption"><span className="thumb-index">{String(index + 1).padStart(2, '0')}</span><span>{slide.name}</span></div>
        </Button>
        <div className="thumb-menu">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={'Options for slide ' + (index + 1)} disabled={isWorking}><Ellipsis size={16} /></IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" data-slidecraft="menu" sideOffset={4}>
              <DropdownMenuItem onSelect={() => onEdit(index)}><Pencil size={14} /> Edit slide</DropdownMenuItem>
              <DropdownMenuItem disabled={full} onSelect={() => duplicate(index)}><Copy size={14} /> Duplicate</DropdownMenuItem>
              <DropdownMenuItem disabled={index === 0} onSelect={() => move(index, -1)}><ArrowUp size={14} /> Move up</DropdownMenuItem>
              <DropdownMenuItem disabled={index === total - 1} onSelect={() => move(index, 1)}><ArrowDown size={14} /> Move down</DropdownMenuItem>
              <DropdownMenuItem className="danger" onSelect={() => remove(index)}><Trash2 size={14} /> Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>)}
      <Button variant="outline" type="button" className="add-slide" disabled={isWorking || full} onClick={onAdd}>
        <Plus size={15} /> New slide
      </Button>
    </div>
  </aside>;
}
