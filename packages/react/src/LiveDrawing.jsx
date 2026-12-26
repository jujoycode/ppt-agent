import React, { useLayoutEffect, useRef } from 'react';
import { MousePointer2 } from 'lucide-react';
import { agents, agentIds } from './agents.js';

const entryPoints = {
  visual: [4, 11],
  headline: [19, 14],
  body: [58, 26],
  labels: [88, 11],
};
const segmenter = new Intl.Segmenter();
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function operation(layer, before) {
  if (layer.type === 'text') return before?.text === layer.text ? 'format' : 'type';
  if (layer.type === 'paper') return 'fill';
  return 'drag';
}

function destination({ layer, action }) {
  if (action === 'fill') return [78, 14];
  if (action === 'drag') {
    return layer.type === 'image' ? [layer.x + layer.w * .16, layer.y + layer.h * .16] : [layer.x, layer.y];
  }
  return [
    layer.align === 'right' ? layer.x + layer.w - 2 : layer.x,
    layer.y + Math.min(layer.h / 2, layer.size * .7),
  ];
}

function dragBounds({ layer }, progress) {
  const initial = layer.type === 'image' ? .16 : 0;
  const size = initial + (1 - initial) * progress;
  const w = layer.w * size;
  const h = layer.type === 'line' ? layer.h : layer.h * size;
  return { x: layer.x, y: layer.y, w, h };
}

function positionBox(node, { x, y, w, h }) {
  node.style.left = x + '%';
  node.style.top = y + '%';
  node.style.width = w + '%';
  node.style.height = h + '%';
}

function paintTask(task, now) {
  const { node, copy, layer, timing, action, characters } = task;
  const { before, workStart, workEnd } = timing;
  const progress = clamp((now - workStart) / (workEnd - workStart));
  task.progress = progress;
  if (task.painted === progress) return;
  task.painted = progress;
  node.style.visibility = progress > 0 || before?.type === layer.type ? 'visible' : 'hidden';

  if (action === 'type') {
    const length = characters[Math.ceil(progress * characters.length) - 1] || 0;
    const text = progress === 0 ? before?.text || '' : layer.text.slice(0, length);
    if (copy.textContent !== text) copy.textContent = text;
  } else if (action === 'format') {
    if (copy.textContent !== layer.text) copy.textContent = layer.text;
    const style = progress > 0 ? layer : before;
    node.style.color = style.color;
    node.style.fontSize = style.size + 'cqw';
    node.style.fontWeight = style.weight ?? '';
  } else if (action === 'drag') {
    positionBox(node, dragBounds(task, progress));
  } else {
    node.style.opacity = progress;
  }
}

function caret(task, frame) {
  if (!frame.width || !frame.height) return destination(task);
  const box = task.anchor.getBoundingClientRect();
  if (!box.height) return destination(task);
  return [
    (box.left - frame.left) / frame.width * 100,
    (box.top + box.height / 2 - frame.top) / frame.height * 100,
  ];
}

function endPoint(task, frame) {
  if (task.action === 'type') return caret(task, frame);
  if (task.action !== 'drag') return destination(task);
  const box = dragBounds(task, task.progress);
  return [box.x + box.w, task.layer.type === 'line' ? box.y : box.y + box.h];
}

function glide(from, to, progress) {
  const t = progress * progress * (3 - 2 * progress);
  const arc = Math.min(3.5, Math.hypot(to[0] - from[0], to[1] - from[1]) / 12);
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t - Math.sin(Math.PI * t) * arc,
  ];
}

function paintCursor(track, now, frame) {
  const { cursor, selection, tasks, origin } = track;
  const current = tasks.findIndex(task => now < task.timing.end);
  const task = current < 0 ? tasks.at(-1) : tasks[current];
  const previous = current > 0 ? tasks[current - 1] : null;
  let opacity = 1;
  let mode = 'move';
  let point = origin;
  selection.hidden = true;

  if (!task || now < tasks[0].timing.start) {
    opacity = 0;
  } else if (current < 0) {
    point = endPoint(task, frame);
    opacity = 1 - clamp((now - task.timing.end) / 130);
  } else {
    const { start, press, workStart } = task.timing;
    const from = previous ? endPoint(previous, frame) : origin;
    const target = destination(task);
    if (now < press) {
      point = glide(from, target, clamp((now - start) / (press - start)));
      if (!previous) opacity = clamp((now - start) / 65);
    } else {
      mode = now < workStart ? 'press' : task.action;
      point = now < workStart ? target : endPoint(task, frame);
      if (task.action !== 'fill') {
        selection.hidden = false;
        selection.dataset.action = task.action;
        positionBox(selection, task.action === 'drag' ? dragBounds(task, task.progress) : task.layer);
      }
    }
  }
  cursor.style.opacity = opacity;
  cursor.style.left = clamp(point[0], 1.1, 98.5) + '%';
  cursor.style.top = clamp(point[1], 1.5, 97.8) + '%';
  if (mode === 'type') {
    const height = clamp(task.layer.size * frame.width / 130, 10, 38);
    cursor.style.setProperty('--caret-height', height + 'px');
  }
  cursor.dataset.mode = mode;
  cursor.dataset.flip = point[0] > 83 ? 'left' : 'right';
  cursor.dataset.lift = point[1] > 90 ? 'up' : '';
}

export function LiveDrawing({ drawing, korean }) {
  const overlay = useRef(null);
  useLayoutEffect(() => {
    const root = overlay.current.parentElement;
    const nodes = new Map(Array.from(root.querySelectorAll('[data-draw-layer]'), node => [node.dataset.drawLayer, node]));
    const tracks = agentIds.map(agent => ({
      agent, origin: entryPoints[agent],
      cursor: root.querySelector('[data-agent="' + agent + '"]'),
      selection: root.querySelector('[data-selection="' + agent + '"]'),
      tasks: [],
    }));
    for (const layer of drawing.layers) {
      const timing = drawing.animation.get(layer.id);
      const node = nodes.get(layer.id);
      if (!timing || !node) continue;
      const action = operation(layer, timing.before);
      const characters = action === 'type'
        ? Array.from(segmenter.segment(layer.text), part => part.index + part.segment.length)
        : [];
      const copy = layer.type === 'text' ? node.firstElementChild : null;
      const anchor = copy?.nextElementSibling;
      tracks.find(track => track.agent === timing.agent).tasks.push({ layer, timing, node, copy, anchor, action, characters });
    }
    for (const track of tracks) track.tasks.sort((first, second) => first.timing.start - second.timing.start);
    let frameId;
    function tick(time) {
      const elapsed = Math.max(0, time - drawing.started);
      const frame = root.getBoundingClientRect();
      for (const track of tracks) for (const task of track.tasks) paintTask(task, elapsed);
      for (const track of tracks) paintCursor(track, elapsed, frame);
      if (elapsed < drawing.duration) frameId = requestAnimationFrame(tick);
    }
    tick(performance.now());
    return () => cancelAnimationFrame(frameId);
  }, [drawing]);

  return <div ref={overlay} className="drawing-overlay" aria-hidden="true">
    {agentIds.map(id => <React.Fragment key={id}>
      <div className="drawing-selection" data-selection={id} style={{ '--cursor-color': agents[id].color }} hidden>
        <i /><i /><i /><i />
      </div>
      <span className="drawing-cursor" data-agent={id} style={{ '--cursor-color': agents[id].color }}>
        <MousePointer2 size={19} strokeWidth={1.8} />
        <span className="drawing-cursor-label">{agents[id][korean ? 'ko' : 'en']}</span>
      </span>
    </React.Fragment>)}
  </div>;
}
