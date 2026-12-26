import { Fragment, useEffect, useMemo, useState } from 'react'
import { MapContainer, Marker, Polyline, Popup, GeoJSON, useMap, CircleMarker } from 'react-leaflet'
import { divIcon, latLngBounds, type LatLngTuple } from 'leaflet'
import { ArrowRight, LocateFixed, Upload, Plus, Minus, MapPin } from 'lucide-react'
import raw from './context.geojson?raw'
import { FitGeoBounds, CurveCandidateMarkers, getGeoJSONLineSets } from './Geometry'
import { Card, Badge, Button, Empty } from './ui'
import { type Workspace, type Segment, levelColor, shortID } from './domain'
import { Evidence } from './Risk'

const context = JSON.parse(raw) as GeoJSON.FeatureCollection
const lines = (s: Segment): LatLngTuple[] => s.coordinates.map(([x, y]) => [y, x])
const centre = (s: Segment) => lines(s)[Math.floor(s.coordinates.length / 2)]

function Controls({ bounds }: { bounds: ReturnType<typeof latLngBounds> }) {
  const map = useMap()
  const reset = () => map.fitBounds(bounds, { padding: [36, 40], maxZoom: 16, animate: false })
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      map.invalidateSize()
      reset()
    })
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map, bounds])
  return (
    <div className="controls">
      <button aria-label="Zoom in" onClick={() => map.zoomIn(1, { animate: false })}>
        <Plus />
      </button>
      <button aria-label="Zoom out" onClick={() => map.zoomOut(1, { animate: false })}>
        <Minus />
      </button>
      <button aria-label="Fit corridor" onClick={reset}>
        <LocateFixed />
      </button>
    </div>
  )
}

