import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { initialMessages, normalizeSlide, sample } from './deck.js';

export const MAX_SLIDES = 12;

/** @param {import('./types').RuntimeOptions['initialProject'] | null} value
 * @returns {import('./types').Project | null}
 */
function readProject(value) {
  if (!Array.isArray(value?.deck?.slides)) return null;
  return {
    deck: {
      title: String(value.deck.title || 'Untitled deck'),
      slides: value.deck.slides.slice(0, MAX_SLIDES).map(normalizeSlide).filter(Boolean),
    },
    messages: Array.isArray(value.messages) ? value.messages : [],
    needsReview: value.needsReview === true,
  };
}

// The host owns persistence unless it explicitly provides a local storage key.
// Read storage after hydration and only publish edits, never the initial snapshot.
/** @param {import('./types').RuntimeOptions} options */
export function useProject({ initialProject, storageKey, onProjectChange }) {
  const [project, setProject] = useState(/** @type {() => import('./types').Project} */ (() =>
    readProject(initialProject) ?? { deck: sample, messages: initialMessages }));
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(!storageKey);
  const previous = useRef(project);
  const latest = useRef(project);
  const persisted = useRef(null);
  useLayoutEffect(() => { latest.current = project; }, [project]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const restored = readProject(JSON.parse(localStorage.getItem(storageKey)));
      if (restored) {
        previous.current = restored;
        setProject(restored);
        setSaved(true);
      }
    } catch {
      // A blocked storage API still allows session editing.
    }
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (!ready) return;
    if (storageKey && persisted.current !== project) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(project));
        setSaved(true);
      } catch {
        setSaved(false);
      }
    }
  }, [project, storageKey, ready]);

  useEffect(() => {
    if (!ready || project === previous.current) return;
    previous.current = project;
    onProjectChange?.(project);
  }, [project, ready, onProjectChange]);

  /** @param {import('./types').Deck} base @param {import('./types').Deck} deck @param {boolean} needsReview */
  function commitToolProject(base, deck, needsReview) {
    if (!ready || latest.current.deck !== base) return false;
    const next = { ...latest.current, deck, needsReview };
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        persisted.current = next;
        setSaved(true);
      } catch {
        return false;
      }
    }
    latest.current = next;
    setProject(next);
    return true;
  }

  return { project, setProject, saved, commitToolProject };
}
