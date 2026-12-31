import cover from './assets/cover.jpg?no-inline';
import React from 'react';
import { getDesign } from './deck.js';
import { LiveDrawing } from './LiveDrawing.jsx';
import { MapSlideView } from './MapSlideView.jsx';
import { DataSlideView } from './DataSlideView.jsx';
import { PhotoView } from './PhotoAssets.jsx';

export function Slide({ slide, index, total, drawing, small, korean, mapSources }) {
  if (slide.kind === 'map') return <MapSlideView slide={slide} small={small} mapSources={mapSources} />;
  if (slide.kind === 'table' || slide.kind === 'chart') return <DataSlideView slide={slide} small={small} />;
  const { background, layers: allLayers } = getDesign(slide, index, total);
  const layers = drawing?.layers || allLayers;
  const paper = drawing?.animation.get('paper');
  return <div className={'slide-art' + (small ? ' slide-small' : '')}
    style={{ background: paper ? paper.before?.color || '#f5f3f8' : background }}
    aria-label={small ? undefined : slide.name} aria-hidden={small || undefined}>
    {layers.map(layer => {
      const timing = drawing?.animation.get(layer.id);
      const position = { left: layer.x + '%', top: layer.y + '%', width: layer.w + '%', height: layer.h + '%' };
      const effect = timing ? ' draw-layer' : '';
      const key = timing ? drawing.id + '-' + layer.id : layer.id;
      const liveLayer = timing ? layer.id : undefined;
      const style = {
        ...position, color: layer.color, fontSize: layer.size + 'cqw',
        fontWeight: layer.weight, textAlign: layer.align,
        letterSpacing: layer.spacing ? layer.spacing + 'cqw' : layer.tracking ? layer.tracking + 'em' : undefined,
      };
      if (layer.type === 'photo') return <PhotoView key={key} id={layer.assetId} style={position} />;
      if (layer.type === 'image') {
        return <img key={key} data-draw-layer={liveLayer} className={'slide-layer slide-image' + effect} style={position} src={typeof cover === "string" ? cover : cover.src} alt="" draggable="false" />;
      }
      if (layer.type === 'text') {
        return <div key={key} data-layer={layer.id} data-draw-layer={liveLayer} className={'slide-layer slide-text' + (layer.id === 'title' ? ' slide-title' : '') + effect}
          style={style}>{timing ? <><span /><span className="live-text-anchor" aria-hidden="true" /></> : layer.text}</div>;
      }
      return <div key={key} data-draw-layer={liveLayer} className={'slide-layer slide-' + layer.type + effect} style={{
        ...position, borderColor: layer.color, background: ['line', 'paper'].includes(layer.type) ? layer.color : undefined,
      }} />;
    })}
    {drawing && !small && <LiveDrawing drawing={drawing} korean={korean} />}
  </div>;
}
