export interface PptAgentOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  visionModel?: string;
  mode?: 'llm' | 'demo';
  timeoutMs?: number;
  toolCalling?: boolean;
}

export const PPT_AGENT_OPTIONS = Symbol('PPT_AGENT_OPTIONS');
