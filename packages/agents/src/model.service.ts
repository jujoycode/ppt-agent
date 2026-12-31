import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { PPT_AGENT_OPTIONS, type PptAgentOptions } from './options';

export type ModelSelection = { model: string; visionModel?: string };
const getList = z.object({ data: z.array(z.object({ id: z.string().min(1) })) });
const completion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

const toolCall = z.object({
  id: z.string().min(1).max(200), type: z.literal('function'),
  function: z.object({ name: z.string().min(1), arguments: z.string().max(24000) }),
});
const toolCompletion = z.object({
  choices: z.array(z.object({
    finish_reason: z.enum(['tool_calls', 'stop']), message: z.object({
      content: z.string().nullish(), tool_calls: z.array(toolCall).min(1).max(12),
    })
  })).min(1),
});
export type ChatModelMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: z.infer<typeof toolCall>[];
  tool_call_id?: string;
};
export class UnsupportedToolsError extends Error { }

const isOss120 = (name: string) => /(?:^|\/)gpt-oss[:-]120b(?:$|[:._-])/i.test(name);
export function selectModel(names: string[], preferred?: string) {
  if (preferred && preferred !== 'auto') return names.find(id => id === preferred);
  return names.find(isOss120) ?? names.find(id => !/embed|rerank|whisper|tts/i.test(id));
}

@Injectable()
export class ModelService {
  private readonly base: string;
  private readonly headers: Record<string, string>;

  constructor(@Inject(PPT_AGENT_OPTIONS) private readonly options: PptAgentOptions) {
    this.base = (options.baseUrl || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
    this.headers = options.apiKey ? { Authorization: 'Bearer ' + options.apiKey } : {};
  }

  async resolve(signal: AbortSignal): Promise<ModelSelection> {
    try {
      const response = await fetch(this.base + '/models', {
        headers: this.headers, signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      });
      if (!response.ok) throw new Error('Model listing failed');
      const names = getList.parse(await response.json()).data.map(entry => entry.id);
      const model = selectModel(names, this.options.model);
      const visionModel = this.options.visionModel || undefined;
      if (!model || (visionModel && (!names.includes(visionModel) || /gpt-oss/i.test(visionModel)))) {
        throw new Error('Missing or incompatible model');
      }
      return { model, visionModel };
    } catch {
      throw new ServiceUnavailableException('Check the local model server and LLM_MODEL configuration.');
    }
  }

  async callTools(model: string, messages: ChatModelMessage[], tools: readonly object[], signal: AbortSignal) {
    const response = await fetch(this.base + '/chat/completions', {
      method: 'POST', signal, headers: { ...this.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, stream: false, messages, tools, tool_choice: 'required', temperature: 0, max_tokens: 3200 }),
    });
    if (!response.ok) {
      if ([400, 404, 422, 501].includes(response.status) &&
        /(?:not support|not implemented|unsupported|not available).{0,35}(?:tools?|function.call)|(?:tools?|tool_choice|function.call).{0,35}(?:not support|unsupported|not implemented)/i.test(await response.text())) {
        throw new UnsupportedToolsError();
      }
      throw new Error('Local model tool request failed (' + response.status + ')');
    }
    return toolCompletion.parse(await response.json()).choices[0].message;
  }

  // Both llama.cpp and Ollama expose OpenAI-compatible structured chat.
  // Model selection and credentials are never taken from browser input.
  async generate<T>(model: string, name: string, system: string, context: unknown,
    schema: z.ZodType<T>, signal: AbortSignal, images?: string[]): Promise<T> {
    const text = JSON.stringify(context);
    const content = images?.length ? [
      { type: 'text', text },
      ...images.flatMap((url, index) => [
        { type: 'text', text: 'Slide index ' + index },
        { type: 'image_url', image_url: { url } },
      ]),
    ] : text;
    const { $schema, ...format } = z.toJSONSchema(schema, { target: 'draft-7' });
    const response = await fetch(this.base + '/chat/completions', {
      method: 'POST', signal,
      headers: { ...this.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, stream: false, temperature: 0.25, max_tokens: 2400,
        messages: [{ role: 'system', content: system }, { role: 'user', content }],
        response_format: { type: 'json_schema', json_schema: { name, strict: true, schema: format } },
      }),
    });
    if (!response.ok) throw new Error('Local model request failed (' + response.status + ')');
    const result = completion.parse(await response.json());
    const answer = result.choices[0].message.content.replace(/^\s*<think>[\s\S]*?<\/think>/, '');
    return schema.parse(JSON.parse(answer));
  }
}
