import { Suspense, useId, useMemo, useState } from 'react';
import { Button, Dialog, DialogContent, DialogFooter, DialogTitle, Input, Textarea } from './ui';
import { MapViewport, normalizeMapData, normalizeMapFeature, parseCoordinateRows, type LatLon,
  type MapExtent, type MapFeature, type MapSlide, type MapSource } from '@ppt-agent/react';

const kinds = { route: 'Route', polygon: 'Polygon airspace', circle: 'Circular airspace', point: 'Position', aircraft: 'Aircraft' };
const colors = { route: '#664485', polygon: '#21748d', circle: '#a75724', point: '#224f6c', aircraft: '#664485' };
type Draft = { id: string; kind: MapFeature['kind']; label: string; color: string; coordinates: string;
  altitude: string; radius: string; heading: string; showAircraft: boolean };

const asRows = (points: LatLon[]) => points.map(({ lat, lon }) => lat + ',' + lon).join('\n');

function fromFeature(feature: MapFeature): Draft {
  return { ...feature, altitude: 'altitude' in feature ? feature.altitude ?? '' : '',
    heading: feature.kind === 'aircraft' ? String(feature.headingDeg ?? '') : '',
    radius: feature.kind === 'circle' ? String(feature.radiusNm) : '',
    showAircraft: feature.kind === 'route' && feature.showAircraft,
    coordinates: asRows('points' in feature ? feature.points : ['center' in feature ? feature.center : feature.position]) };
}

function toFeature(draft: Draft): { feature: MapFeature } | { error: string } {
  const parsed = parseCoordinateRows(draft.coordinates);
  if (!parsed.ok) {
    const { row, message } = parsed.errors[0];
    return { error: 'Row ' + row + ': ' + message };
  }
  const { id, label, color, kind } = draft;
  if (!label.trim()) return { error: 'Enter a label for this feature.' };
  const { points } = parsed;
  if (kind !== 'route' && kind !== 'polygon' && points.length !== 1) return { error: 'Enter exactly one coordinate for this feature.' };
  const geometry = kind === 'route' ? { points, showAircraft: draft.showAircraft } :
    kind === 'polygon' ? { points, altitude: draft.altitude } :
    kind === 'circle' ? { center: points[0], radiusNm: Number(draft.radius), altitude: draft.altitude } :
    kind === 'aircraft' ? { position: points[0], headingDeg: draft.heading.trim() ? Number(draft.heading) : undefined } :
    { position: points[0] };
  const feature = normalizeMapFeature({ id, label, color, kind, ...geometry });
  if (feature) return { feature };
  return { error: kind === 'route' ? 'Enter at least two different route coordinates.' :
    kind === 'polygon' ? 'Enter three or more points forming a non-crossing polygon.' :
    kind === 'circle' ? 'Enter a radius greater than 0 and no more than 5400 nautical miles.' :
    kind === 'aircraft' ? 'Enter a heading from 0 up to (but not including) 360 degrees.' : 'Check the coordinate and label.' };
}