export function RoadMap({
  data: d,
  select,
  selected,
  gps = false,
  layer = 'Priority',
  start = '',
  end = '',
}: {
  data: Workspace['data']
  select: (s: Segment) => void
  selected?: Segment
  gps?: boolean
  layer?: string
  start?: string
  end?: string
}) {
  const extent = d.segments.map((s) => s.id).join(',')
  const bounds = useMemo(() => latLngBounds(d.segments.flatMap(lines)), [d.active, extent])
  const dateMatch = (at: string) =>
    (!start || at.slice(0, 10) >= start) && (!end || at.slice(0, 10) <= end)
  const segmentIds = new Set(d.segments.map((s) => s.id))
  const points = d.observations.filter((o) => segmentIds.has(o.segment_id) && dateMatch(o.observed_at))
  if (!bounds.isValid()) return <Empty>No segment geometry available.</Empty>
  return (
    <div className="map">
      <MapContainer
        bounds={bounds}
        zoomSnap={0.1}
        zoomControl={false}
        scrollWheelZoom={false}
        attributionControl={false}
        maxBounds={bounds.pad(1)}
        minZoom={10}
        maxZoom={18}
      >
        <GeoJSON
          data={context}
          interactive={false}
          style={(feature) => {
            const layer = feature?.properties.layer
            return {
              color: layer === 'canal' ? '#a5cdda' : layer === 'links' ? '#d3cebd' : '#fff',
              weight: layer === 'canal' ? 12 : layer === 'links' ? 5 : 1.8,
            }
          }}
        />
        <GeoJSON
          data={context}
          interactive={false}
          filter={(f) => f.properties.layer === 'links'}
          style={{ color: '#fff', weight: 3.5 }}
        />
        {d.segments.map((s) => {
          const color = levelColor(s.risk_level)
          const deployed = d.devices.some((n) => n.segment_id === s.id && n.mode === 'Feedback')
          const risk = d.risks.find((r) => r.segment_id === s.id)
          const nodeIds = new Set(d.devices.filter((n) => n.segment_id === s.id).map((n) => n.id))
          const windowIds = new Set(
            d.telemetry
              .filter((t) => nodeIds.has(t.device_id) && dateMatch(t.observed_at))
              .map((t) => t.id),
          )
          const byLayer: Record<string, number> = {
            Conflicts: d.events.filter(
              (e) =>
                e.segment_id === s.id &&
                dateMatch(e.observed_at) &&
                e.event_type.toLowerCase().includes('conflict'),
            ).length,
            Visibility: d.events.filter(
              (e) =>
                e.segment_id === s.id &&
                dateMatch(e.observed_at) &&
                e.event_type.toLowerCase().includes('visibility'),
            ).length,
            Curves:
              risk?.curve_screen.candidate_count ??
              Number(
                (d.assessment_history.find((r) => r.segment_id === s.id)?.dimensions.curves ?? 0) >= 90,
              ),
            Radar:
              d.speeds.filter((r) => windowIds.has(r.telemetry_id)).length +
              d.gateway_readings.filter(
                (r) =>
                  nodeIds.has(r.device_id) &&
                  dateMatch(r.timestamp) &&
                  r.source === 'LIVE_HARDWARE' &&
                  r.readings.radar_speed_kmh !== undefined,
              ).length,
            Interventions: d.plans.filter((p) => p.segment_id === s.id).length,
          }
          const label =
            layer === 'Nodes'
              ? deployed
                ? 'F'
                : d.devices.some((n) => n.segment_id === s.id)
                  ? 'S'
                  : '–'
              : layer === 'Coverage'
                ? points.filter((o) => o.segment_id === s.id).length +
                  d.frames.filter((f) => f.segment_id === s.id && dateMatch(f.timestamp)).length
                : (byLayer[layer] ?? (s.risk_level === 'UNASSESSED' ? '—' : Math.round(s.risk_score)))
          const tone =
            layer === 'Coverage'
              ? '#21677a'
              : layer === 'Nodes'
                ? deployed
                  ? '#148674'
                  : '#59636a'
                : color
          return (
            <Fragment key={s.id}>
              <Polyline
                positions={lines(s)}
                pathOptions={{ weight: 10, color: '#ffffff', opacity: 0.94 }}
                interactive={false}
              />
              <Polyline
                positions={lines(s)}
                pathOptions={{ weight: selected?.id === s.id ? 9 : 5, color: tone, opacity: 1 }}
                eventHandlers={{ click: () => select(s) }}
              />
              <Marker
                title={s.road}
                alt={s.road}
                position={centre(s)}
                eventHandlers={{ click: () => select(s) }}
                icon={divIcon({
                  className: 'pin' + (selected?.id === s.id ? ' pinSelected' : ''),
                  iconSize: [34, 34],
                  html: '<span style="background:' + tone + '">' + label + '</span>',
                })}
              />
            </Fragment>
          )
        })}
        {layer === 'Interventions' &&
          d.segments.map((road) => {
            const plans = d.plans.filter((plan) => plan.segment_id === road.id)
            if (!plans.length) return null
            return (
              <CircleMarker
                key={road.id}
                center={lines(road)[0]}
                radius={7}
                pathOptions={{ color: 'white', fillColor: '#62517d', fillOpacity: 1, weight: 2 }}
              >
                <Popup>
                  <strong>{road.road}</strong>
                  {plans.map((plan) => (
                    <p key={plan.id}>
                      {plan.title} · {plan.status}
                    </p>
                  ))}
                  <a href="#plans">Open Intervention Planner</a>
                </Popup>
              </CircleMarker>
            )
          })}
        {layer === 'Nodes' &&
          d.devices
            .filter((n) => segmentIds.has(n.segment_id))
            .map((n) => {
              const road = d.segments.find((s) => s.id === n.segment_id)!
              const point: LatLngTuple =
                n.latitude === null || n.longitude === null ? centre(road) : [n.latitude, n.longitude]
              return (
                <CircleMarker
                  key={n.id}
                  center={point}
                  radius={7}
                  pathOptions={{ color: '#fff', fillColor: '#175e88', fillOpacity: 1 }}
                >
                  <Popup>
                    <strong>{n.name || n.code}</strong>
                    <br />
                    {n.mode} · {n.installation}
                    <br />
                    <Badge>{n.source}</Badge>
                  </Popup>
                </CircleMarker>
              )
            })}
        {gps &&
          [...new Set(d.gps_points.map((p) => p.audit_id))].map((id) => {
            const track = d.gps_points
              .filter((p) => p.audit_id === id && dateMatch(p.timestamp))
              .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
            return (
              track.length > 1 && (
                <Polyline
                  key={id}
                  positions={track.map((p) => [p.latitude, p.longitude])}
                  pathOptions={{ dashArray: '6 5', color: '#255e89', weight: 4 }}
                >
                  <Popup>
                    GPS trace · Audit {id} · {track[0].source}
                  </Popup>
                </Polyline>
              )
            )
          })}
        {gps &&
          points.map((o) => (
            <CircleMarker
              key={o.id}
              center={[o.latitude, o.longitude]}
              radius={4}
              pathOptions={{ color: '#fff', fillColor: '#252e33', fillOpacity: 1 }}
            >
              <Popup>
                {o.observed_at.replace('T', ' ')} · {o.light}
                <br />
                {o.source}
              </Popup>
            </CircleMarker>
          ))}
        <Controls bounds={bounds} />
      </MapContainer>
      <div className="mapNote">
        <MapPin size={14} /> Offline road network
      </div>
      <div className="mapLegend">
        {layer === 'Priority' ? (
          <>
            {['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNASSESSED'].map((level) => (
              <span className="mapLegendItem" key={level}>
                <i style={{ background: levelColor(level) }} />
                {level[0] + level.slice(1).toLowerCase()}
              </span>
            ))}
          </>
        ) : layer === 'Coverage' ? (
          'Fleet passes'
        ) : layer === 'Nodes' ? (
          'F · feedback / S · survey / – · no node'
        ) : (
          layer + ' per segment'
        )}
      </div>
    </div>
  )
}

