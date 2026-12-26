import React, { useEffect, useRef } from 'react';
import { ArrowUp, Check, CircleAlert, Layers, MessageSquare, Plus, Sparkles, Square } from 'lucide-react';
import { Brand, IconButton } from './Controls.jsx';
import { CursorLegend, DesignProcess } from './DesignProcess.jsx';
import { Button, Textarea } from './ui.js';

function ResultCard({ message }) {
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

export function ChatPanel({ messages, hasSlides, live, input, setInput, mode, model, onRetry, onNew, onStop, onSubmit }) {
  const promptBox = useRef(null);
  const chat = useRef(null);
  const isWorking = Boolean(live);
  const preparePrompt = phrase => { setInput(phrase); promptBox.current?.focus(); };
  function submit(event) {
    event?.preventDefault();
    event?.stopPropagation();
    onSubmit();
  }

  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [messages, live?.message, live?.label, live?.review, live?.counts]);

  return <aside className="sidebar chat-panel" aria-label="Design chat">
    <div className="panel-heading">
      <div className="panel-title"><MessageSquare size={18} /><h2>Design chat</h2></div>
      <IconButton label="New deck" disabled={isWorking} onClick={onNew}><Plus size={19} /></IconButton>
    </div>
    <div className="chat-history" ref={chat} role="log" aria-label="Conversation">
      <div className="chat-date"><span /> Today <span /></div>
      {messages.map(message => message.role === 'user'
        ? <div className="user-group" key={message.id}><span className="user-label">You</span><div className="user-bubble">{message.text}</div></div>
        : <div className="assistant-group" key={message.id}>
          <div className="assistant-label"><Brand size={25} /> <strong>Slidecraft</strong></div>
          <div className={'assistant-body ' + (message.error ? 'chat-error' : '')}>
            <p>{message.text}</p>
            {message.review && <DesignProcess stage="done" review={message.review} revisions={message.revisions} korean={message.korean} />}
            {message.count && <ResultCard message={message} />}
          </div>
        </div>)}
      {live?.kind === 'chat' && <div className="assistant-group">
        <div className="assistant-label"><Brand size={25} /><strong>Slidecraft</strong></div>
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
          placeholder="Ask Slidecraft to create or edit…" aria-label="Design prompt" rows={2}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
        <div className="composer-actions">
          <span className="composer-mode" title={model}><Sparkles size={14} /> {mode === 'llm' ? (model || 'AI Designer') : mode === 'demo' ? 'Demo mode' :
                  mode === 'offline' ? <Button variant="ghost" type="button" onClick={onRetry}>Model offline · Retry</Button> : 'Connecting…'}</span>
          {isWorking ? <IconButton label="Stop drawing" className="send" onClick={onStop}><Square size={13} fill="currentColor" /></IconButton>
            : <Button size="icon" type="submit" title="Send prompt" aria-label="Send prompt" className="icon-button send" disabled={!input.trim() || !mode || mode === 'offline'}><ArrowUp size={18} strokeWidth={2.4} /></Button>}
        </div>
      </form>
      <div className="composer-hint"><span><kbd>Enter</kbd> to send</span><span><kbd>Shift + Enter</kbd> for a new line</span></div>
    </div>
  </aside>;
}
