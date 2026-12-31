import React from 'react';
import { styles } from './deck.js';
import { dataSlideFrame, seriesColors } from './data-slide.js';

const bounds = (x, y, w, h) => ({ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` });
const frame = bounds(dataSlideFrame.x, dataSlideFrame.y, dataSlideFrame.w, dataSlideFrame.h);
const number = new Intl.NumberFormat('en', { useGrouping: false, maximumSignificantDigits: 5 });

function Chart({ chart, palette }) {
  const { categories, series } = chart;
  let min = 0, max = 0;
  for (const entry of series) for (const value of entry.values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
  const low = min / scale, high = max / scale || (min === 0 ? 1 : 0);
  const plot = { x: 130, y: 52, w: 1134, h: 375 };
  const step = plot.w / categories.length;
  const x = index => plot.x + step * (index + .5);
  const y = value => plot.y + plot.h * (high - value / scale) / (high - low);
  const yZero = y(0);
  const width = step * .74 / series.length;
  return <svg viewBox="0 0 1280 550" role="img" aria-label={chart.type === 'bar' ? 'Bar chart' : 'Line chart'} className="ppt-data-chart" data-chart="">
    <desc>{series.map(entry => entry.name + ': ' + entry.values.map((value, i) => `${categories[i]} ${value}${chart.unit ?? ''}`).join(', ')).join('; ')}</desc>
    {chart.unit && <text x={plot.x} y="29" fontSize="22" fill={palette.ink}>{chart.unit}</text>}
    {Array.from({ length: 5 }, (_, i) => {
      const scaled = low + (high - low) * i / 4;
      const grid = plot.y + plot.h * (4 - i) / 4;
      return <g key={i}>
        <line x1={plot.x} x2={plot.x + plot.w} y1={grid} y2={grid} stroke={palette.line} />
        <text x={plot.x - 12} y={grid + 6} textAnchor="end" fontSize="20" fill={palette.sub}>{number.format(scaled * scale)}</text>
      </g>;
    })}
    <line x1={plot.x} x2={plot.x + plot.w} y1={yZero} y2={yZero} stroke={palette.sub} strokeWidth="1.5" />
    {series.map(({ name, values }, s) => {
      const color = seriesColors[s];
      return <g key={s}>
        {chart.type === 'line' && <polyline points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')} fill="none" stroke={color} strokeWidth="4" />}
        {values.map((value, i) => chart.type === 'bar'
          ? <rect key={i} data-value={value} x={x(i) - step * .37 + s * width} y={Math.min(y(value), yZero)} width={Math.max(1, width - 3)}
              height={Math.max(1, Math.abs(y(value) - yZero))} fill={color}><title>{categories[i]}: {value}</title></rect>
          : <circle key={i} data-value={value} cx={x(i)} cy={y(value)} r="5" fill={color}><title>{categories[i]}: {value}</title></circle>)}
        <rect x={plot.x + s * 335} y="506" width="20" height="15" fill={color} />
        <text x={plot.x + s * 335 + 30} y="521" fontSize="20" fill={palette.ink} {...(name.length > 23 && { textLength: 275, lengthAdjust: 'spacingAndGlyphs' })}>{name}</text>
      </g>;
    })}
    {categories.map((label, i) => <text key={i} x={x(i)} y="473" textAnchor="middle" fontSize="20" fill={palette.ink}
      {...(label.length * 11 > step - 8 && { textLength: step - 8, lengthAdjust: 'spacingAndGlyphs' })}>{label}</text>)}
  </svg>;
}

export function DataSlideView({ slide, small }) {
  const palette = styles[slide.theme] ?? styles.lavender;
  return <div className="slide-art ppt-data-slide" aria-hidden={small || undefined} style={{ background: palette.bg, color: palette.ink,
    '--ppt-data-line': palette.line, '--ppt-data-head': palette.accent }}>
    <div className="slide-layer slide-title slide-text ppt-data-title" data-layer="title" style={bounds(6, 5, 88, 16)}>{slide.title}</div>
    <div className="ppt-data-frame" style={frame}>
      {slide.kind === 'table' ? <table aria-label={slide.title}>
        <thead><tr>{slide.table.headers.map((header, i) => <th key={i} scope="col">{header}</th>)}</tr></thead>
        <tbody>{slide.table.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table> : <Chart chart={slide.chart} palette={palette} />}
    </div>
  </div>;
}
