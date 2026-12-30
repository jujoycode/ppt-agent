import { useEffect, useRef, useState } from 'react';
import { useDesignerApi } from './queries.js';
import { playSlide } from './workflow.js';
import { isMapSlide } from './map-input.js';

const request = (...args) => fetch(...args);

/**
 * @param {Pick<import('./types').RuntimeOptions, 'apiBase' | 'fetcher' | 'queryScope' | 'mapSources'> & {
 *   deck: import('./types').Deck,
 *   active: number,
 *   setProject: import('react').Dispatch<import('react').SetStateAction<import('./types').Project>>,
 *   onReady: (deck: import('./types').Deck, index: number, needsReview: boolean) => void,
 *   openCanvas: () => void
 * }} options
 */
export function useDesigner({ apiBase, fetcher, queryScope, mapSources, deck, active, setProject, onReady, openCanvas }) {
  const [input, setInput] = useState('');
  const { mode, status, generation } = useDesignerApi({ apiBase, fetcher, queryScope });
  const [live, setLive] = useState(/** @type {import('./types').LiveState | null} */ (null));
  const [preview, setPreview] = useState(/** @type {import('./types').DrawingPreview | null} */ (null));
  const stream = useRef(/** @type {AbortController | null} */ (null));
  useEffect(() => () => stream.current?.abort(), [apiBase, queryScope]);

  function appendMessage(message) {
    const entry = { ...message, id: crypto.randomUUID() };
    setProject(previous => ({ ...previous, messages: [...previous.messages, entry] }));
  }

  function finish() {
    setPreview(null);
    setLive(null);
    stream.current = null;
  }

  async function replay() {
    if (!deck.slides[active] || isMapSlide(deck.slides[active]) || stream.current) return;
    const controller = new AbortController();
    stream.current = controller;
    setLive({ kind: 'replay', label: 'Drawing slide ' + (active + 1) });
    try {
      await playSlide(deck, active, controller.signal, setPreview);
    } catch (error) {
      if (!controller.signal.aborted) appendMessage({ role: 'assistant', error: true, text: error.message });
    } finally {
      finish();
    }
  }

  /** @param {string} [draft] */
  async function submit(draft = input) {
    const prompt = draft.trim();
    if (!prompt || stream.current || !mode || mode === 'offline') return;
    const korean = /[가-힣]/.test(prompt);
    const controller = new AbortController();
    const { signal } = controller;
    stream.current = controller;
    setInput('');
    appendMessage({ role: 'user', text: prompt });
    setLive({ kind: 'chat', stage: 'draft', label: korean ? '발표 구성 기획 중' : 'Planning your deck', korean });
    try {
      const result = await generation.mutateAsync({
        input: {
          prompt, deck, active, korean, signal, apiBase, mapSources, fetcher: fetcher ?? request,
          remote: mode === 'llm',
          vision: mode === 'llm' && status.data?.vision === true,
        },
        controls: {
          update: changes => setLive(previous => ({ ...previous, ...changes })),
          preview: setPreview,
          openCanvas,
        },
      });
      signal.throwIfAborted();
      const { plan, review, revisions } = result;
      onReady(result.deck, result.first, !review.passed);
      appendMessage({
        role: 'assistant', text: plan.message, count: plan.count, updated: plan.operation === 'slide',
        korean, review, revisions,
      });
    } catch (error) {
      const text = signal.aborted
        ? (korean ? '작업을 중지했습니다. 기존 덱을 유지했습니다.' : 'Drawing stopped. Your previous deck is still here.')
        : error.message;
      appendMessage({ role: 'assistant', text, error: !signal.aborted });
      setInput(current => current || prompt);
    } finally {
      generation.reset();
      finish();
    }
  }

  return {
    input, setInput, mode, live, preview, replay, submit,
    stop: () => stream.current?.abort(),
    retry: async () => { await status.refetch(); },
    model: /** @type {string | undefined} */ (status.data?.model),
  };
}
