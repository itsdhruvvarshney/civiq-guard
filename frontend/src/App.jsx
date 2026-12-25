import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Activity, BadgeCheck, Bell, Building2, CalendarDays, Camera, BarChart3, Check,
  CheckCircle2, ChevronDown, ChevronRight, Clock3, Download, Eye, FileSpreadsheet,
  FileText, Gauge, Info, Layers, LocateFixed, MapPin, Moon, Navigation, PawPrint,
  PersonStanding, Play, RefreshCw, Route, Search, Shield, ShieldCheck, Siren,
  TrafficCone, TriangleAlert, Upload, UserRound, Wifi, Wrench, X
} from 'lucide-react';

const API = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000/api';
const PAGES = [
  { id: 'road', label: 'Road Intelligence', icon: Navigation },
  { id: 'risk', label: 'Risk Analysis', icon: BarChart3 },
  { id: 'interventions', label: 'Interventions', icon: Wrench },
  { id: 'emergencies', label: 'Emergencies', icon: Siren },
  { id: 'reports', label: 'Reports', icon: FileText },
];

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}${path}`, options);
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) throw new Error(payload?.detail || payload?.message || `Request failed (${response.status})`);
  return payload;
}

function formatNumber(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
function formatINR(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}
function shortTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
function cls(...values) { return values.filter(Boolean).join(' '); }

function BrandMark() {
  return <div className="brand-mark"><ShieldCheck size={27} strokeWidth={2.1} /></div>;
}

function Header({ page, setPage, health, syncing, refreshedAt, onRefresh }) {
  return (
    <header className="topbar">
      <div className="brand-lockup">
        <BrandMark />
        <div className="brand-name">CIVIQ<span>GUARD</span></div>
        <div className="brand-divider" />
        <div className="brand-title">
          <strong>Rural Road Safety Intelligence Platform</strong>
          <small>Scan Wide, Deploy Narrow&nbsp; | &nbsp;Evidence-led road risk discovery</small>
        </div>
      </div>
      <nav className="top-nav" aria-label="Main navigation">
        {PAGES.map(({ id, label, icon: Icon }) => (
          <button key={id} className={cls('nav-item', page === id && 'active')} onClick={() => setPage(id)}>
            <Icon size={18} strokeWidth={2.1} /><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="top-actions">
        <div className={cls('system-pill', health?.status === 'ok' ? 'connected' : 'disconnected')} title={health?.data_notice || 'Backend connection status'}>
          <span className="pulse-dot" />{health?.status === 'ok' ? 'API Connected' : 'API Offline'}
        </div>
        <button className="icon-button refresh-button" onClick={onRefresh} title={`Refresh data${refreshedAt ? ` · ${shortTime(refreshedAt)}` : ''}`}><RefreshCw size={17} className={syncing ? 'spin' : ''} /></button>
        <button className="icon-button notification-button" onClick={() => setPage('emergencies')} title="Open incident feed"><Bell size={18} /><i /></button>
        <div className="avatar"><UserRound size={18} /></div>
      </div>
    </header>
  );
}

function PageHeading({ icon: Icon, title, subtitle, children }) {
  return <div className="page-heading">
    <div className="heading-copy"><div className="heading-icon"><Icon size={25} /></div><div><h1>{title}</h1><p>{subtitle}</p></div></div>
    <div className="heading-actions">{children}</div>
  </div>;
}

function DemoBanner({ label = 'ILLUSTRATIVE DEMO DATA' }) {
  return <div className="demo-banner"><Info size={14} /><span>{label} · Not live field observations</span></div>;
}

function StatCard({ icon: Icon, label, value, sub, tone = 'orange' }) {
  return <div className="stat-card">
    <div className={`stat-icon ${tone}`}><Icon size={21} /></div>
    <div className="stat-copy"><div className="stat-value">{value ?? '—'}</div><div className="stat-label">{label}</div>{sub && <div className="stat-sub">{sub}</div>}</div>
  </div>;
}

function StatusPill({ value }) {
  const key = String(value || '').toLowerCase();
  let style = 'neutral';
  if (key.includes('high') || key.includes('pending')) style = 'red';
  else if (key.includes('moderate') || key.includes('proposed') || key.includes('awaiting')) style = 'amber';
  else if (key.includes('safe') || key.includes('verified') || key.includes('deployed') || key.includes('approved') || key.includes('analysed')) style = 'green';
  return <span className={`status-pill ${style}`}>{value || 'UNKNOWN'}</span>;
}

function SegmentRow({ segment, selected, onClick }) {
  return <button className={cls('segment-row', selected && 'selected')} onClick={onClick}>
    <div className="segment-thumb"><Route size={19} /></div>
    <div className="segment-meta"><strong>{segment.id}</strong><span>Km {formatNumber(segment.km_start, 1)} – {formatNumber(segment.km_end, 1)}</span></div>
    <span className={cls('segment-score', segment.risk_level.toLowerCase())}>{Math.round(segment.risk_score)}</span>
  </button>;
}

function SegmentSidebar({ segments, selectedId, setSelectedId, search, setSearch, overview }) {
  const filtered = segments.filter(s => `${s.id} ${s.road}`.toLowerCase().includes(search.toLowerCase()));
  return <aside className="panel segment-sidebar">
    <div className="panel-title"><div className="panel-title-left"><Layers size={17} /><strong>Audit Network</strong></div><span className="tiny-tag">{segments.length} loaded</span></div>
    <div className="select-wrap"><MapPin size={15} /><select defaultValue="demo"><option value="demo">NH-27 · Demo rural stretch</option></select><ChevronDown size={15} /></div>
    <div className="network-mini-stats">
      <div><span>Segments</span><strong>{overview?.segments_total ?? '—'}</strong></div>
      <div><span>Avg. priority</span><strong>{overview ? `${formatNumber(overview.average_priority_score, 1)}/100` : '—'}</strong></div>
      <div><span>Events logged</span><strong>{overview?.events_total ?? '—'}</strong></div>
    </div>
    <div className="search-field"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search segment ID…" /></div>
    <div className="segment-list">
      {filtered.map(segment => <SegmentRow key={segment.id} segment={segment} selected={selectedId === segment.id} onClick={() => setSelectedId(segment.id)} />)}
      {!filtered.length && <div className="empty-inline">No matching segment.</div>}
    </div>
    <div className="side-footnote"><span className="legend-dot red" /> High <span className="legend-dot amber" /> Moderate <span className="legend-dot green" /> Safe</div>
  </aside>;
}

function RiskGauge({ score, small = false }) {
  const value = Math.max(0, Math.min(100, Number(score || 0)));
  return <div className={cls('risk-gauge', small && 'small')} style={{ '--score': `${value * 3.6}deg` }}>
    <div className="gauge-inner"><strong>{Math.round(value)}</strong><span>/100</span></div>
  </div>;
}

function FactorBars({ factors = [] }) {
  return <div className="factor-list">
    {factors.map((factor, index) => <div className="factor-row" key={factor.label}>
      <span className="factor-name">{factor.label}</span><div className="factor-track"><span style={{ width: `${Math.max(0, Math.min(100, factor.value))}%` }} /></div><b>{factor.value}%</b>
    </div>)}
  </div>;
}

function getGeoJSONLineSets(geojson) {
  if (!geojson) return [];
  const features = geojson.type === 'FeatureCollection' ? geojson.features || [] : [geojson];
  const lineSets = [];
  features.forEach((feature, featureIndex) => {
    const geometry = feature?.geometry || {};
    if (geometry.type === 'LineString') lineSets.push({ featureIndex, lineIndex: 0, coordinates: geometry.coordinates || [] });
    if (geometry.type === 'MultiLineString') (geometry.coordinates || []).forEach((coordinates, lineIndex) => lineSets.push({ featureIndex, lineIndex, coordinates }));
  });
  return lineSets.filter(line => line.coordinates.length >= 2);
}

function FitGeoBounds({ bounds }) {
  const map = useMap();
  useEffect(() => { if (bounds) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 }); }, [map, bounds]);
  return null;
}

function ActualMapControls() {
  const map = useMap();
  return <div className="map-tools leaflet-tools"><button title="Zoom in" onClick={() => map.zoomIn()}>+</button><button title="Zoom out" onClick={() => map.zoomOut()}>−</button><button title="Return to geometry" onClick={() => map.setView(map.getCenter(), Math.min(map.getZoom(), 12))}><LocateFixed size={16} /></button></div>;
}

function CurveCandidateMarkers({ geojson, candidates }) {
  const lines = getGeoJSONLineSets(geojson);
  return <>{(candidates || []).map((candidate, index) => {
    const line = lines.find(item => item.featureIndex === candidate.feature_index && item.lineIndex === candidate.line_index);
    const coordinate = line?.coordinates?.[candidate.point_index];
    if (!coordinate) return null;
    return <CircleMarker key={`${candidate.feature_index}-${candidate.line_index}-${candidate.point_index}-${index}`} center={[coordinate[1], coordinate[0]]} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#e24a3a', fillOpacity: 0.95 }}><Popup><strong>{candidate.classification}</strong><br />Estimated radius: {candidate.estimated_radius_m} m<br />Field survey required</Popup></CircleMarker>;
  })}</>;
}

function CorridorMap({ selectedId, setSelectedId, segments, geometryResult, geometryGeoJSON, layers }) {
  const nodes = [
    { id: 'SEG-018', x: 13, y: 72 }, { id: 'SEG-021', x: 31, y: 59 },
    { id: 'SEG-024', x: 52, y: 42 }, { id: 'SEG-029', x: 72, y: 48 },
    { id: 'SEG-032', x: 90, y: 26 },
  ];
  const lineSets = useMemo(() => getGeoJSONLineSets(geometryGeoJSON), [geometryGeoJSON]);
  const allCoordinates = useMemo(() => lineSets.flatMap(line => line.coordinates).filter(point => Array.isArray(point) && point.length >= 2), [lineSets]);
  const bounds = useMemo(() => allCoordinates.length ? [
    [Math.min(...allCoordinates.map(point => Number(point[1]))), Math.min(...allCoordinates.map(point => Number(point[0])))],
    [Math.max(...allCoordinates.map(point => Number(point[1]))), Math.max(...allCoordinates.map(point => Number(point[0])))],
  ] : null, [allCoordinates]);
  const hasGeoJSON = !!geometryGeoJSON && lineSets.length > 0 && !!bounds;
  return <div className="map-canvas">
    {hasGeoJSON ? <MapContainer className="geo-map" center={[(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2]} zoom={12} zoomControl={false} scrollWheelZoom>
      <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {layers?.geometry !== false && <><GeoJSON key={JSON.stringify(geometryGeoJSON).slice(0, 300)} data={geometryGeoJSON} style={() => ({ color: '#e87520', weight: 5, opacity: .95 })} />
      <CurveCandidateMarkers geojson={geometryGeoJSON} candidates={geometryResult?.candidates || []} /></>}
      <FitGeoBounds bounds={bounds} />
      <ActualMapControls />
    </MapContainer> : <>
    <div className="map-grid" />
    <svg viewBox="0 0 1000 520" preserveAspectRatio="none" className="corridor-svg" role="img" aria-label="Illustrative schematic corridor showing sample risk locations">
      <defs>
        <linearGradient id="roadGlow" x1="0" x2="1"><stop offset="0" stopColor="#35b66d" /><stop offset=".48" stopColor="#f6b11b" /><stop offset="1" stopColor="#e34e32" /></linearGradient>
        <filter id="softGlow"><feGaussianBlur stdDeviation="8" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <path d="M55 390 C150 360 190 300 290 318 S410 250 505 215 S650 265 735 190 S865 160 950 92" fill="none" stroke="#d7dfe9" strokeWidth="42" strokeLinecap="round" />
      <path d="M55 390 C150 360 190 300 290 318 S410 250 505 215 S650 265 735 190 S865 160 950 92" fill="none" stroke="#fff" strokeWidth="30" strokeLinecap="round" />
      <path d="M55 390 C150 360 190 300 290 318 S410 250 505 215 S650 265 735 190 S865 160 950 92" fill="none" stroke="url(#roadGlow)" strokeWidth="6" strokeLinecap="round" filter="url(#softGlow)" />
      <path d="M55 390 C150 360 190 300 290 318 S410 250 505 215 S650 265 735 190 S865 160 950 92" fill="none" stroke="#fefefe" strokeWidth="2" strokeDasharray="16 18" />
      <g opacity=".7" fill="none" stroke="#a9b8c9" strokeWidth="2" strokeDasharray="7 9"><path d="M40 120 L210 170 L330 130 L450 165 L580 110 L710 130 L840 70 L950 42"/><path d="M90 480 L250 415 L380 450 L520 375 L670 420 L815 340 L955 380"/><path d="M160 30 L240 90 L330 58 L420 100 L540 52 L650 88 L770 22"/></g>
      {nodes.map(node => {
        const categoryLayers = {
          'SEG-018': ['vehicles'], 'SEG-021': ['vulnerable', 'visibility'],
          'SEG-024': ['vehicles', 'animals', 'visibility', 'geometry'],
          'SEG-029': ['animals', 'geometry'], 'SEG-032': ['vehicles']
        };
        if (!categoryLayers[node.id].some(layer => layers?.[layer] !== false)) return null;
        const seg = segments.find(s => s.id === node.id);
        if (!seg) return null;
        const isSelected = selectedId === node.id;
        const color = seg.risk_level === 'HIGH' ? '#e34b36' : seg.risk_level === 'MODERATE' ? '#e99a16' : '#2da76a';
        return <g key={node.id} onClick={() => setSelectedId(node.id)} className="map-node" role="button" tabIndex="0" aria-label={`Select ${node.id}`}>
          <circle cx={node.x * 10} cy={node.y * 5.2} r={isSelected ? 29 : 22} fill={color} opacity=".13" />
          <circle cx={node.x * 10} cy={node.y * 5.2} r={isSelected ? 14 : 10} fill={color} stroke="#fff" strokeWidth="5" />
          {isSelected && <text x={node.x * 10 + 20} y={node.y * 5.2 - 20} className="map-node-label">{node.id} · {Math.round(seg.risk_score)}</text>}
        </g>;
      })}
    </svg>
    <div className="map-scale"><span>SCHEMATIC</span><small>Illustrative route shape · no surveyed coordinates</small></div>
    </>}
    <div className="map-float map-float-top"><div><Layers size={17} /><strong>{hasGeoJSON ? 'Imported road geometry' : 'Risk heatmap'}</strong></div><span>{hasGeoJSON ? 'GEOJSON + OSM TILES' : 'SCHEMATIC VIEW'}</span></div>
    {geometryResult && <div className="geometry-chip"><BadgeCheck size={15} /> GeoJSON analysed: {geometryResult.candidate_count} curve candidates · survey required</div>}
  </div>;
}

function RoadIntelligence({ segments, selected, setSelectedId, overview, search, setSearch, geometryResult, geometryGeoJSON, onGeoJSON, onOpenInvestigation, onRefresh }) {
  const safeCount = overview?.safe_segments ?? 0;
  const [layers, setLayers] = useState({ vehicles: true, vulnerable: true, animals: true, visibility: false, geometry: true });
  return <>
    <PageHeading icon={Navigation} title="Road Intelligence" subtitle="Identify priority corridors from repeat observations and mapped road conditions.">
      <button className="button button-soft" onClick={() => document.getElementById('geojson-upload')?.click()}><Upload size={15} /> Import GeoJSON</button>
      <input id="geojson-upload" className="hidden-input" type="file" accept=".json,.geojson,application/geo+json,application/json" onChange={onGeoJSON} />
    </PageHeading>
    <DemoBanner />
    <div className="road-layout">
      <SegmentSidebar segments={segments} selectedId={selected?.id} setSelectedId={setSelectedId} search={search} setSearch={setSearch} overview={overview} />
      <section className="map-column">
        <div className="map-heading panel"><div><span className="eyebrow">CORRIDOR OVERVIEW</span><h2>NH-27 <span>· Illustrative rural stretch</span></h2></div><div className="map-heading-right"><span className="data-source-tag">DEMO FIXTURE</span><button className="button button-soft" onClick={onRefresh}><RefreshCw size={14} /> Refresh</button></div></div>
        <CorridorMap selectedId={selected?.id} setSelectedId={setSelectedId} segments={segments} geometryResult={geometryResult} geometryGeoJSON={geometryGeoJSON} layers={layers} />
        <div className="map-stat-grid">
          <StatCard icon={Route} label="Demo corridor length" value={`${formatNumber(overview?.total_demo_length_km, 1)} km`} tone="slate" />
          <StatCard icon={TriangleAlert} label="High-risk sample segments" value={overview?.high_risk_segments ?? '—'} tone="red" />
          <StatCard icon={TrafficCone} label="Moderate-risk sample" value={overview?.moderate_risk_segments ?? '—'} tone="amber" />
          <StatCard icon={ShieldCheck} label="Safe sample segments" value={safeCount} tone="green" />
        </div>
        <div className="panel layer-panel">
          <div className="panel-title"><div className="panel-title-left"><Layers size={17} /><strong>Analysis layers</strong></div><span className="eyebrow">DISPLAY CONTROLS</span></div>
          <div className="layer-toggles">
            {[
              ['vehicles', 'Vehicle exposure', TrafficCone], ['vulnerable', 'Pedestrians / cyclists', PersonStanding],
              ['animals', 'Animal presence', PawPrint], ['visibility', 'Night visibility', Moon], ['geometry', 'Curve screening', Route],
            ].map(([key, label, Icon]) => <label className="layer-toggle" key={key}><span><Icon size={16} />{label}</span><input type="checkbox" checked={layers[key]} onChange={e => setLayers(old => ({ ...old, [key]: e.target.checked }))} /><i /></label>)}
          </div>
          <p className="muted-note">These toggles filter the illustrative segment overlay. Imported GeoJSON displays its own route geometry; segment pins require verified coordinates. No roadside sensors are activated.</p>
        </div>
      </section>
      <aside className="detail-column">
        <div className="panel segment-detail-panel">
          <div className="panel-title"><div className="panel-title-left"><Gauge size={17} /><strong>Segment details</strong></div><span className="source-mini">{selected?.source || '—'}</span></div>
          {selected ? <>
            <div className="selected-segment-head"><div><h2>{selected.id}</h2><p>Km {formatNumber(selected.km_start, 1)} – {formatNumber(selected.km_end, 1)} <span>·</span> {formatNumber(selected.length_km, 1)} km</p></div><StatusPill value={selected.risk_level} /></div>
            <div className="risk-score-block"><RiskGauge score={selected.risk_score} /><div><span className="eyebrow">PRIORITY SCORE</span><p className="risk-explain">{selected.risk_level === 'HIGH' ? 'Prioritise field inspection' : selected.risk_level === 'MODERATE' ? 'Schedule further observation' : 'Continue routine monitoring'}</p><span className="confidence-line"><BadgeCheck size={14} /> Evidence confidence: {selected.confidence}%</span></div></div>
            <div className="thin-divider" />
            <div className="section-label">Risk factor contribution <span>share of demo score</span></div>
            <FactorBars factors={selected.factors || []} />
            <div className="thin-divider" />
            <div className="section-label">Key observations</div>
            <ul className="finding-list">
              <li><Moon size={15} /><span>Night visibility screening requires review</span></li>
              <li><Route size={15} /><span>Mapped geometry is not field-surveyed</span></li>
              <li><PawPrint size={15} /><span>Road-user / animal exposure needs verification</span></li>
            </ul>
            <div className="warning-note"><Info size={14} /> {selected.geometry_status}</div>
            <button className="button button-primary full-width" onClick={onOpenInvestigation}>Open segment investigation <ChevronRight size={15} /></button>
          </> : <div className="empty-state">Select a segment to inspect its risk evidence.</div>}
        </div>
      </aside>
    </div>
  </>;
}

function MetricTile({ label, value, description }) {
  return <div className="metric-tile"><span>{label}</span><strong>{value}</strong><small>{description}</small></div>;
}

function AuditUploadCard({ audits, reload, toast, yoloAvailable }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!current && audits?.length) {
      setCurrent(audits[0]);
      if (audits[0].result) setResult(audits[0].result);
    }
  }, [audits, current]);
  const upload = async () => {
    if (!file) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const form = new FormData(); form.append('file', file);
      const created = await apiRequest('/audits/upload', { method: 'POST', body: form });
      setCurrent(created); setFile(null); await reload(); toast('Video uploaded to local audit storage.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const analyse = async () => {
    const audit = current || audits?.[0];
    if (!audit) return;
    setBusy(true); setError('');
    try {
      const data = await apiRequest(`/audits/${audit.id}/analyse`, { method: 'POST' });
      setCurrent({ id: data.id, filename: data.filename, status: data.status }); setResult(data.result); await reload();
      toast('OpenCV analysis completed on the uploaded clip.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const detect = async () => {
    const audit = current || audits?.[0];
    if (!audit) return;
    setBusy(true); setError('');
    try {
      const data = await apiRequest(`/audits/${audit.id}/detect`, { method: 'POST' });
      setCurrent({ id: data.id, filename: data.filename, status: 'ANALYSED' });
      setResult(old => ({ ...(old || {}), road_user_detection: data.road_user_detection }));
      await reload(); toast('YOLO + ByteTrack detections completed. Validate against labelled road footage.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <div className="panel audit-upload-card">
    <div className="panel-title"><div className="panel-title-left"><Camera size={18} /><strong>Road video audit</strong></div><span className="tiny-tag">LOCAL PROCESSING</span></div>
    <p className="muted-note">Upload authorised outward-facing footage. The first engine calculates photometric indicators from sampled frames.</p>
    <label className="upload-zone">
      <Upload size={22} /><strong>{file?.name || 'Choose a road video'}</strong><span>MP4, MOV, AVI, MKV or WEBM · up to 250 MB</span>
      <input type="file" accept="video/mp4,video/quicktime,video/x-msvideo,video/x-matroska,video/webm" onChange={e => setFile(e.target.files?.[0] || null)} />
    </label>
    <div className="upload-actions"><button className="button button-primary" onClick={upload} disabled={!file || busy}><Upload size={15} /> Upload video</button><button className="button button-soft" onClick={analyse} disabled={busy || !(current || audits?.length)}><Play size={15} /> OpenCV analysis</button><button className="button button-soft" onClick={detect} disabled={busy || !yoloAvailable || !(current || audits?.length)} title={yoloAvailable ? 'Run local YOLO + ByteTrack' : 'Install ultralytics and add models/yolov8n.pt'}><Eye size={15} /> YOLO + ByteTrack</button></div>
    {current && <div className="audit-current"><span><Camera size={14} />{current.filename}</span><StatusPill value={current.status || 'UPLOADED'} /></div>}
    {error && <div className="inline-error">{error}</div>}
    {result && <div className="analysis-result">
      <div className="analysis-result-head"><strong>Measured clip indicators</strong><StatusPill value="ANALYSED" /></div>
      <div className="metric-grid-2">
        <MetricTile label="Mean luminance" value={formatNumber(result.metrics?.mean_luminance, 1)} description="0–255 image scale" />
        <MetricTile label="Underexposed area" value={`${formatNumber((result.metrics?.underexposure_ratio || 0) * 100, 1)}%`} description="Whole-frame sample" />
        <MetricTile label="Glare pixels" value={`${formatNumber((result.metrics?.glare_ratio || 0) * 100, 1)}%`} description="Bright, low-saturation pixels" />
        <MetricTile label="Local contrast" value={formatNumber(result.metrics?.local_contrast, 1)} description="Luminance standard deviation" />
      </div>
      <div className="visibility-score"><span>Within-clip visibility indicator</span><strong>{formatNumber(result.visibility_indicator_0_100, 1)}<small>/100</small></strong></div>
      <p className="caution-text">{result.interpretation}</p>
      {result.road_user_detection && <div className="engine-status"><span>YOLO / ByteTrack</span><StatusPill value={result.road_user_detection.status || 'RESULT STORED'} /></div>}
      {result.road_user_detection?.detection_counts_by_class && <div className="detection-counts">{Object.entries(result.road_user_detection.detection_counts_by_class).map(([name, count]) => <span key={name}>{name}: <b>{count}</b></span>)}</div>}
      <div className="video-meta">{result.sampled_frames} sampled frames · {result.video?.width}×{result.video?.height} · {result.video?.fps} FPS</div>
    </div>}
  </div>;
}

function RiskAnalysis({ segments, selected, setSelectedId, audits, reloadAudits, events, toast, yoloAvailable }) {
  const [riskFilter, setRiskFilter] = useState('ALL');
  const filtered = segments.filter(s => riskFilter === 'ALL' || s.risk_level === riskFilter);
  return <>
    <PageHeading icon={BarChart3} title="Risk Analysis" subtitle="Inspect road-user exposure, visibility metrics, geometry screening and confidence separately.">
      <span className="date-chip"><CalendarDays size={15} /> Dataset snapshot · local</span>
    </PageHeading>
    <DemoBanner label="RISK VALUES ARE DEMO FIXTURES UNTIL REAL AUDITS ARE INGESTED" />
    <div className="risk-page-grid">
      <div className="risk-main-col">
        <AuditUploadCard audits={audits} reload={reloadAudits} toast={toast} yoloAvailable={yoloAvailable} />
        <div className="panel event-table-panel">
          <div className="panel-title"><div className="panel-title-left"><Activity size={18} /><strong>Recent road observations</strong></div><span className="tiny-tag">{events.length} records</span></div>
          <div className="table-wrap"><table><thead><tr><th>Segment</th><th>Observation</th><th>Confidence</th><th>Source</th><th>Review</th></tr></thead>
            <tbody>{events.slice(0, 8).map(event => <tr key={event.id}><td><strong>{event.segment_id || '—'}</strong></td><td><span className="event-type">{event.event_type.replaceAll('_', ' ')}</span><small>{event.description}</small></td><td>{formatNumber(event.confidence * 100, 0)}%</td><td><span className="muted-source">{event.source}</span></td><td><StatusPill value={event.verified ? 'VERIFIED' : 'REVIEW'} /></td></tr>)}</tbody>
          </table>{!events.length && <div className="empty-state">No observations recorded yet.</div>}</div>
        </div>
      </div>
      <div className="risk-side-col">
        <div className="panel risk-focus-panel">
          <div className="panel-title"><div className="panel-title-left"><Gauge size={18} /><strong>Segment risk score</strong></div><select className="compact-select" value={selected?.id || ''} onChange={e => setSelectedId(e.target.value)}>{segments.map(s => <option key={s.id} value={s.id}>{s.id}</option>)}</select></div>
          {selected ? <><div className="risk-gauge-large"><RiskGauge score={selected.risk_score} /><div><StatusPill value={selected.risk_level} /><h3>{selected.id}</h3><p>Km {formatNumber(selected.km_start, 1)}–{formatNumber(selected.km_end, 1)}</p><small>Evidence confidence {selected.confidence}%</small></div></div><div className="thin-divider" /><div className="section-label">Risk factor contribution</div><FactorBars factors={selected.factors || []} /><div className="warning-note"><Info size={14} /> Priority score is not accident probability. Confidence is a separate evidence-quality measure.</div></> : <div className="empty-state">No segment selected.</div>}
        </div>
        <div className="panel segment-rank-panel">
          <div className="panel-title"><div className="panel-title-left"><Layers size={17} /><strong>Segment priority list</strong></div><select className="compact-select" value={riskFilter} onChange={e => setRiskFilter(e.target.value)}><option value="ALL">All bands</option><option value="HIGH">High</option><option value="MODERATE">Moderate</option><option value="SAFE">Safe</option></select></div>
          {filtered.map((segment, i) => <button className="rank-row" key={segment.id} onClick={() => setSelectedId(segment.id)}><span className="rank-index">{String(i + 1).padStart(2, '0')}</span><span className="rank-main"><strong>{segment.id}</strong><small>{segment.length_km} km · conf. {segment.confidence}%</small></span><span className="rank-score">{Math.round(segment.risk_score)}</span></button>)}
        </div>
      </div>
    </div>
  </>;
}

function Interventions({ interventions, reload, selected, toast }) {
  const [busyId, setBusyId] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const filtered = interventions.filter(i => filter === 'ALL' || i.status === filter);
  const total = filtered.reduce((sum, item) => sum + item.quantity * item.unit_cost_inr, 0);
  const changeItem = async (id, patch) => {
    setBusyId(id);
    try { await apiRequest(`/interventions/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }); await reload(); toast('Intervention plan updated in SQLite.'); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusyId(null); }
  };
  return <>
    <PageHeading icon={Wrench} title="Interventions" subtitle="Turn verified findings into costed proposals, then track approval, deployment and impact verification.">
      <span className="date-chip"><ShieldCheck size={15} /> Engineer approval workflow</span>
    </PageHeading>
    <DemoBanner label="COSTS ARE PRELIMINARY PLANNING ESTIMATES — NOT VENDOR QUOTATIONS" />
    <div className="intervention-summary-grid">
      <div className="panel intervention-intro"><div className="eyebrow">SELECTED PRIORITY</div><h2>{selected?.id || 'No segment selected'}</h2><p>Proposed treatments are evidence-linked and remain subject to site inspection, road-owning authority approval and applicable IRC guidance.</p><div className="workflow-steps"><span className="done"><CheckCircle2 size={16} /> Identify</span><i /><span className="current"><Wrench size={16} /> Design</span><i /><span><Building2 size={16} /> Deploy</span><i /><span><BadgeCheck size={16} /> Verify</span></div></div>
      <div className="panel cost-summary"><span className="eyebrow">VISIBLE PLAN TOTAL</span><strong>{formatINR(total)}</strong><small>Calculated from current quantities × editable unit planning costs.</small><div className="cost-summary-foot"><span>{filtered.length} plan items</span><span className="tiny-tag">INR · ESTIMATE</span></div></div>
    </div>
    <div className="panel intervention-table-panel">
      <div className="panel-title"><div className="panel-title-left"><ClipboardListIcon /><strong>Recommended interventions & BOQ draft</strong></div><select className="compact-select" value={filter} onChange={e => setFilter(e.target.value)}><option value="ALL">All statuses</option><option value="PROPOSED">Proposed</option><option value="AWAITING FIELD VERIFICATION">Awaiting field verification</option><option value="APPROVED">Approved</option><option value="DEPLOYED">Deployed</option><option value="REJECTED">Rejected</option></select></div>
      <div className="table-wrap"><table className="intervention-table"><thead><tr><th>Segment / treatment</th><th>Quantity</th><th>Unit estimate</th><th>Estimated total</th><th>Workflow status</th><th>Action</th></tr></thead><tbody>
        {filtered.map(item => <tr key={item.id}><td><strong>{item.title}</strong><small>{item.segment_id} · {item.category}</small><small className="table-note">{item.basis}</small></td><td><input className="table-input quantity-input" aria-label="Quantity" type="number" min="0" defaultValue={item.quantity} onBlur={e => { const next = Math.max(0, Number(e.target.value)); if (next !== item.quantity) changeItem(item.id, { quantity: next }); }} disabled={busyId === item.id} /></td><td><input className="table-input quantity-input" aria-label="Unit estimate in rupees" type="number" min="0" step="100" defaultValue={item.unit_cost_inr} onBlur={e => { const next = Math.max(0, Number(e.target.value)); if (next !== item.unit_cost_inr) changeItem(item.id, { unit_cost_inr: next }); }} disabled={busyId === item.id} /></td><td><strong>{formatINR(item.estimated_cost_inr)}</strong></td><td><StatusPill value={item.status} /></td><td><select className="action-select" value={item.status} onChange={e => changeItem(item.id, { status: e.target.value })} disabled={busyId === item.id}><option>PROPOSED</option><option>AWAITING FIELD VERIFICATION</option><option>APPROVED</option><option>DEPLOYED</option><option>REJECTED</option></select></td></tr>)}
      </tbody></table>{!filtered.length && <div className="empty-state">No intervention items in this status.</div>}</div>
    </div>
    <div className="two-col-bottom">
      <div className="panel impact-panel"><div className="panel-title"><div className="panel-title-left"><Activity size={17} /><strong>Impact verification</strong></div><span className="tiny-tag">NOT YET MEASURED</span></div><div className="impact-empty"><div className="impact-icon"><BarChart3 size={23} /></div><strong>No before / after field measurements yet</strong><p>Once an intervention is deployed, add equivalent-period speed, visibility and hazard observations. This page will compare measured indicators rather than assume a reduction.</p></div></div>
      <div className="panel standards-panel"><div className="panel-title"><div className="panel-title-left"><Shield size={17} /><strong>Engineering checks</strong></div></div><ul><li><Check size={15} /> Verify curve radius and sight distance in field.</li><li><Check size={15} /> Check applicable IRC signage guidance.</li><li><Check size={15} /> Use local Schedule of Rates and vendor quotations.</li><li><Check size={15} /> Record engineer approval before deployment.</li></ul></div>
    </div>
  </>;
}
function ClipboardListIcon() { return <FileSpreadsheet size={17} />; }

