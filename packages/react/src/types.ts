import type { PropsWithChildren } from 'react';

export interface TextSlide {
  kind?: 'text';
  title: string;
  name?: string;
  layout?: 'cover' | 'statement' | 'cards' | 'closing';
  theme?: 'photo' | 'lavender' | 'peach' | 'midnight' | 'mint' | 'bold';
  kicker?: string;
  subtitle?: string;
  footer?: string;
  details?: string[];
  textScale?: Record<string, number>;
  photo?: { assetId: string; fit: 'contain' };
}

export type LatLon = { lat: number; lon: number };
export type MapExtent = [minX: number, minY: number, maxX: number, maxY: number];

type MapAppearance = { id: string; label: string; color: string };

export type MapFeature = MapAppearance & (
  | { kind: 'point'; position: LatLon }
  | { kind: 'route'; points: LatLon[]; showAircraft: boolean }
  | { kind: 'polygon'; points: LatLon[]; altitude?: string }
  | { kind: 'circle'; center: LatLon; radiusNm: number; altitude?: string }
  | { kind: 'aircraft'; position: LatLon; headingDeg?: number }
);

export interface MapData {
  sourceId: string;
  extent: MapExtent;
  features: MapFeature[];
  showReferenceLabels: boolean;
}

export interface MapSlide extends Omit<TextSlide, 'kind' | 'photo'> {
  kind: 'map';
  map: MapData;
}

export interface TableSlide extends Omit<TextSlide, 'kind' | 'photo'> {
  kind: 'table';
  table: { headers: string[]; rows: string[][] };
}

export interface ChartSlide extends Omit<TextSlide, 'kind' | 'photo'> {
  kind: 'chart';
  chart: {
    type: 'bar' | 'line';
    unit?: string;
    categories: string[];
    series: Array<{ name: string; values: number[] }>;
  };
}

export type Slide = TextSlide | MapSlide | TableSlide | ChartSlide;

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

export interface MapSource {
  id: string;
  name: string;
  url: string;
  layers: string;
  styles?: string;
  attribution?: string;
}

export interface PhotoStore {
  get(id: string): Promise<Blob | undefined>;
  putMany(items: readonly { id: string; blob: Blob }[]): Promise<void>;
  removeMany(ids: readonly string[]): Promise<void>;
}

export interface RuntimeOptions {
  mapSources?: readonly MapSource[];
  /** Optional host persistence for photo bytes, scoped to this project. */
  photoStore?: PhotoStore;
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
  toolCalls?: boolean;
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
  type: 'image' | 'text' | 'line' | 'ellipse' | 'paper' | 'photo';
  assetId?: string;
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
