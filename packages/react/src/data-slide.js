export const dataSlideFrame = Object.freeze({ x: 6, y: 24, w: 88, h: 67 });
export const seriesColors = ['#21748d', '#966333', '#664485'];

const validLabels = (values, max) => Array.isArray(values) && values.length > 0 && values.length <= max &&
  values.every(label => typeof label === 'string' && label.length <= 120 && label.trim());

/** @returns {import('./types').TableSlide | import('./types').ChartSlide | null} */
export function normalizeDataSlide(value) {
  if (value.kind === 'table') {
    const table = value.table;
    if (!table || !validLabels(table.headers, 6) || !Array.isArray(table.rows) || !table.rows.length || table.rows.length > 12 ||
        table.rows.some(row => !Array.isArray(row) || row.length !== table.headers.length ||
          row.some(cell => typeof cell !== 'string' || cell.length > 120))) return null;
    return { ...value, table: { headers: [...table.headers], rows: table.rows.map(row => [...row]) } };
  }
  if (value.kind !== 'chart') return null;
  const chart = value.chart;
  if (!chart || !['bar', 'line'].includes(chart.type) || !validLabels(chart.categories, 12) ||
      (chart.unit !== undefined && (typeof chart.unit !== 'string' || chart.unit.length > 24 || !chart.unit.trim())) ||
      !Array.isArray(chart.series) || !chart.series.length || chart.series.length > 3 ||
      chart.series.some(series => !series || typeof series.name !== 'string' || !series.name.trim() || series.name.length > 120 ||
        !Array.isArray(series.values) || series.values.length !== chart.categories.length || !series.values.every(Number.isFinite))) return null;
  return { ...value, chart: { type: chart.type, categories: [...chart.categories], ...(chart.unit && { unit: chart.unit }),
    series: chart.series.map(series => ({ name: series.name, values: [...series.values] })) } };
}
