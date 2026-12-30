import { z } from 'zod';
import { MAX_SLIDES, theme } from './contracts';
import type { DesignRequest, Emit } from './contracts';
import type { ModelService } from './model.service';

export const placeVisual = z.object({ layout: z.enum(['statement', 'cards']), theme });

export async function emitPlaceDesign(request: DesignRequest, model: string, llm: ModelService,
  signal: AbortSignal, emit: Emit): Promise<boolean> {
  // Node16 CommonJS output loads the shared ESM catalogue through native import.
  const { resolvePlaceDeckRequest, placeExplanation } = await import('@ppt-agent/places');
  const result = resolvePlaceDeckRequest(request.prompt, request.deck.slides.length, MAX_SLIDES);
  if (result.kind === 'text') return false;
  if (result.kind === 'rejected') {
    emit({ type: 'error', error: result.message });
    return true;
  }

  const { place, count, operation, korean } = result;
  const title = operation === 'append' ? request.deck.title : korean ? place.name : place.englishName;
  emit({ type: 'plan', operation, count, title, message: korean
    ? '장소를 찾았습니다. 지도와 설명 슬라이드를 만들게요.' : 'I found the place and will create the map and explanation.' });
  emit({ type: 'map-place', offset: 0, placeId: place.id });

  const slides = placeExplanation(place, count - 1, korean);
  for (let start = 0; start < slides.length; start += 3) {
    const batch = slides.slice(start, start + 3);
    const { slides: visuals } = await llm.generate(model, 'visual',
      'Choose a readable layout and theme for each supplied place briefing, in order. Keep all supplied copy.',
      { slides: batch }, z.object({ slides: z.array(placeVisual).length(batch.length) }), signal);
    for (const [i, { title, subtitle, details, kicker, footer }] of batch.entries()) {
      const offset = start + i + 1;
      emit({ type: 'part', agent: 'visual', offset, fields: visuals[i] });
      emit({ type: 'part', agent: 'headline', offset, fields: { title, name: title.slice(0, 55) } });
      emit({ type: 'part', agent: 'body', offset, fields: { subtitle, details } });
      emit({ type: 'part', agent: 'labels', offset, fields: { kicker, footer } });
    }
  }
  return true;
}
