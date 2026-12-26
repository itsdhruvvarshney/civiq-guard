import { useState } from 'react'
import type { Workspace } from './domain'
import { auditTitle, count, total } from './domain'
import { Badge, Bar, Card, Empty, Table } from './ui'
import { speedRows } from './Speed'
import { deviceStatus } from './Edge'

export function CommandMetrics({ data }: Workspace) {
  const [source, setSource] = useState('SIMULATED_TELEMETRY')
  const [corridor, setCorridor] = useState('')
  const [category, setCategory] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const segments = data.segments.filter(
    (s) =>
      (!corridor || s.corridor === corridor) &&
      (!category || s.category === category) &&
      (source === 'SIMULATED_TELEMETRY' ? s.source === source : s.source === 'OPEN_MAP_REFERENCE'),
  )
  const ids = new Set(segments.map((s) => s.id))
  const inPeriod = (time: string) =>
    (!from || time.slice(0, 10) >= from) && (!to || time.slice(0, 10) <= to)
  const passes = data.observations.filter(
    (o) => ids.has(o.segment_id) && inPeriod(o.observed_at) && o.source === source,
  )
  const frames = data.frames.filter(
    (f) =>
      f.segment_id && ids.has(f.segment_id) && inPeriod(f.timestamp) && source === 'VIDEO_INFERENCE',
  )
  const events = data.events.filter(
    (e) => e.segment_id && ids.has(e.segment_id) && e.source === source && inPeriod(e.observed_at),
  )
  const speeds = speedRows(data).filter(
    (r) => ids.has(r.segment) && r.source === source && inPeriod(r.at),
  )
  const devices = data.devices.filter((d) => ids.has(d.segment_id))
  const plans = data.plans.filter((p) => ids.has(p.segment_id))
  const audited = new Set([...passes.map((p) => p.audit_id), ...frames.map((f) => f.audit_id)])
  const scanned = new Set([...passes.map((p) => p.segment_id), ...frames.map((f) => f.segment_id)])
  const usages = new Map<string, number>()
  for (const p of passes)
    for (const [key, value] of Object.entries(p.classes)) usages.set(key, (usages.get(key) || 0) + value)
  for (const f of frames) for (const t of f.tracks) usages.set(t.label, (usages.get(t.label) || 0) + 1)
  const exposure = total([...usages.values()])
  const completed = plans.filter((p) => ['DEPLOYED', 'COMPLETED'].includes(p.status)).length
  const metrics = [
    [
      'Kilometres scanned',
      total(segments.filter((s) => scanned.has(s.id)).map((s) => s.length_km)).toFixed(1) + ' km',
    ],
    ['Segments assessed', segments.filter((s) => s.risk_level !== 'UNASSESSED').length],
    [
      'High or critical risk',
      segments.filter((s) => ['HIGH', 'CRITICAL'].includes(s.risk_level)).length,
    ],
    [
      'Audits completed',
      data.audits.filter(
        (a) => audited.has(a.id) && ['COMPLETED', 'ANALYSED', 'SIMULATED'].includes(a.status),
      ).length,
    ],
    ['Road-user observations', count(exposure)],
    [
      'Conflict candidates',
      events.filter((e) => e.event_type.toLowerCase().includes('conflict')).length,
    ],
    [
      'Nodes online',
      devices.filter((d) => deviceStatus(d) === 'Online' || d.state === 'Running').length,
    ],
    ['Radar readings', count(speeds.length)],
    [
      'Field inspections pending',
      plans.filter((p) => p.status === 'AWAITING FIELD VERIFICATION').length,
    ],
    ['Intervention completion', plans.length ? Math.round((100 * completed) / plans.length) + '%' : '—'],
  ]
  const days = [
    ...new Set([
      ...passes.map((p) => p.observed_at.slice(0, 10)),
      ...frames.map((f) => f.timestamp.slice(0, 10)),
    ]),
  ].sort()
  return (
    <div className="stack">
      <Card title="Operational picture" action={<Badge>{source}</Badge>}>
        <div className="row">
          <label>
            Source
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="SIMULATED_TELEMETRY">Simulated telemetry</option>
              <option value="VIDEO_INFERENCE">Video inference</option>
              <option value="LIVE_HARDWARE">Live hardware</option>
            </select>
          </label>
          <label>
            Corridor
            <select value={corridor} onChange={(e) => setCorridor(e.target.value)}>
              <option value="">All corridors</option>
              {[...new Set(data.segments.map((s) => s.corridor))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Road class
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {[...new Set(data.segments.map((s) => s.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            Through
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <div className="commandMetrics">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <p>{label}</p>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <p>
          Period filters apply to observations, audits, events and speed samples. Road, deployment and
          device counts reflect the current inventory.
        </p>
      </Card>
      <div className="triple">
        <Card title="Road priorities">
          {['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNASSESSED'].map((key) => (
            <Bar
              key={key}
              label={key}
              value={segments.filter((s) => s.risk_level === key).length}
              max={segments.length}
            />
          ))}
        </Card>
        <Card title="Audit activity">
          {days.map((day) => (
            <Bar
              key={day}
              label={day}
              value={
                new Set([
                  ...passes.filter((p) => p.observed_at.startsWith(day)).map((p) => p.audit_id),
                  ...frames.filter((p) => p.timestamp.startsWith(day)).map((p) => p.audit_id),
                ]).size
              }
              max={audited.size}
            />
          ))}
          {!days.length && <Empty>No audit evidence in this period.</Empty>}
        </Card>
        <Card title="Road-user exposure">
          {[...usages].map(([label, value]) => (
            <Bar key={label} label={label} value={value} max={exposure} />
          ))}
          {!exposure && <Empty>No classified exposures.</Empty>}
          {['Day', 'Night'].map((light) => (
            <div className="line flex" key={light}>
              {light + ' passes'}
              <b>{passes.filter((p) => p.light === light).length}</b>
            </div>
          ))}
        </Card>
      </div>
      <div className="triple">
        <Card title="Speed distribution" action={<Badge>{source}</Badge>}>
          {speeds.length ? (
            [0, 20, 40, 60, 80, 100, 120].map((low) => (
              <Bar
                key={low}
                label={(low === 120 ? '120+' : low + '–' + (low + 19)) + ' km/h'}
                value={
                  speeds.filter((r) => r.speed >= low && (low === 120 || r.speed < low + 20)).length
                }
                max={speeds.length}
              />
            ))
          ) : (
            <Empty>No radar samples in this selection.</Empty>
          )}
        </Card>
        <Card title="Device status">
          {['Online', 'Offline', 'Simulated', 'Maintenance', 'Unconfigured'].map((status) => (
            <Bar
              key={status}
              label={status}
              value={devices.filter((d) => deviceStatus(d) === status).length}
              max={devices.length}
            />
          ))}
        </Card>
        <Card title="Intervention status">
          {[...new Set(plans.map((p) => p.status))].map((status) => (
            <Bar
              key={status}
              label={status}
              value={plans.filter((p) => p.status === status).length}
              max={plans.length}
            />
          ))}
          {!plans.length && <Empty>No plans in this selection.</Empty>}
        </Card>
      </div>
      <div className="pair">
        <Card title="Recent audit activity" action={<a href="#fleet">Start new audit</a>}>
          <Table headers={['Audit', 'State', 'Source']}>
            {data.audits
              .filter((a) => audited.has(a.id))
              .slice(0, 5)
              .map((a) => (
                <tr key={a.id}>
                  <td>{auditTitle(a)}</td>
                  <td>{a.status}</td>
                  <td>{a.source}</td>
                </tr>
              ))}
          </Table>
          {!audited.size && <Empty>No audits selected.</Empty>}
        </Card>
        <Card title="Engineering review" action={<a href="#sos">Review events</a>}>
          {events
            .filter((e) => !e.reviewer_id)
            .slice(0, 5)
            .map((e) => (
              <div className="line" key={e.id}>
                <strong>{e.event_type}</strong>
                <p>{e.description}</p>
              </div>
            ))}
          {!events.some((e) => !e.reviewer_id) && <Empty>No pending evidence in this selection.</Empty>}
          <div className="row">
            <a className="btn" href="#nodes">
              Register edge device
            </a>
            <a className="btn" href="#plans">
              Create intervention
            </a>
          </div>
        </Card>
      </div>
    </div>
  )
}