function Imported({ data: d }: Pick<Workspace, 'data'>) {
  const [index, choose] = useState(0)
  const row = d.screens[index] ?? d.screens[0]
  const bounds = useMemo(() => {
    if (!row) return
    const coords = getGeoJSONLineSets(row.geojson).flatMap((l) => l.coordinates)
    if (coords.length) return latLngBounds(coords.map(([x, y]: number[]) => [y, x] as LatLngTuple))
  }, [row])
  if (!row) return <Empty>Import a GeoJSON LineString or MultiLineString to screen bends.</Empty>
  return (
    <div className="stack">
      <div className="flex">
        <select aria-label="Screening history" value={index} onChange={(e) => choose(+e.target.value)}>
          {d.screens.map((item, i) => (
            <option key={item.id} value={i}>
              Screen {item.id} · {item.result.candidate_count} candidates
            </option>
          ))}
        </select>
        <Badge>{row.source}</Badge>
      </div>
      {bounds && (
        <div className="map">
          <MapContainer key={row.id} bounds={bounds} attributionControl={false}>
            <GeoJSON data={row.geojson} style={{ color: '#148674' }} />
            <FitGeoBounds bounds={bounds} />
            <CurveCandidateMarkers geojson={row.geojson} candidates={row.result.candidates} />
          </MapContainer>
        </div>
      )}
      <p>{row.result.notice}</p>
      {row.result.candidates.slice(0, 8).map((c, i) => (
        <div key={i} className="line flex">
          {c.classification} · Point {c.point_index}
          <strong>≈ {c.estimated_radius_m} m</strong>
        </div>
      ))}
    </div>
  )
}

