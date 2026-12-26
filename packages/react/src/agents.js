import { styles } from './deck.js';

// A cursor owns the same fields and layers throughout drafting, replay and revision.
export const agents = {
  visual:   { color: '#9765ff', en: 'Design', ko: '디자인', fields: ['layout', 'theme'] },
  headline: { color: '#ff62a7', en: 'Title', ko: '제목', fields: ['name', 'title'] },
  body:     { color: '#18cde3', en: 'Body', ko: '본문', fields: ['subtitle', 'details'] },
  labels:   { color: '#89cd43', en: 'Labels', ko: '라벨', fields: ['kicker', 'footer'] },
};

export const agentIds = Object.keys(agents);
export const maxReviews = 3;
export const passScore = 90;

export function layerAgent(layer) {
  if (layer.type !== 'text') return 'visual';
  if (layer.id === 'title') return 'headline';
  if (['kicker', 'footer', 'number'].includes(layer.id) || layer.id.includes('-num-')) return 'labels';
  return 'body';
}

export function agentFields(agent, data) {
  if (!data || !agents[agent].fields.some(key => Object.hasOwn(data, key))) throw new Error('Missing agent fields');
  const fields = {};
  for (const key of agents[agent].fields) {
    const value = data[key];
    if (key === 'details') {
      if (value != null && (!Array.isArray(value) || value.some(item => typeof item !== 'string'))) {
        throw new Error('Invalid slide details');
      }
      fields.details = value || [];
    } else {
      if (value != null && typeof value !== 'string') throw new Error('Invalid slide text');
      fields[key] = value?.trim() || '';
    }
  }
  if (agent === 'headline' && !fields.title) throw new Error('Missing headline');
  if (agent === 'visual' && (!Object.hasOwn(styles, fields.theme) ||
      !['cover', 'statement', 'cards', 'closing'].includes(fields.layout))) {
    throw new Error('Unknown visual design');
  }
  return fields;
}
