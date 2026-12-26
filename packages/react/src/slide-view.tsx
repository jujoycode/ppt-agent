import { Slide as RenderedSlide } from './Slide.jsx';
import type { Drawing, Slide } from './types';

export interface SlideViewProps {
  slide: Slide;
  index?: number;
  total?: number;
  drawing?: Drawing | null;
  small?: boolean;
  korean?: boolean;
}

export function SlideView({ slide, index = 0, total = 1, drawing, small, korean }: SlideViewProps) {
  return <div data-ppt-agent="slide">
    <RenderedSlide slide={slide} index={index} total={total} drawing={drawing}
      small={small} korean={korean} />
  </div>;
}
