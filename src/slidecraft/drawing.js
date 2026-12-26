import { layerAgent } from './agents.js';
import { getDesign } from './deck.js';

export function canvasLayers(slide, index, total) {
  const { background, layers } = getDesign(slide, index, total);
  if (slide.theme === 'photo') return layers;
  return [{ id: 'paper', type: 'paper', x: 0, y: 0, w: 100, h: 100, color: background }, ...layers];
}

const finish = new Set(['rule', 'footer', 'number']);
function cue(layer) {
  switch (layer.id) {
    case 'paper': return [0, 190];
    case 'image': return [0, 480];
    case 'kicker': return [170, 245];
    case 'title': return [355, 505];
    case 'subtitle': return [740, 360];
    case 'rule': return [1050, 245];
    case 'footer': return [1150, 215];
    case 'number': return [1375, 145];
  }
  if (layer.type === 'ellipse') return [170, 180];
  if (layer.type === 'line') return [890, 145];
  if (layer.id.includes('-num-')) return [1060, 110];
  return [1040, layer.id.startsWith('card-') ? 170 : 230];
}

// Keep existing timings when another agent streams in so cursors never restart.
export function planDrawing(layers, previousLayers = [], running, elapsed = 0) {
  const previous = new Map(previousLayers.map(layer => [layer.id, layer]));
  const changed = layers.filter(layer => JSON.stringify(previous.get(layer.id)) !== JSON.stringify(layer));
  const animation = new Map(running?.animation);
  const available = new Map();
  let lastBody = 0;
  let end = 0;
  const shift = previousLayers.length && changed.length ? Math.min(...changed.map(layer => cue(layer)[0])) : 0;
  for (const layer of changed) {
    const agent = layerAgent(layer);
    const [at, work] = cue(layer);
    const travel = available.has(agent) ? 135 : 215;
    const afterBody = finish.has(layer.id) ? lastBody - 80 : 0;
    const start = Math.max(at - shift, available.get(agent) || 0, elapsed, afterBody);
    const press = start + travel;
    const workStart = press + 85;
    const workEnd = workStart + work;
    const timing = animation.get(layer.id) || {
      agent, start, press, workStart, workEnd, end: workEnd + 75, before: previous.get(layer.id),
    };
    animation.set(layer.id, timing);
    available.set(agent, timing.end);
    if (agent === 'body') lastBody = timing.workEnd;
    end = Math.max(end, timing.end);
  }
  return { animation, duration: end + 150 };
}

export function partialLayers(layers, parts) {
  return layers.filter(layer => {
    if (finish.has(layer.id)) return false;
    if (layer.id.includes('-num-') && !parts.body) return false;
    return Boolean(parts[layerAgent(layer)]);
  });
}
