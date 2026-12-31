import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { DesignRequest, Emit, layout, MAX_SLIDES, operation, theme } from './contracts';
import { ModelService } from './model.service';
import { emitPlaceDesign } from './place-design';

const roles = {
  visual: {
    task: 'Design the layout and palette. Start a new deck with cover, use statement and cards for the middle, end with closing. Use photo only for a mountain or travel cover. Keep existing styling on edits unless asked.',
    schema: z.object({ layout, theme }),
  },
  headline: {
    task: 'Write a distinct, punchy headline for each slide, under 10 words. Preserve supplied titles on style-only edits.',
    schema: z.object({ title: z.string().min(1).max(120) }),
  },
  body: {
    task: 'Develop each outline topic into a distinct, useful sentence. Never repeat the title, outline text or instructions. Provide two concrete examples per topic. Each detail is "Heading|Explanation". Use local place names when writing about travel.',
    schema: z.object({ subtitle: z.string().max(85), details: z.array(z.string().min(1).max(60)).length(2) }),
  },
  labels: {
    task: 'Write short section labels (kicker, two to four words) and short footers. Do not add page numbers.',
    schema: z.object({ kicker: z.string().max(24), footer: z.string().max(24) }),
  },
};
type Role = keyof typeof roles;

function requestedPlan({ prompt, deck }: DesignRequest) {
  const count = prompt.match(/(\d+)\s*(?:[- ]?slides?\b|장|페이지)/i)?.[1];
  const append = /^(?:add|insert|append)\b|추가/i.test(prompt);
  const edit = /this slide|current slide|이 슬라이드|현재 (?:장|슬라이드)/i.test(prompt);
  const fixed = !deck.slides.length ? 'deck' : append ? 'append' : edit ? 'slide' : count ? 'deck' : undefined;
  const length = fixed === 'slide' ? 1 : count ? Number(count) : append ? 1 : undefined;
  const available = MAX_SLIDES - (fixed === 'append' ? deck.slides.length : 0);
  if (available <= 0 || (length !== undefined && (length < 1 || length > available))) {
    throw new Error('Unsupported deck size');
  }
  return { fixed, length, available };
}

@Injectable()
export class DesignService {
  constructor(private readonly llm: ModelService) {}

  async draw(input: DesignRequest, model: string, signal: AbortSignal, emit: Emit) {
    if (await emitPlaceDesign(input, model, this.llm, signal, emit)) return;
    const { deck, active, prompt } = input;
    const korean = /[가-힣]/.test(prompt);
    const language = korean ? '모든 제목, 본문, 라벨은 자연스러운 한국어로 작성하세요.' : 'Use the language of the request.';
    const { fixed, length, available } = requestedPlan(input);
    const requireNewDeck = () => emit({ type: 'error', error: korean
      ? '기존 슬라이드가 있습니다. 새 덱을 시작하거나 추가·수정을 요청하세요.'
      : 'Start a new deck, or ask to add or edit a slide.' });
    if (fixed === 'deck' && deck.slides.length) return requireNewDeck();
    // Strip the request for a file/count before it can leak into slide copy.
    const topic = prompt
      .replace(/\d+\s*(?:[- ]?slides?\b|장|페이지)/gi, '')
      .replace(/(?:에\s*대한|에\s*관한|[을를] 주제로)?\s*(?:PPT|슬라이드|발표 자료|프레젠테이션)\s*(?:만들어\s*줘|작성해\s*줘|제작해\s*줘)?[.!]?$/i, '')
      .trim() || prompt;
    const planSchema = z.object({
      operation: fixed ? z.literal(fixed) : operation,
      title: z.string().min(1).max(100),
      outline: z.array(z.string().min(1).max(160)).min(length ?? 1).max(length ?? available),
    });
    const plan = await this.llm.generate(model, 'planner',
      'Plan a presentation. Use deck for a new presentation or a deck-wide rewrite, slide for editing the selected slide, append for adding slides. ' +
      'Write one short topic per requested slide. Use exactly one topic for slide, default four topics for a new deck. ' + language,
      { request: topic, count: length, existing: fixed === 'deck' ? undefined : deck.slides.map(s => s.title), active },
      planSchema, signal);
    if (plan.operation === 'deck' && deck.slides.length) return requireNewDeck();
    const count = plan.outline.length;
    const first = plan.operation === 'append' ? deck.slides.length : plan.operation === 'slide' ? active : 0;
    if (first + count > MAX_SLIDES || (plan.operation === 'slide' && count !== 1)) throw new Error('Invalid plan');
    const title = plan.operation === 'deck' ? plan.title : deck.title;
    emit({ type: 'plan', operation: plan.operation, title, count,
      message: korean ? '구성을 정했습니다. 디자인과 문구를 작성하고 검토할게요.' :
        'I’ll draw the slides and check the content and layout.' });

    // Limit each batch to keep CPU model contexts short. Publish each role as
    // soon as it finishes, without waiting for the other three roles.
    for (let start = 0; start < count; start += 3) {
      const outline = plan.outline.slice(start, start + 3);
      const brief = {
        request: topic, title, operation: plan.operation, outline, firstSlideNumber: first + start + 1,
        total: Math.max(plan.operation === 'deck' ? 0 : deck.slides.length, first + count),
        selected: plan.operation === 'slide' ? deck.slides[active] : undefined,
        reference: plan.operation === 'append' ? deck.slides.at(-1) : undefined,
      };
      await Promise.all((Object.keys(roles) as Role[]).map(async agent => {
        const role = roles[agent];
        const schema = z.object({ slides: z.array(role.schema).length(outline.length) });
        const answer = await this.llm.generate(model, agent,
          role.task + ' Return one entry per outline item, in order. Never invent facts or statistics. ' + language +
          (korean && agent === 'body' ? ' 부제목은 제목과 다른 한 문장, 세부 항목은 각각 20자 내외의 짧은 구로 작성하세요. 확인되지 않은 수치는 쓰지 마세요.' : ''),
          brief, schema, signal);
        for (const [i, item] of answer.slides.entries()) {
          const offset = start + i;
          const fields = 'title' in item ? { ...item, name: item.title.slice(0, 55) } : item;
          emit({ type: 'part', agent, offset, fields });
        }
      }));
    }
  }
}