function Emergencies({ incidents, reload, selected, toast }) {
  const [busy, setBusy] = useState(false);
  const [sosSegment, setSosSegment] = useState(selected?.id || '');
  const [sosDetails, setSosDetails] = useState('Manual SOS workflow test — no real dispatch.');
  const updateStatus = async (id, status) => {
    try { await apiRequest(`/incidents/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }); await reload(); toast(`Incident marked ${status.toLowerCase()}.`); }
    catch (err) { toast(err.message, 'error'); }
  };
  const createSOS = async () => {
    setBusy(true);
    try {
      const event = await apiRequest('/incidents/sos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ segment_id: sosSegment || null, severity: 'HIGH', location_label: sosSegment ? `${sosSegment} · demo location not geocoded` : 'Location not provided', details: sosDetails }) });
      await reload(); toast(event.notice, 'warning');
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };
  const pending = incidents.filter(i => i.status === 'PENDING REVIEW').length;
  return <>
    <PageHeading icon={Siren} title="Emergencies" subtitle="Review incident candidates and test the SOS workflow. Human verification remains mandatory.">
      <span className="date-chip"><RadioDot /> Local incident queue</span>
    </PageHeading>
    <DemoBanner label="NO LIVE CCTV, POLICE, AMBULANCE OR EMERGENCY DISPATCH CONNECTION" />
    <div className="emergency-stats-grid"><StatCard icon={Siren} label="Incidents in prototype DB" value={incidents.length} tone="orange" /><StatCard icon={Clock3} label="Awaiting human review" value={pending} tone="red" /><StatCard icon={CheckCircle2} label="Verified / closed" value={incidents.filter(i => ['VERIFIED', 'CLOSED'].includes(i.status)).length} tone="green" /><StatCard icon={Wifi} label="External dispatch" value="Not connected" tone="slate" /></div>
    <div className="emergency-layout">
      <div className="panel incident-feed-panel"><div className="panel-title"><div className="panel-title-left"><Activity size={18} /><strong>Incident review queue</strong></div><span className="tiny-tag">{incidents.length} stored</span></div>
        {incidents.map(item => <div className="incident-card" key={item.id}><div className="incident-icon"><TriangleAlert size={19} /></div><div className="incident-main"><div className="incident-topline"><strong>{item.incident_type}</strong><StatusPill value={item.severity} /></div><p>{item.segment_id || 'Unassigned'} · {item.location_label}</p><small>{item.details}</small><div className="incident-meta"><span><Clock3 size={13} /> {shortTime(item.created_at)}</span><span>{item.source}</span></div></div><div className="incident-actions"><StatusPill value={item.status} /><select value={item.status} onChange={e => updateStatus(item.id, e.target.value)} aria-label="Incident review status"><option>PENDING REVIEW</option><option>VERIFIED</option><option>FALSE ALERT</option><option>CLOSED</option></select></div></div>)}
        {!incidents.length && <div className="empty-state">No incidents. The incident queue will populate from an authorised node integration or a local test SOS.</div>}
      </div>
      <div className="emergency-side-col">
        <div className="panel sos-panel"><div className="panel-title"><div className="panel-title-left"><Siren size={18} /><strong>Test manual SOS</strong></div><span className="tiny-tag">LOCAL ONLY</span></div><p className="muted-note">Create a test record to validate the review workflow. This does not call 112 or notify emergency services.</p><label className="field-label">Associated segment</label><select className="form-control" value={sosSegment} onChange={e => setSosSegment(e.target.value)}><option value="">No segment</option>{['SEG-024', 'SEG-021', 'SEG-029', 'SEG-015', 'SEG-018', 'SEG-032'].map(id => <option key={id}>{id}</option>)}</select><label className="field-label">Test details</label><textarea className="form-control" rows="3" value={sosDetails} onChange={e => setSosDetails(e.target.value)} /><button className="button button-danger full-width" onClick={createSOS} disabled={busy}><Siren size={16} /> {busy ? 'Creating test record…' : 'Create test SOS record'}</button></div>
        <div className="panel safety-panel"><div className="panel-title"><div className="panel-title-left"><ShieldCheck size={17} /><strong>Failsafe design</strong></div></div><div className="safety-row"><CheckCircle2 size={16} /><span>Manual input works independently of camera AI.</span></div><div className="safety-row"><CheckCircle2 size={16} /><span>Queue events locally when connectivity is unavailable.</span></div><div className="safety-row"><Info size={16} /><span>Production dispatch requires verified GPS, authorised contacts and an approved integration.</span></div></div>
      </div>
    </div>
  </>;
}
function RadioDot() { return <span className="radio-dot-icon"><span /></span>; }

function Reports({ overview, segments, events, interventions, incidents, toast }) {
  const totalCost = interventions.reduce((sum, item) => sum + item.estimated_cost_inr, 0);
  const exportCsv = async () => {
    try {
      const response = await fetch(`${API}/reports/export.csv`);
      if (!response.ok) throw new Error('Could not export CSV.');
      const blob = await response.blob(); const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'civiq-guard-segments.csv'; a.click(); URL.revokeObjectURL(url); toast('CSV report downloaded.');
    } catch (err) { toast(err.message, 'error'); }
  };
  return <>
    <PageHeading icon={FileText} title="Reports" subtitle="Operational summary, segment priority, intervention planning and traceable source status.">
      <button className="button button-primary" onClick={() => window.print()}><Download size={15} /> Print / Save PDF</button>
    </PageHeading>
    <DemoBanner label="REPORT REFLECTS CURRENT LOCAL DATABASE — DEMO FIXTURES ARE IDENTIFIED" />
    <div className="report-filter-row"><div className="date-chip"><CalendarDays size={15} /> Generated from current local records</div><div className="report-actions"><button className="button button-soft" onClick={exportCsv}><FileSpreadsheet size={15} /> Export segment CSV</button></div></div>
    <div className="report-kpis"><StatCard icon={TriangleAlert} label="High-priority segments" value={overview?.high_risk_segments ?? '—'} tone="red" /><StatCard icon={TrafficCone} label="Moderate-priority segments" value={overview?.moderate_risk_segments ?? '—'} tone="amber" /><StatCard icon={ShieldCheck} label="Safe sample segments" value={overview?.safe_segments ?? '—'} tone="green" /><StatCard icon={Siren} label="Incident records" value={overview?.incidents_total ?? '—'} tone="orange" /></div>
    <div className="reports-layout">
      <div className="panel report-table-panel"><div className="panel-title"><div className="panel-title-left"><Route size={17} /><strong>Road segment status</strong></div><span className="tiny-tag">{segments.length} records</span></div><div className="table-wrap"><table><thead><tr><th>Segment</th><th>Length</th><th>Priority</th><th>Confidence</th><th>Band</th><th>Source</th></tr></thead><tbody>{segments.map(s => <tr key={s.id}><td><strong>{s.id}</strong><small>{s.road}</small></td><td>{s.length_km} km</td><td><strong>{Math.round(s.risk_score)}/100</strong></td><td>{s.confidence}%</td><td><StatusPill value={s.risk_level} /></td><td><span className="muted-source">{s.source}</span></td></tr>)}</tbody></table></div></div>
      <div className="report-side-col"><div className="panel report-summary-panel"><div className="panel-title"><div className="panel-title-left"><FileText size={17} /><strong>Report summary</strong></div></div><div className="summary-line"><span>Stored observations</span><b>{events.length}</b></div><div className="summary-line"><span>Intervention plan items</span><b>{interventions.length}</b></div><div className="summary-line"><span>Preliminary plan cost</span><b>{formatINR(totalCost)}</b></div><div className="summary-line"><span>Incident records</span><b>{incidents.length}</b></div><div className="warning-note"><Info size={14} /> Costs are preliminary planning values. Not procurement quotations.</div></div><div className="panel source-integrity-panel"><div className="panel-title"><div className="panel-title-left"><BadgeCheck size={17} /><strong>Data integrity notes</strong></div></div><ul><li>Demo fixtures remain labelled.</li><li>Uploaded clip metrics retain the source file and result.</li><li>Risk score and evidence confidence are separate.</li><li>GeoJSON curve findings require field survey.</li><li>Impact is not claimed until measured before / after.</li></ul></div></div>
    </div>
  </>;
}

function App() {
  const [page, setPage] = useState('road');
  const [health, setHealth] = useState(null);
  const [overview, setOverview] = useState(null);
  const [segments, setSegments] = useState([]);
  const [selectedId, setSelectedId] = useState('SEG-024');
  const [events, setEvents] = useState([]);
  const [audits, setAudits] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [interventions, setInterventions] = useState([]);
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState(null);
  const [apiError, setApiError] = useState('');
  const [toastState, setToastState] = useState(null);
  const [geometryResult, setGeometryResult] = useState(null);
  const [geometryGeoJSON, setGeometryGeoJSON] = useState(null);
  const selected = useMemo(() => segments.find(s => s.id === selectedId) || segments[0] || null, [segments, selectedId]);

  const toast = useCallback((message, type = 'success') => {
    setToastState({ message, type });
    window.clearTimeout(window.__civiqToastTimer);
    window.__civiqToastTimer = window.setTimeout(() => setToastState(null), 4500);
  }, []);

  const reloadAudits = useCallback(async () => {
    const payload = await apiRequest('/audits'); setAudits(payload.items || []);
  }, []);
  const reloadIncidents = useCallback(async () => {
    const payload = await apiRequest('/incidents'); setIncidents(payload.items || []);
  }, []);
  const reloadInterventions = useCallback(async () => {
    const payload = await apiRequest('/interventions'); setInterventions(payload.items || []);
  }, []);

  const refreshAll = useCallback(async (quiet = false) => {
    if (!quiet) setSyncing(true);
    try {
      const [h, o, s, e, a, i, p] = await Promise.all([
        apiRequest('/health'), apiRequest('/overview'), apiRequest('/segments'), apiRequest('/events?limit=100'),
        apiRequest('/audits'), apiRequest('/incidents'), apiRequest('/interventions')
      ]);
      setHealth(h); setOverview(o); setSegments(s.items || []); setEvents(e.items || []); setAudits(a.items || []); setIncidents(i.items || []); setInterventions(p.items || []);
      setRefreshedAt(new Date().toISOString()); setApiError('');
      if (s.items?.length && !s.items.some(item => item.id === selectedId)) setSelectedId(s.items[0].id);
    } catch (error) {
      setApiError(error.message || 'Cannot connect to the local API.'); setHealth({ status: 'offline' });
    } finally { if (!quiet) setSyncing(false); }
  }, [selectedId]);

  useEffect(() => { refreshAll(); const interval = window.setInterval(() => refreshAll(true), 10000); return () => window.clearInterval(interval); }, [refreshAll]);

  const handleGeoJSON = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const result = await apiRequest('/geometry/screen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed) });
      setGeometryResult(result); setGeometryGeoJSON(parsed); toast(`GeoJSON screened: ${result.candidate_count} candidate curve(s).`);
    } catch (error) { toast(error.message || 'Could not read GeoJSON.', 'error'); }
    event.target.value = '';
  };

  return <div className="app-shell">
    <Header page={page} setPage={setPage} health={health} syncing={syncing} refreshedAt={refreshedAt} onRefresh={() => refreshAll()} />
    <main className="main-content">
      {apiError && <div className="api-error"><Wifi size={16} /><div><strong>Local backend is not reachable.</strong><span>{apiError} · Start FastAPI on 127.0.0.1:8000 to load stored data.</span></div><button onClick={() => refreshAll()} className="button button-soft">Retry</button></div>}
      {page === 'road' && <RoadIntelligence segments={segments} selected={selected} setSelectedId={setSelectedId} overview={overview} search={search} setSearch={setSearch} geometryResult={geometryResult} geometryGeoJSON={geometryGeoJSON} onGeoJSON={handleGeoJSON} onOpenInvestigation={() => setPage('risk')} onRefresh={() => refreshAll()} />}
      {page === 'risk' && <RiskAnalysis segments={segments} selected={selected} setSelectedId={setSelectedId} audits={audits} reloadAudits={reloadAudits} events={events} toast={toast} yoloAvailable={!!health?.yolo_available} />}
      {page === 'interventions' && <Interventions interventions={interventions} reload={reloadInterventions} selected={selected} toast={toast} />}
      {page === 'emergencies' && <Emergencies incidents={incidents} reload={reloadIncidents} selected={selected} toast={toast} />}
      {page === 'reports' && <Reports overview={overview} segments={segments} events={events} interventions={interventions} incidents={incidents} toast={toast} />}
      <footer className="app-footer"><span>© CIVIQ GUARD · Proof of concept</span><span>Local API polling every 10 seconds · Last sync {refreshedAt ? shortTime(refreshedAt) : '—'}</span><span>Scan Wide. Deploy Narrow.</span></footer>
    </main>
    {toastState && <div className={cls('toast-message', toastState.type)}><span>{toastState.type === 'error' ? <X size={17} /> : toastState.type === 'warning' ? <Info size={17} /> : <CheckCircle2 size={17} />}</span><p>{toastState.message}</p><button onClick={() => setToastState(null)}><X size={15} /></button></div>}
  </div>;
}

export default App;