export function MapSlideEditor({ slide, sources, onSave, onClose }: {
  slide: MapSlide; sources: readonly MapSource[]; onSave: (slide: MapSlide) => void; onClose: () => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(slide.title);
  const [sourceId, setSourceId] = useState(slide.map.sourceId);
  const [extent, setExtent] = useState<MapExtent>(slide.map.extent);
  const [showReferenceLabels, setShowReferenceLabels] = useState(slide.map.showReferenceLabels);
  const [drafts, setDrafts] = useState(() => slide.map.features.map(fromFeature));
  const [selected, setSelected] = useState(slide.map.features[0]?.id ?? '');
  const [error, setError] = useState('');
  const source = sources.find(item => item.id === sourceId);
  const draft = drafts.find(item => item.id === selected);
  const parsed = useMemo(() => drafts.map(toFeature), [drafts]);
  const preview = useMemo<MapSlide>(() => ({ ...slide, title, map: { sourceId, extent, showReferenceLabels,
    features: parsed.flatMap(item => 'feature' in item ? [item.feature] : []) } }), [slide, title, sourceId, extent, showReferenceLabels, parsed]);

  function add() {
    const id = crypto.randomUUID();
    setDrafts(prev => [...prev, { id, kind: 'route', label: 'Route ' + (prev.length + 1), color: colors.route,
      coordinates: '', altitude: '', radius: '', heading: '', showAircraft: false }]);
    setSelected(id);
    setError('');
  }

  function change(patch: Partial<Draft>) {
    setDrafts(prev => prev.map(item => item.id === selected ? { ...item, ...patch } : item));
    setError('');
  }

  function save() {
    if (!title.trim() || !source) { setError('Enter a title and select a registered map source.'); return; }
    const invalid = parsed.findIndex(item => 'error' in item);
    if (invalid >= 0) {
      setSelected(drafts[invalid].id);
      const result = parsed[invalid];
      if ('error' in result) setError(result.error);
      return;
    }
    const map = normalizeMapData(preview.map);
    if (!map) { setError('Use at most 48 features and 2048 coordinates on a slide.'); return; }
    onSave({ ...preview, title: title.trim(), name: slide.name && slide.name !== slide.title ? slide.name : title.trim().slice(0, 55), map });
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent data-ppt-agent="dialog" className="ppt-map-dialog" aria-describedby={undefined}>
      <DialogTitle>Edit map slide</DialogTitle>
      <form className="editor-form" onSubmit={event => { event.preventDefault(); save(); }}>
        <div className="ppt-map-editor-grid">
          <section className="ppt-map-editor-stage">
            {source ? <Suspense fallback={<p className="ppt-map-empty">Loading map preview…</p>}>
              <MapViewport source={source} slide={preview} onExtentChange={setExtent} />
            </Suspense> : <p className="ppt-map-empty">Select a registered map source to preview the slide.</p>}
            <label className="ppt-map-check"><input type="checkbox" checked={showReferenceLabels}
              onChange={event => setShowReferenceLabels(event.target.checked)} /> Show Jeju and Dokdo reference labels</label>
          </section>
          <section className="ppt-map-editor-fields" aria-label="Map and features">
            <label className="editor-field">Title <Input maxLength={120} value={title} onChange={e => setTitle(e.target.value)} /></label>
            <label className="editor-field">Map source <select className="ppt-map-select" value={source ? sourceId : ''} onChange={e => { setSourceId(e.target.value); setError(''); }}>
              {!source && <option value="" disabled>Select a source</option>}
              {sources.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <div className="ppt-map-feature-heading"><strong>Features</strong><Button type="button" variant="outline" className="sc-button" disabled={drafts.length >= 48} onClick={add}>Add feature</Button></div>
            {drafts.length ? <label className="editor-field">Selected feature <select className="ppt-map-select" value={selected}
              onChange={e => { setSelected(e.target.value); setError(''); }}>
              {drafts.map((item, index) => <option key={item.id} value={item.id}>{item.label || 'Feature ' + (index + 1)}</option>)}
            </select></label> : <p className="ppt-map-hint">Add a route, airspace, position, or aircraft using coordinates.</p>}
            {draft && <div className="ppt-map-feature">
              <div className="form-row">
                <label className="editor-field">Feature type <select className="ppt-map-select" value={draft.kind} onChange={e => {
                  const kind = e.target.value as Draft['kind']; change({ kind, color: colors[kind] });
                }}>{Object.entries(kinds).map(([kind, text]) => <option key={kind} value={kind}>{text}</option>)}</select></label>
                <label className="editor-field">Color <Input type="color" value={draft.color} onChange={e => change({ color: e.target.value })} /></label>
              </div>
              <label className="editor-field">Label <Input maxLength={80} value={draft.label} onChange={e => change({ label: e.target.value })} /></label>
              <label className="editor-field">Coordinates <Textarea rows={4} value={draft.coordinates}
                aria-describedby={id} placeholder="37.5,127" onChange={e => change({ coordinates: e.target.value })} /></label>
              <p className="ppt-map-hint" id={id}>Latitude, longitude or compact DMS, one pair per line. Routes and polygon edges connect the points in order.</p>
              {draft.kind === 'route' && <label className="ppt-map-check"><input type="checkbox" checked={draft.showAircraft}
                onChange={e => change({ showAircraft: e.target.checked })} /> Show aircraft</label>}
              {draft.kind === 'circle' && <label className="editor-field">Radius (NM) <Input type="number" step="any" min="0" value={draft.radius}
                onChange={e => change({ radius: e.target.value })} /></label>}
              {(draft.kind === 'circle' || draft.kind === 'polygon') && <label className="editor-field">Operating altitude <Input maxLength={80} value={draft.altitude}
                onChange={e => change({ altitude: e.target.value })} /></label>}
              {draft.kind === 'aircraft' && <label className="editor-field">Heading (degrees, optional) <Input type="number" step="any" value={draft.heading}
                onChange={e => change({ heading: e.target.value })} /></label>}
              <Button type="button" variant="ghost" className="sc-button" onClick={() => {
                const rest = drafts.filter(item => item.id !== selected); setDrafts(rest); setSelected(rest[0]?.id ?? ''); setError('');
              }}>Remove feature</Button>
            </div>}
          </section>
        </div>
        {error && <p className="ppt-map-form-error" role="alert">{error}</p>}
        <DialogFooter className="dialog-actions">
          <Button type="button" variant="outline" className="sc-button" onClick={onClose}>Cancel</Button>
          <Button type="submit" className="sc-button sc-primary">Save slide</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
