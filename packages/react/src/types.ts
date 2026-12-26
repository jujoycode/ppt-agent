import type { PropsWithChildren } from 'react';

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

export interface RuntimeOptions {
  /** Omit for local demo mode. The host may also pass an absolute API URL. */
  apiBase?: string;
  /** Cache namespace for the host's current user or tenant. */
  queryScope?: string;
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  /** No localStorage reads or writes by default. Restored data takes precedence over initialProject. */
  storageKey?: string;
  initialProject?: Omit<Project, 'messages'> & { messages?: Message[] };
  onProjectChange?: (project: Project) => void;
}

export type PptAgentProviderProps = PropsWithChildren<RuntimeOptions>;

export type AgentId = 'visual' | 'headline' | 'body' | 'labels';
export type ModelStatus = {
  mode: 'demo' | 'llm' | 'offline';
  model?: string;
  vision?: boolean;
};

export type LiveState =
  | { kind: 'replay'; label: string; korean?: boolean }
  | {
      kind: 'chat';
      stage: 'draft' | 'review' | 'revise';
      label: string;
      korean: boolean;
      message?: string;
      round?: number;
      review?: Message['review'];
      count?: number;
      counts?: Partial<Record<AgentId, number>>;
    };

export interface SlideLayer {
  id: string;
  type: 'image' | 'text' | 'line' | 'ellipse' | 'paper';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  text?: string;
  size?: number;
  weight?: number;
  align?: 'left' | 'center' | 'right';
  spacing?: number;
  tracking?: number;
}

export interface Drawing {
  id: string;
  duration: number;
  started: number;
  layers: SlideLayer[];
  animation: Map<string, {
    agent: AgentId;
    start: number;
    press: number;
    workStart: number;
    workEnd: number;
    end: number;
    before?: SlideLayer;
  }>;
}

export interface DrawingPreview {
  deck: Deck;
  index: number;
  total?: number;
  drawing?: Drawing | null;
}
