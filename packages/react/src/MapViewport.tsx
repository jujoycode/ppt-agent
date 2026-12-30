import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import type ImageWrapper from 'ol/Image.js';
import ImageLayer from 'ol/layer/Image.js';
import ImageSource from 'ol/source/Image.js';
import DragPan from 'ol/interaction/DragPan.js';
import { defaults as defaultInteractions } from 'ol/interaction/defaults.js';
import { unByKey } from 'ol/Observable.js';
import { getCenter } from 'ol/extent.js';
import 'ol/ol.css';
import { buildMapScene, fitMapExtent, MAP_FRAME } from './map-scene.js';
import { createMapImageLoader, mapLoadError } from './map-source.js';
import { MapOverlay } from './MapSlideView.jsx';
import type { MapExtent, MapSlide, MapSource } from './types';

const sameExtent = (a: MapExtent | undefined, b: MapExtent) => a?.every((value, i) => Math.abs(value - b[i]) < .001);

export default function MapViewport({ slide, source, onExtentChange }: {
  slide: MapSlide;
  source: MapSource;
  onExtentChange: (extent: MapExtent) => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const [extent, setExtent] = useState<MapExtent>();
  const [failed, setFailed] = useState<MapSource>();
  const currentProps = useRef({ extent: slide.map.extent, onExtentChange });
  useLayoutEffect(() => { currentProps.current = { extent: slide.map.extent, onExtentChange }; }, [slide.map.extent, onExtentChange]);
  const scene = useMemo(() => buildMapScene(extent ? { ...slide, map: { ...slide.map, extent } } : slide), [extent, slide]);

  useEffect(() => {
    if (!target.current) return;
    const initial = fitMapExtent(currentProps.current.extent);
    const controller = new AbortController();
    const images = new ImageSource({ projection: 'EPSG:3857', loader: createMapImageLoader(source, controller.signal) });
    const view = new View({ projection: 'EPSG:3857', enableRotation: false, center: getCenter(initial),
      resolution: (initial[2] - initial[0]) / MAP_FRAME.width });
    const interactions = defaultInteractions({ onFocusOnly: true, dragPan: false });
    // The first drag must work even when a coordinate field has focus.
    interactions.push(new DragPan());
    const map = new Map({ target: target.current, view, interactions, layers: [new ImageLayer({ source: images })] });
    let lastCommitted = initial;
    let fittedExtent: MapExtent | undefined;
    let latestImage: ImageWrapper | undefined;
    function current() {
      const size = map.getSize();
      if (!size || size[0] < 1 || size[1] < 1) return;
      return fitMapExtent(view.calculateExtent(size) as MapExtent);
    }
    function preserveExtent() {
      const size = map.getSize();
      if (!size || size[0] < 1 || size[1] < 1) return;
      view.fit(lastCommitted, { size });
      fittedExtent = current();
    }
    const listeners = [map.on('change:size', preserveExtent), map.on('postrender', () => {
      const next = current();
      if (next) setExtent(prev => sameExtent(prev, next) ? prev : next);
    }), map.on('moveend', () => {
      const next = current();
      if (next && !sameExtent(fittedExtent, next) && !sameExtent(lastCommitted, next)) {
        lastCommitted = next;
        currentProps.current.onExtentChange(next);
      }
    }), images.on('imageloadstart', event => { latestImage = event.image; }),
    images.on('imageloaderror', event => { if (event.image === latestImage) setFailed(source); }),
    images.on('imageloadend', event => {
      if (event.image === latestImage) setFailed(prev => prev === source ? undefined : prev);
    })];
    preserveExtent();
    return () => {
      unByKey(listeners);
      controller.abort();
      map.dispose();
    };
  }, [source]);

  return <div className="ppt-map-viewport">
    <div className="ppt-map-target" ref={target} tabIndex={0} aria-label="Map preview" />
    <svg className="ppt-map-viewport-overlay ppt-map-artwork" aria-hidden="true"
      viewBox={`${MAP_FRAME.x} ${MAP_FRAME.y} ${MAP_FRAME.width} ${MAP_FRAME.height}`}>
      <MapOverlay scene={scene} />
    </svg>
    {failed === source && <p className="ppt-map-viewport-status" role="status">{mapLoadError}</p>}
  </div>;
}
