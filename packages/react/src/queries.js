import { useId } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createDeck } from './workflow.js';

export function useDesignerApi({ apiBase, fetcher, queryScope }) {
  // A custom transport may use a different tenant or identity at the same URL.
  const instance = useId();
  const key = ['ppt-agent', apiBase || null, queryScope ?? (fetcher ? instance : 'default')];
  const status = useQuery({
    queryKey: [...key, 'status'],
    enabled: Boolean(apiBase),
    staleTime: 30_000,
    networkMode: 'always',
    retry: 1,
    retryDelay: 400,
    refetchInterval: query => query.state.status === 'error' || query.state.data?.mode === 'offline' ? 15_000 : false,
    queryFn: async ({ signal }) => {
      const response = await (fetcher ?? fetch)(apiBase + '/status', { signal });
      if (!response.ok) throw new Error('PPT Agent API is unavailable.');
      const data = await response.json();
      if (!['llm', 'demo', 'offline'].includes(data.mode)) throw new Error('Invalid model status.');
      return /** @type {import('./types').ModelStatus} */ (data);
    },
  });

  // One mutation spans drafting and all review passes. Never repeat a POST on
  // reconnect or keep completed decks, callbacks and images in a shared cache.
  const generation = useMutation({
    mutationKey: [...key, 'generate'],
    mutationFn: ({ input, controls }) => createDeck(input, controls),
    retry: false,
    gcTime: 0,
    networkMode: 'always',
  });
  /** @type {import('./types').ModelStatus['mode'] | undefined} */
  const mode = !apiBase ? 'demo' : status.isError ? 'offline' : status.data?.mode;
  return { mode, status, generation };
}
