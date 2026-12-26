'use client';

import React, { useEffect, useRef } from 'react';
import { ArrowUp, Check, CircleAlert, Layers, MessageSquare, Plus, Sparkles, Square } from 'lucide-react';
import { Brand, IconButton } from './Controls';
import { CursorLegend, DesignProcess } from './DesignProcess';
import { usePptAgent, type Message } from '@ppt-agent/react';
import { Button, Textarea } from './ui';

function ResultCard({ message }: { message: Message }) {
  const label = message.korean ? '슬라이드 ' + message.count + '장 ' + (message.updated ? '수정됨' : '완성') :
    message.count + (message.count === 1 ? ' slide ' : ' slides ') + (message.updated ? 'updated' : 'created');
  const pending = message.review?.passed === false;
  const detail = pending ? (message.korean ? '확인이 필요한 초안' : 'Draft saved for review') :
    (message.korean ? '캔버스에 반영됨' : 'Ready on your canvas');
  return <div className="result-card">
    <span className={pending ? 'success-icon pending-review' : 'success-icon'}>
      {pending ? <CircleAlert size={14} /> : <Check size={14} strokeWidth={2.4} />}
    </span>
    <div><strong>{label}</strong><small>{detail}</small></div>
    <Layers size={15} className="result-layer" />
  </div>;
}

export function DeckChat() {
  const { project, designer, isWorking, startDeck } = usePptAgent();
  const { messages } = project;
  const hasSlides = project.deck.slides.length > 0;
  const { live, input, setInput, mode, model } = designer;
  const promptBox = useRef<HTMLTextAreaElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const preparePrompt = (phrase: string) => { setInput(phrase); promptBox.current?.focus(); };
  function submit(event?: React.FormEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    void designer.submit();
  }

  const progress = live?.kind === 'chat' ? live : null;
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [messages, progress?.message, live?.label, progress?.review, progress?.counts]);

  return <aside className="sidebar chat-panel" aria-label="Design chat">
    <div className="panel-heading">
      <div className="panel-title"><MessageSquare size={18} /><h2>Design chat</h2></div>
      <IconButton label="New deck" disabled={isWorking} onClick={() => startDeck()}><Plus size={19} /></IconButton>
    </div>
    <div className="chat-history" ref={chat} role="log" aria-label="Conversation">
      <div className="chat-date"><span /> Today <span /></div>
      {messages.map(message => message.role === 'user'
        ? <div className="user-group" key={message.id}><span className="user-label">You</span><div className="user-bubble">{message.text}</div></div>
        : <div className="assistant-group" key={message.id}>
          <div className="assistant-label"><Brand size={25} /> <strong>PPT Agent</strong></div>
          <div className={'assistant-body ' + (message.error ? 'chat-error' : '')}>
            <p>{message.text}</p>
            {message.review && <DesignProcess stage="done" review={message.review} revisions={message.revisions} korean={message.korean} />}
            {message.count && <ResultCard message={message} />}
          </div>
        </div>)}
      {live?.kind === 'chat' && <div className="assistant-group">
        <div className="assistant-label"><Brand size={25} /><strong>PPT Agent</strong></div>
        <div className="assistant-body">
          {live.message && <p>{live.message}</p>}
          <DesignProcess stage={live.stage} review={live.review} korean={live.korean} round={live.round} />
          {live.stage === 'draft' && live.counts && <CursorLegend drawing={live} korean={live.korean} />}
          <div className="drawing-status"><span /><span>{live.label}…</span></div>
        </div>
      </div>}
    </div>
    <div className="chat-bottom">
      <div className="suggestions">
        <Button type="button" variant="outline" disabled={isWorking} onClick={() => preparePrompt(hasSlides ? 'Make it bolder' : 'Create a 4-slide pitch deck about slow travel')}><Sparkles size={13} />{hasSlides ? 'Make it bolder' : 'Try a sample prompt'}</Button>
        <Button type="button" variant="outline" disabled={isWorking || !hasSlides} onClick={() => preparePrompt('Add a slide about next steps')}><Plus size={14} /> Add a slide</Button>
      </div>
      <form className="composer" onSubmit={submit}>
        <Textarea ref={promptBox} value={input} maxLength={4000} onChange={event => setInput(event.target.value)}
          placeholder="Ask PPT Agent to create or edit…" aria-label="Design prompt" rows={2}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
        <div className="composer-actions">
          <span className="composer-mode" title={model}><Sparkles size={14} /> {mode === 'llm' ? (model || 'AI Designer') : mode === 'demo' ? 'Demo mode' :
                  mode === 'offline' ? <Button variant="ghost" type="button" onClick={designer.retry}>Model offline · Retry</Button> : 'Connecting…'}</span>
          {isWorking ? <IconButton label="Stop drawing" className="send" onClick={designer.stop}><Square size={13} fill="currentColor" /></IconButton>
            : <Button size="icon" type="submit" title="Send prompt" aria-label="Send prompt" className="icon-button send" disabled={!input.trim() || !mode || mode === 'offline'}><ArrowUp size={18} strokeWidth={2.4} /></Button>}
        </div>
      </form>
      <div className="composer-hint"><span><kbd>Enter</kbd> to send</span><span><kbd>Shift + Enter</kbd> for a new line</span></div>
    </div>
  </aside>;
}
