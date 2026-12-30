import { Slide as RenderedSlide } from './Slide.jsx';
import type { Drawing, MapSource, Slide } from './types';

export interface SlideViewProps {
  slide: Slide;
  index?: number;
  total?: number;
  drawing?: Drawing | null;
  small?: boolean;
  korean?: boolean;
  mapSources?: readonly MapSource[];
}

export function SlideView({ slide, index = 0, total = 1, drawing, small, korean, mapSources }: SlideViewProps) {
  return <div data-ppt-agent="slide">
    <RenderedSlide slide={slide} index={index} total={total} drawing={drawing}
      small={small} korean={korean} mapSources={mapSources} />
  </div>;
}
