import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const MAX_SLIDES = 12;
export const MAX_REVIEWS = 3;
export const PASS_SCORE = 90;
export const layout = z.enum(['cover', 'statement', 'cards', 'closing']);
export const theme = z.enum(['photo', 'lavender', 'peach', 'midnight', 'mint', 'bold']);
export const operation = z.enum(['deck', 'slide', 'append']);

const index = z.number().int().min(0).max(MAX_SLIDES - 1);
const layer = z.string().regex(/^[a-z][a-z0-9-]{0,29}$/);
export const slide = z.object({
  name: z.string().max(55).default(''),
  title: z.string().trim().min(1).max(120),
  layout, theme,
  subtitle: z.string().max(190).default(''),
  kicker: z.string().max(55).default(''),
  footer: z.string().max(55).default(''),
  details: z.array(z.string().max(170)).max(3).default([]),
  textScale: z.record(layer, z.number().min(0.65).max(1)).optional(),
});
const deck = z.object({ title: z.string().max(100), slides: z.array(slide).max(MAX_SLIDES) });
const prompt = z.string().trim().min(1).max(4000);
export const designRequest = z.object({ prompt, deck, active: index.default(0) })
  .refine(input => input.active < Math.max(input.deck.slides.length, 1));

const finding = z.object({ index, feedback: z.string().trim().min(1).max(1000) });
const measurement = finding.extend({ clipped: z.array(layer).max(50).optional() });
const previous = z.object({
  score: z.number().min(0).max(100), summary: z.string().max(500),
  findings: z.array(finding).max(50),
});
export const reviewRequest = z.object({
  prompt, deck, operation: operation.default('deck'),
  preservePlaceCopy: z.boolean().optional(),
  round: z.number().int().min(1).max(MAX_REVIEWS),
  editableSlides: z.array(index).min(1).max(MAX_SLIDES),
  measurements: z.array(measurement).max(36),
  previous: previous.optional(),
  images: z.array(z.string().max(900000).regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/)).max(MAX_SLIDES).default([]),
}).refine(input => {
  const scope = new Set(input.editableSlides);
  return scope.size === input.editableSlides.length &&
    input.editableSlides.every(i => i < input.deck.slides.length) &&
    input.measurements.every(m => scope.has(m.index));
});

export type Slide = z.infer<typeof slide>;
export type DesignRequest = z.infer<typeof designRequest>;
export type ReviewRequest = z.infer<typeof reviewRequest>;
export type Emit = (event: { type: string; [key: string]: unknown }) => void;

export function parse<T>(schema: z.ZodType<T>, body: unknown) {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException('Invalid slide data or request scope.');
  return result.data;
}
