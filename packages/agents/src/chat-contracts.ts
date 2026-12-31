import { z } from 'zod';
import { layout, MAX_SLIDES, theme } from './contracts';

const id = z.string().min(1).max(80).regex(/^[a-zA-Z0-9:_-]+$/);
const label = z.string().trim().min(1).max(120);
const evidence = z.string().trim().min(1).max(4000);
const details = z.array(z.string().max(170)).max(3);
const after = id.nullable().optional();
const slot = { draftId: id.optional(), afterId: after, targetId: id.optional(), replaceContent: z.literal(true).optional() };
const flag = z.strictObject({});

export const chatRequest = z.strictObject({
  prompt: evidence,
  clarification: z.strictObject({ previousPrompt: evidence, question: label }).optional(),
  revision: id,
  slides: z.array(z.strictObject({ id, title: label, kind: z.enum(['text', 'map', 'table', 'chart']) })).max(MAX_SLIDES),
  activeId: id.optional(),
  photos: z.array(z.strictObject({ id, name: z.string().trim().min(1).max(240) })).max(28),
  mapAvailable: z.boolean(),
}).refine(body => new Set(body.slides.map(slide => slide.id)).size === body.slides.length &&
  new Set(body.photos.map(photo => photo.id)).size === body.photos.length &&
  (!body.activeId || body.slides.some(slide => slide.id === body.activeId)));

const edit = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('add'), draftId: id, afterId: after, title: label, details: details.optional() }),
  z.strictObject({ op: z.literal('move'), slideId: id, afterId: id.nullable() }),
  z.strictObject({ op: z.literal('set_text'), slideId: id, title: label.optional(), subtitle: z.string().max(190).optional(), details: details.optional() }),
  z.strictObject({ op: z.literal('theme'), slideId: id, theme, layout: layout.optional() }),
]);

export const toolSchemas = {
  lookup_place: z.strictObject({ query: label }),
  add_map: z.strictObject({ draftId: id, afterId: after, title: label, points: z.array(z.union([
    z.strictObject({ placeId: id }),
    z.strictObject({ label: z.string().max(80), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), evidence }),
  ])).min(1).max(8) }),
  add_table: z.strictObject({ ...slot, title: label, headers: z.array(label).min(1).max(6),
    rows: z.array(z.array(z.string().max(120)).min(1).max(6)).min(1).max(12),
    headerEvidence: evidence, rowEvidence: z.array(evidence).min(1).max(12) }),
  add_chart: z.strictObject({ ...slot, title: label, chartType: z.enum(['bar', 'line']), unit: z.string().trim().min(1).max(24).optional(),
    categories: z.array(label).min(1).max(12), series: z.array(z.strictObject({ name: label,
      values: z.array(z.number()).min(1).max(12), evidence: z.array(evidence).min(1).max(12),
    })).min(1).max(3) }),
  place_photo: z.strictObject({ slideId: id, photoId: id, replacePhoto: z.literal(true).optional() }),
  edit_slides: edit,
  check_deck: flag,
  prepare_pptx: flag,
  ask_user: z.strictObject({ question: label }),
  write_text_deck: flag,
};

const descriptions: Record<keyof typeof toolSchemas, string> = {
  lookup_place: 'Resolve an exact city or civil passenger airport name or code literally supplied by the user. Use the returned ID in add_map.',
  add_map: 'Add a map slide. Use a placeId returned by lookup_place or a latitude,longitude pair explicitly quoted verbatim with evidence.',
  add_table: 'Create a native table from user data. Quote the exact source for the header and separately for each complete row, in cell order.',
  add_chart: 'Add a bar or line chart. For every value provide an exact user quote containing its category, value, unit if any, and series name for multi-series.',
  place_photo: 'Place an attachment by ID. Only replace a previous photo if explicitly requested. Ask which photo when there are multiple candidates.',
  edit_slides: 'Add, move, edit text or theme. Use original snapshot IDs (or already-created draft IDs). null afterId means first. Never remove slides.',
  check_deck: 'Check the current or proposed presentation for invalid data, missing assets and clipping.',
  prepare_pptx: 'Offer the user a download of the approved deck.',
  ask_user: 'Ask one specific clarification when anything needed is missing, ambiguous, unsupported or inconsistent. Do not combine with edits.',
  write_text_deck: 'Use only for ordinary presentation writing without any rich tools. Never when a requested tool or input is unsupported.',
};

export const chatModelTools = Object.entries(toolSchemas).map(([name, schema]) => {
  // A root object works with providers that reject root oneOf discriminated unions.
  const input = name === 'edit_slides' ? z.strictObject({ op: z.enum(['add', 'move', 'set_text', 'theme']),
    draftId: id.optional(), slideId: id.optional(), afterId: after, title: label.optional(), subtitle: z.string().max(190).optional(),
    details: details.optional(), theme: theme.optional(), layout: layout.optional() }) : schema;
  const { $schema, ...parameters } = z.toJSONSchema(input, { target: 'draft-7' });
  return { type: 'function', function: { name, description: descriptions[name as keyof typeof toolSchemas], parameters } };
});

export type ChatRequest = z.infer<typeof chatRequest>;
