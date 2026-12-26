import { useState } from 'react'
import { Badge, Bar, Button, Card, Empty, Table } from './ui'
import { mean, type Workspace } from './domain'

export function speedRows(data: Workspace['data']) {
  const links = new Map(data.telemetry.map((t) => [t.id, t]))
  const nodes = new Map(data.devices.map((d) => [d.id, d]))
  const history = data.speeds.flatMap((r) => {
    const t = links.get(r.telemetry_id)
    const d = t && nodes.get(t.device_id)
    return t && d
      ? [
          {
            id: 'S' + r.id,
            segment: d.segment_id,
            speed: r.speed_kmh,
            source: r.source,
            at: t.observed_at,
            threshold: d.threshold,
            state: r.warning ? 'Warning' : 'Recorded',
          },
        ]
      : []
  })
  const live = data.gateway_readings.flatMap((r) => {
    const d = nodes.get(r.device_id)
    const speed = r.readings.radar_speed_kmh
    return d && r.source === 'LIVE_HARDWARE' && typeof speed === 'number'
      ? [
          {
            id: 'G' + r.id,
            segment: d.segment_id,
            speed,
            source: r.source,
            at: r.timestamp,
            threshold: r.readings.threshold_kmh ?? d.threshold,
            state: r.warning_state,
          },
        ]
      : []
  })
  return [...history, ...live].sort((a, b) => b.at.localeCompare(a.at))
}

export function Speed({ data, mutate }: Workspace) {
  const [source, filter] = useState('SIMULATED_TELEMETRY')
  const [segment, select] = useState('')
  const [from, start] = useState('')
  const [to, end] = useState('')
  const rows = speedRows(data).filter(
    (r) =>
      r.source === source &&
      (!segment || segment === r.segment) &&
      (!from || r.at.slice(0, 10) >= from) &&
      (!to || r.at.slice(0, 10) <= to),
  )
  const values = rows.map((r) => r.speed).sort((a, b) => a - b)
  const days = new Map<string, number[]>()
  for (const row of rows) {
    const key = row.at.slice(0, 10)
    const list = days.get(key) || []
    list.push(row.speed)
    days.set(key, list)
  }
  const size = values.length
  const limit = data.segments.find((s) => s.id === segment)?.threshold
  const middle = Math.floor(size / 2)
  const median = size % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2
  const bins = [0, 20, 40, 60, 80, 100, 120].map(
    (lo, i) => values.filter((v) => v >= lo && (i === 6 || v < lo + 20)).length,
  )
  return (
    <div className="stack">
      <Card title="Radar speed statistics" action={<Badge>{source}</Badge>}>
        <div className="row">
          <label>
            Source
            <select value={source} onChange={(e) => filter(e.target.value)}>
              <option value="SIMULATED_TELEMETRY">Simulated telemetry</option>
              <option value="LIVE_HARDWARE">Live hardware</option>
            </select>
          </label>
          <label>
            Road segment
            <select value={segment} onChange={(e) => select(e.target.value)}>
              <option value="">All roads</option>
              {data.segments.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.road}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} onChange={(e) => start(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(e) => end(e.target.value)} />
          </label>
        </div>
        {size ? (
          <div className="figures">
            {[
              ['Observations', size],
              ['Mean km/h', mean(values).toFixed(1)],
              ['Median km/h', median.toFixed(1)],
              ['P85 km/h', size >= 20 ? values[Math.ceil(0.85 * size) - 1] : 'Requires 20 samples'],
              ['Maximum km/h', values.at(-1)],
              ['Above threshold', rows.filter((r) => r.speed > (limit ?? r.threshold)).length],
            ].map(([label, value]) => (
              <div key={label}>
                <p>{label}</p>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No radar samples match these filters.</Empty>
        )}
        {segment && (
          <form
            key={segment}
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              void mutate(
                '/risk/' + segment + '/threshold?value=' + new FormData(e.currentTarget).get('limit'),
                undefined,
                'PATCH',
              )
            }}
          >
            <label>
              Screening threshold · km/h
              <input name="limit" type="number" min={10} max={150} defaultValue={limit} required />
            </label>
            <Button>Save threshold</Button>
            <p>
              Operational screening threshold. A legal speed limit requires separate authority
              verification.
            </p>
          </form>
        )}
      </Card>
      {size > 0 && (
        <Card title="Speed distribution · observations">
          {bins.map((n, i) => (
            <Bar
              key={i}
              label={i === 6 ? '120+ km/h' : i * 20 + '–' + (i * 20 + 19) + ' km/h'}
              value={n}
              max={size}
            />
          ))}
        </Card>
      )}
      {days.size > 0 && (
        <Card title="Daily radar coverage" action={<Badge>{source}</Badge>}>
          <Table headers={['Observation date', 'Samples', 'Mean km/h', 'P85 km/h']}>
            {[...days].map(([day, values]) => {
              const sorted = [...values].sort((a, b) => a - b)
              return (
                <tr key={day}>
                  <td>{day}</td>
                  <td>{values.length}</td>
                  <td>{mean(values).toFixed(1)}</td>
                  <td>
                    {values.length >= 20
                      ? sorted[Math.ceil(0.85 * values.length) - 1]
                      : 'Requires 20 samples'}
                  </td>
                </tr>
              )
            })}
          </Table>
        </Card>
      )}
      <Card title="Radar readings" action={<a href="#impact">Compare before and after</a>}>
        <Table headers={['Road', 'Time', 'Speed', 'Threshold', 'Warning state', 'Source']}>
          {rows.slice(0, 60).map((r) => (
            <tr key={r.id}>
              <td>{data.segments.find((s) => s.id === r.segment)?.road}</td>
              <td>{r.at.slice(0, 19).replace('T', ' ')}</td>
              <td>{r.speed} km/h</td>
              <td>{r.threshold} km/h</td>
              <td>{r.state}</td>
              <td>{r.source}</td>
            </tr>
          ))}
        </Table>
        {!size && <Empty>Choose a source, date range or segment with observations.</Empty>}
      </Card>
    </div>
  )
}
