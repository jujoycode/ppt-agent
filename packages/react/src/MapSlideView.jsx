import React, { useContext, useEffect, useId, useMemo, useState } from 'react';
import { MapSources } from './MapSources.jsx';
import { buildMapScene } from './map-scene.js';
import { loadMapBackground, mapLoadError, missingMapSource } from './map-source.js';

const polyline = (points, close = false) => 'M' + points.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join('L') + (close ? 'Z' : '');
const kindName = { point: 'Position', route: 'Route', polygon: 'Airspace', circle: 'Radius', aircraft: 'Aircraft' };

export function MapOverlay({ scene }) {
  const frameId = useId();
  return <g><defs><clipPath id={frameId}><rect {...scene.frame} /></clipPath></defs>
    <g clipPath={'url(#' + frameId + ')'}>
      {scene.items.map(item => <g key={item.id} data-map-feature={item.id}>
        {'polygons' in item ? <path d={item.polygons.flat().map(ring => polyline(ring, true)).join(' ')}
          fill={item.color} fillOpacity={.23} fillRule="evenodd" stroke={item.color} strokeWidth={2.8}
          strokeDasharray={item.kind === 'circle' ? '9 5' : undefined} /> : 'paths' in item ? <>
          <path d={item.paths.map(line => polyline(line)).join(' ')} fill="none" stroke={item.color} strokeWidth={3.5} />
          {item.waypoints.map(([x, y], index) => <circle key={index} cx={x} cy={y} r={4} fill="white" stroke={item.color} strokeWidth={2} />)}
        </> : <path d={polyline(item.outline, true)} fill={item.color} stroke="white" strokeWidth={1.75} />}
        {item.label && <text x={item.labelPosition[0]} y={item.labelPosition[1]} className="ppt-map-label" fill={item.color}>{item.label}</text>}
      </g>)}
    </g>
  </g>;
}

export function mapLegendRow(index, count) {
  const columns = count > 24 ? 3 : count > 12 ? 2 : 1;
  const rows = Math.ceil(count / columns);
  const spacing = Math.min(57, 610 / Math.max(1, rows));
  const width = 360 / columns;
  return { x: 1170 + Math.floor(index / rows) * width, y: 225 + index % rows * spacing,
    width, compact: columns > 1, size: Math.min(columns > 1 ? 13 : 21, spacing * .53) };
}

const fit = (text, max, size) => text.length * size * .86 > max ? { textLength: max, lengthAdjust: 'spacingAndGlyphs' } : {};

function MapLegend({ legend }) {
  return <g fill="#294550">
    <text x="1170" y="184" fontWeight="700" fontSize="26">Map legend</text>
    <line x1="1170" y1="198" x2="1530" y2="198" stroke="#a8bec1" />
    {legend.map((row, index) => {
      const { x, y, width, compact, size } = mapLegendRow(index, legend.length);
      const description = row.altitude ? kindName[row.kind] + ' · ' + row.altitude : kindName[row.kind];
      return <g key={row.id}>
        <rect x={x} y={y - 12} width={compact ? 10 : 16} height={compact ? 10 : 16} fill={row.color} />
        <text x={x + (compact ? 15 : 25)} y={y} fontSize={size} fontWeight="700" {...fit(row.label, width - 28, size)}>{row.label}</text>
        <text x={x + (compact ? 15 : 25)} y={y + size * .85} fill="#4d6770" fontSize={size * .72} {...fit(description, width - 28, size * .72)}>{description}</text>
      </g>;
    })}
  </g>;
}

export function MapSlideView({ slide, small, mapSources }) {
  const sources = useContext(MapSources);
  const source = (mapSources ?? sources).find(item => item.id === slide.map.sourceId);
  const scene = useMemo(() => buildMapScene(slide), [slide]);
  const [background, setBackground] = useState(null);
  const width = small ? 216 : 1080;
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    const { signal } = controller;
    loadMapBackground(source, scene.extent, width, signal).then(image => {
      if (!signal.aborted) setBackground({ source, extent: scene.extent, width, url: image.src });
    }, () => {
      if (!signal.aborted) setBackground({ source, extent: scene.extent, width, error: true });
    });
    return () => controller.abort();
  }, [source, scene.extent, width]);
  const matching = background && background.source === source && background.extent === scene.extent && background.width === width ? background : null;
  const error = !source ? missingMapSource : matching?.error ? mapLoadError : undefined;
  const { frame } = scene;
  return <div className="slide-art ppt-map-slide" aria-hidden={small || undefined}>
    <svg className="ppt-map-artwork" viewBox="0 0 1600 900" role="img" aria-label={slide.title}>
      <rect width="1600" height="900" fill="#ffffff" />
      <text x="56" y="90" fontSize="61" fontWeight="750" className="slide-title" fill="#19343e" {...fit(slide.title, 1470, 61)}>{slide.title}</text>
      <line x1="56" y1="120" x2="1544" y2="120" stroke="#274954" strokeWidth="3" />
      <rect {...frame} fill="#e5eef0" stroke="#91a8ac" />
      {matching?.url ? <image {...frame} href={matching.url} crossOrigin="anonymous" data-map-background="" preserveAspectRatio="none" /> : null}
      <MapOverlay scene={scene} />
      <MapLegend legend={scene.legend} />
      {source?.attribution && <text x="56" y="862" fill="#49646f" fontSize="16">{source.attribution}</text>}
      {error && <text x={frame.x + frame.width / 2} y={frame.y + frame.height / 2} textAnchor="middle" fontSize="28" fontWeight="700" fill="#783737" stroke="white" strokeWidth="7" paintOrder="stroke">{error}</text>}
    </svg>
  </div>;
}