export function Geography({ data: d, mutate, session }: Workspace) {
  const [id, setId] = useState(new URLSearchParams(location.hash.split('?')[1]).get('segment') || '')
  useEffect(() => {
    const searchRoad = () => {
      const id = new URLSearchParams(location.hash.split('?')[1]).get('segment')
      if (id) setId(id)
    }
    window.addEventListener('hashchange', searchRoad)
    return () => window.removeEventListener('hashchange', searchRoad)
  }, [])
  const [source, setSource] = useState('')
  const [corridor, setCorridor] = useState('')
  const [category, setCategory] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [layer, setLayer] = useState('Priority')
  const [gps, setGPS] = useState(
    () => new URLSearchParams(location.hash.split('?')[1]).get('gps') === '1',
  )
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const rows = d.segments.filter(
    (s) =>
      (!source || s.source === source) &&
      (!corridor || s.corridor === corridor) &&
      (!category || s.category === category) &&
      (s.road + s.id).toLowerCase().includes(search.trim().toLowerCase()),
  )
  const selected = rows.find((s) => s.id === id) ?? rows[0]
  return (
    <div className="stack">
      <Card title="Map filters">
        <div className="row">
          <label>
            Source
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">All geometry</option>
              <option>SIMULATED_TELEMETRY</option>
              <option>OPEN_MAP_REFERENCE</option>
            </select>
          </label>
          <label>
            Corridor
            <select value={corridor} onChange={(e) => setCorridor(e.target.value)}>
              <option value="">All corridors</option>
              {[...new Set(d.segments.map((s) => s.corridor))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All roads</option>
              {[...new Set(d.segments.map((s) => s.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Observations from
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Through
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
      </Card>
      <div className="split">
        <div className="stack">
          <Card
            title="Network layers"
            action={
              <select aria-label="Map layer" value={layer} onChange={(e) => setLayer(e.target.value)}>
                <option>Priority</option>
                <option>Coverage</option>
                <option>Nodes</option>
                <option>Conflicts</option>
                <option>Visibility</option>
                <option>Curves</option>
                <option>Radar</option>
                <option>Interventions</option>
              </select>
            }
            style="mapCard large"
          >
            <RoadMap
              data={{ ...d, segments: rows }}
              selected={selected}
              select={(s) => setId(s.id)}
              layer={layer}
              gps={gps}
              start={start}
              end={end}
            />
            <label className="row pad">
              <input type="checkbox" checked={gps} onChange={(e) => setGPS(e.target.checked)} /> GPS
              observation points · repeated passes overlap
            </label>
          </Card>
          <Card title="Explore segments">
            <input
              type="search"
              placeholder="Search by segment or road"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {rows.map((s) => (
              <button className="line flex" key={s.id} onClick={() => setId(s.id)}>
                {s.road} · {shortID(s.id)} <ArrowRight />
              </button>
            ))}
            {!rows.length && <Empty>No matching roads.</Empty>}
          </Card>
        </div>
        {selected ? (
          <Card title={selected.road}>
            <Evidence data={d} segment={selected} />
          </Card>
        ) : (
          <Empty>No matching segments.</Empty>
        )}
      </div>
      {!session.demo && (
        <Card title="Register reference corridor">
          <form
            className="auditGrid"
            onSubmit={async (e) => {
              e.preventDefault()
              const fields = new FormData(e.currentTarget)
              const file = fields.get('geometry') as File
              try {
                if (file.size > 5000000) throw Error('Choose a GeoJSON file under 5 MB.')
                await mutate('/geometry/roads', {
                  corridor: fields.get('corridor'),
                  category: fields.get('category'),
                  attribution: fields.get('attribution'),
                  geometry: JSON.parse(await file.text()),
                })
              } catch (err) {
                setError((err as Error).message)
              }
            }}
          >
            <label>
              Corridor
              <input required name="corridor" minLength={2} maxLength={100} />
            </label>
            <label>
              Road category
              <input required name="category" minLength={2} maxLength={50} />
            </label>
            <label>
              Source attribution
              <input
                required
                name="attribution"
                minLength={3}
                maxLength={180}
                placeholder="Publisher and edition"
              />
            </label>
            <label>
              Reference road lines
              <input type="file" name="geometry" accept=".geojson,.json" required />
            </label>
            <Button>Register reference roads</Button>
          </form>
        </Card>
      )}
      <Card
        title="Screen local geometry"
        action={
          <label className="btn">
            <Upload /> Import GeoJSON
            <input
              className="sr"
              type="file"
              accept=".json,.geojson"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                e.target.value = ''
                setError('')
                try {
                  if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file under 5 MB.')
                  await mutate('/geometry/screen', JSON.parse(await file.text()))
                } catch (err) {
                  setError((err as Error).message)
                }
              }}
            />
          </label>
        }
      >
        <p>
          Import open reference road lines for a separate field-survey screen. The simulation uses its
          bundled geometry for ranking.
        </p>
        {error && <p role="alert">{error}</p>}
        <Imported key={d.screens.length} data={d} />
      </Card>
    </div>
  )
}
