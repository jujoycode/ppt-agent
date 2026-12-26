import type { CSSProperties, ReactElement } from 'react';

export interface Slide {
  title: string;
  name?: string;
  layout?: 'cover' | 'statement' | 'cards' | 'closing';
  theme?: 'photo' | 'lavender' | 'peach' | 'midnight' | 'mint' | 'bold';
  kicker?: string;
  subtitle?: string;
  footer?: string;
  details?: string[];
  textScale?: Record<string, number>;
}

export interface Deck {
  title: string;
  slides: Slide[];
}

export interface ReviewRound {
  summary: string;
  score?: number;
  passed: boolean;
  findings: Array<{ index: number; feedback: string }>;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  count?: number;
  updated?: boolean;
  korean?: boolean;
  error?: boolean;
  revisions?: number;
  review?: ReviewRound & {
    history?: ReviewRound[];
    selectedRound?: number;
    stop?: 'passed' | 'stalled' | 'limit';
    vision?: boolean;
  };
}

export interface Project {
  deck: Deck;
  messages: Message[];
  needsReview?: boolean;
}

export interface SlidecraftProps {
  /** Omit for local demo mode. The host may also pass an absolute API URL. */
  apiBase?: string;
  /** Cache namespace for the host's current user or tenant. */
  queryScope?: string;
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  /** No localStorage reads or writes by default. Restored data takes precedence over initialProject. */
  storageKey?: string;
  initialProject?: Omit<Project, 'messages'> & { messages?: Message[] };
  onProjectChange?: (project: Project) => void;
  className?: string;
  style?: CSSProperties;
}

export function Slidecraft(props: SlidecraftProps): ReactElement;
