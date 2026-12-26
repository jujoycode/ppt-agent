import React, { useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import {
  Button, Dialog, DialogContent, DialogFooter, DialogTitle, Input, Label, Select,
  SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea,
} from './ui.js';
import { IconButton } from './Controls.jsx';
import { normalizeSlide, styles } from './deck.js';
import { Slide } from './Slide.jsx';

function EditorDialog({ title, action, onSave, onClose, children, initialFocus }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent data-slidecraft="dialog" aria-describedby={undefined}
      onOpenAutoFocus={event => {
        if (initialFocus?.current) {
          event.preventDefault();
          initialFocus.current.focus();
        }
      }}>
      <DialogTitle>{title}</DialogTitle>
      <form className="editor-form" onSubmit={event => {
        event.preventDefault();
        event.stopPropagation();
        onSave();
      }}>
        {children}
        <DialogFooter className="dialog-actions">
          <Button className="sc-button" variant="outline" type="button" onClick={onClose}>Cancel</Button>
          <Button className="sc-button sc-primary" type="submit">{action}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function SelectField({ label, options, value, onChange }) {
  const id = useId();
  return <div className="editor-field">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id}><SelectValue /></SelectTrigger>
      <SelectContent data-slidecraft="select" position="popper" sideOffset={4}>
        {options.map(option => <SelectItem key={option} value={option}>
          {option[0].toUpperCase() + option.slice(1)}
        </SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}

function TextField({ label, rows, inputRef, ...props }) {
  const id = useId();
  return <div className="editor-field">
    <Label htmlFor={id}>{label}</Label>
    {rows ? <Textarea ref={inputRef} id={id} rows={rows} {...props} /> : <Input id={id} {...props} />}
  </div>;
}

export function SlideEditor({ slide, onSave, onClose }) {
  const [draft, setDraft] = useState(() => ({ ...slide, details: slide.details?.join('\n') || '' }));
  const headline = useRef(null);
  const change = key => value => setDraft(prev => ({ ...prev, [key]: value }));
  const field = key => ({ value: draft[key] ?? '', onChange: event => change(key)(event.target.value) });
  function save() {
    const clean = normalizeSlide({ ...draft, details: draft.details.split('\n') });
    if (clean) onSave(clean);
    else headline.current?.focus();
  }
  return <EditorDialog title="Edit slide" action="Save slide" onSave={save} onClose={onClose} initialFocus={headline}>
    <TextField label="Slide name" maxLength={55} {...field('name')} />
    <TextField label="Headline" required rows={2} inputRef={headline} maxLength={120} {...field('title')} />
    <TextField label="Subtitle" rows={2} maxLength={190} {...field('subtitle')} />
    <div className="form-row">
      <SelectField label="Layout" options={['cover', 'statement', 'cards', 'closing']}
        value={draft.layout} onChange={change('layout')} />
      <SelectField label="Theme" options={Object.keys(styles)} value={draft.theme} onChange={change('theme')} />
    </div>
    <div className="form-row">
      <TextField label="Top label" maxLength={55} {...field('kicker')} />
      <TextField label="Footer" maxLength={55} {...field('footer')} />
    </div>
    {['statement', 'cards'].includes(draft.layout) && <TextField
      label={draft.layout === 'cards' ? 'Cards · one “Title|Description” per line' : 'Supporting points · one per line'}
      rows={3} maxLength={512} {...field('details')} />}
  </EditorDialog>;
}

export function RenameDialog({ title, onSave, onClose }) {
  const [name, setName] = useState(title);
  return <EditorDialog title="Rename deck" action="Save name" onSave={() => name.trim() && onSave(name.trim())} onClose={onClose}>
    <TextField label="Deck name" required value={name} maxLength={100} onChange={event => setName(event.target.value)} />
  </EditorDialog>;
}

export function Presentation({ deck, active, onStep, onClose, onKeyDown }) {
  const total = deck.slides.length;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent data-slidecraft="presentation" aria-label="Presentation" aria-describedby={undefined}
      showCloseButton={false} onKeyDown={onKeyDown}>
      <div className="presentation-top">
        <DialogTitle><span className="sr-only">Presentation · </span>{deck.title}</DialogTitle>
        <IconButton label="Exit presentation" onClick={onClose}><X size={21} /></IconButton>
      </div>
      <div className="presentation-slide"><Slide slide={deck.slides[active]} index={active} total={total} /></div>
      <div className="presentation-controls">
        <IconButton label="Previous slide" disabled={active === 0} onClick={() => onStep(-1)}><ArrowLeft size={20} /></IconButton>
        <span>{active + 1} / {total}</span>
        <IconButton label="Next slide" disabled={active === total - 1} onClick={() => onStep(1)}><ArrowRight size={20} /></IconButton>
      </div>
    </DialogContent>
  </Dialog>;
}
