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
      <button aria-label="Zoom in" onClick={() => map.zoomIn()}>
        <Plus />
      </button>
      <button aria-label="Zoom out" onClick={() => map.zoomOut()}>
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
}: {
  data: Workspace['data']
  select: (s: Segment) => void
  selected?: Segment
  gps?: boolean
  layer?: string
}) {
  const bounds = useMemo(() => latLngBounds(d.segments.flatMap(lines)), [d.active])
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
          const risk = d.risks.find((r) => r.segment_id === s.id)!
          const label =
            layer === 'Nodes'
              ? deployed
                ? 'ON'
                : d.devices.some((n) => n.segment_id === s.id)
                  ? 'S'
                  : '–'
              : layer === 'Coverage'
                ? risk.passes
                : Math.round(s.risk_score)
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
                  className: 'pin',
                  iconSize: [32, 32],
                  html: '<span style="background:' + tone + '">' + label + '</span>',
                })}
              />
            </Fragment>
          )
        })}
        {gps &&
          d.observations.map((o) => (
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
        <MapPin size={14} /> Illustrative network
      </div>
      <div className="mapLegend">
        {layer === 'Priority' ? (
          <>
            <span>High</span>
            <span>Moderate</span>
            <span>Low</span>
          </>
        ) : layer === 'Coverage' ? (
          'Fleet passes'
        ) : (
          'ON · feedback / S · survey / – · no node'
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

export function Geography({ data: d, mutate }: Workspace) {
  const [id, setId] = useState('')
  const [layer, setLayer] = useState('Priority')
  const [gps, setGPS] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const selected = d.segments.find((s) => s.id === id) || d.segments[0]
  const rows = d.segments.filter((s) =>
    (s.road + s.id).toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <div className="stack">
      <div className="split">
        <div className="stack">
          <Card
            title="Network layers"
            action={
              <select aria-label="Map layer" value={layer} onChange={(e) => setLayer(e.target.value)}>
                <option>Priority</option>
                <option>Coverage</option>
                <option>Nodes</option>
              </select>
            }
            style="mapCard large"
          >
            <RoadMap data={d} selected={selected} select={(s) => setId(s.id)} layer={layer} gps={gps} />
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
        <Card title={selected.road}>
          <Evidence data={d} segment={selected} />
        </Card>
      </div>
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
