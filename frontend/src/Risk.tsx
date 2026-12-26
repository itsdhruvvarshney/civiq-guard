import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { type Workspace, type Segment, shortID, levelColor } from './domain'
import { Bar, Badge, Button, Card, Empty, Table } from './ui'

export function Evidence({ data: d, segment: s }: { data: Workspace['data']; segment: Segment }) {
  const risk = d.risks.find((r) => r.segment_id === s.id)
  const revisions = d.assessment_history.filter((r) => r.segment_id === s.id)
  const latest = revisions[0]
  const coords = s.coordinates[Math.floor(s.coordinates.length / 2)]
  const plan = d.plans.find((p) => p.segment_id === s.id)
  const events = d.events.filter((e) => e.segment_id === s.id)
  const windows = new Set(
    d.telemetry
      .filter((t) => d.devices.some((n) => n.id === t.device_id && n.segment_id === s.id))
      .map((t) => t.id),
  )
  const readings =
    d.speeds.filter((r) => windows.has(r.telemetry_id)).length +
    d.gateway_readings.filter(
      (r) =>
        r.source === 'LIVE_HARDWARE' &&
        r.readings.radar_speed_kmh !== undefined &&
        d.devices.some((n) => n.id === r.device_id && n.segment_id === s.id),
    ).length
  return (
    <div className="stack">
      <div className="flex">
        <Badge tone={s.risk_level}>{s.risk_level}</Badge>
        <small>
          {shortID(s.id)} · km {s.km_start}–{s.km_end}
        </small>
      </div>
      <div className="score">
        <b className={s.risk_level}>
          {s.risk_level === 'UNASSESSED' ? '—' : (latest?.score ?? s.risk_score).toFixed(1)}
        </b>
        <div>
          Priority / 100
          <p>
            {risk?.passes ?? d.frames.filter((f) => f.segment_id === s.id).length} linked observations ·{' '}
            {latest?.confidence ?? s.confidence}% evidence confidence
          </p>
        </div>
      </div>
      <p>
        {s.id} · {s.category} · {s.corridor} · {coords?.[1]}, {coords?.[0]}
      </p>
      {latest && (
        <div className="note">
          Coverage {latest.coverage}% · Latest evidence{' '}
          {latest.latest_evidence?.slice(0, 10) ?? 'Unavailable'}
          {Object.entries(latest.dimensions).map(([key, value]) => (
            <div key={key} className="flex">
              <span>
                {key} · weight {latest.weights[key]}
              </span>
              <strong>{value ?? 'Evidence missing'}</strong>
            </div>
          ))}
          <p>Available dimensions are reweighted. Missing evidence lowers coverage.</p>
        </div>
      )}
      {risk && !latest && (
        <div>
          <h3>Weighted contributions</h3>
          {Object.entries(risk.inputs).map(([k, v]) => (
            <Bar
              key={k}
              label={k.replaceAll('_', ' ') + ' · ' + Math.round(d.weights[k] * 100) + '%'}
              value={v}
              note={v + ' × ' + d.weights[k] + ' = ' + (v * d.weights[k]).toFixed(2)}
            />
          ))}
        </div>
      )}
      <p>
        Inputs range from 0 to 100. Higher values raise inspection priority. Confidence describes pass
        and sample coverage.
      </p>
      <div className="note">
        <strong>
          {risk
            ? risk.curve_screen.candidate_count + ' bend candidates'
            : latest?.dimensions.curves === 90
              ? 'Potential sharp curve · field survey required'
              : 'Geometry screening'}
        </strong>
        <p>
          {s.geometry_status} · {s.source}
        </p>
      </div>
      <h3>Trigger breakdown</h3>
      {Array.from(new Set(events.map((e) => e.event_type))).map((kind) => (
        <div key={kind} className="flex">
          <span>{kind}</span>
          <b>{events.filter((e) => e.event_type === kind).length}</b>
        </div>
      ))}
      <h3>Traffic windows</h3>
      {['Day', 'Night'].map((light) => {
        const rows = d.observations.filter((o) => o.segment_id === s.id && o.light === light)
        return (
          <div key={light} className="flex">
            <span>
              {light} · {rows.length} passes
            </span>
            <strong>
              {rows.length
                ? Math.round(rows.reduce((sum, o) => sum + o.visibility, 0) / rows.length) +
                  '/100 visibility'
                : 'No window evidence'}
            </strong>
          </div>
        )
      })}
      <p>
        {readings
          ? readings + ' radar samples · screening threshold ' + s.threshold + ' km/h'
          : 'Radar speed evidence unavailable.'}
        {readings > 0 && (
          <>
            {' '}
            · <a href="#speed">Open speed intelligence</a>
          </>
        )}
      </p>
      <h3>Recent screening flags</h3>
      {d.frames
        .filter((f) => f.segment_id === s.id)
        .slice(0, 4)
        .map((f) => (
          <div key={f.id} className="line">
            <a href={'/api/evidence/' + f.id + '/image'} target="_blank" rel="noreferrer">
              View audit {f.audit_id} frame
            </a>
            <p>
              {f.finding} · {f.timestamp.slice(0, 19)} UTC · {f.source}
            </p>
          </div>
        ))}
      {revisions.length > 0 && (
        <Table headers={['Revision', 'Priority', 'Score', 'Coverage']}>
          {revisions.slice(0, 5).map((r) => (
            <tr key={r.id}>
              <td>{r.created_at.slice(0, 19)}</td>
              <td>{r.priority}</td>
              <td>{r.score ?? '—'}</td>
              <td>{r.coverage}%</td>
            </tr>
          ))}
        </Table>
      )}
      {events.slice(0, 3).map((e) => (
        <div key={e.id}>
          <b>{e.event_type}</b>
          <p>{e.description}</p>
        </div>
      ))}
      {!events.length && <Empty>No flags for this segment.</Empty>}
      <a className="btn primary" href={plan ? '#plans' : '#fleet'}>
        {plan ? 'Review ' + plan.title : 'Review audit passes'} <ChevronRight />
      </a>
    </div>
  )
}

export function Risk({ data: d, mutate }: Workspace) {
  const [filter, setFilter] = useState('All')
  const [id, choose] = useState('')
  const rows = d.segments.filter((s) => filter === 'All' || s.risk_level === filter)
  const assessed = d.segments.filter((s) => s.source === 'SIMULATED_TELEMETRY' && s.confidence >= 60)
  const top = assessed.length >= 20 ? assessed.slice(0, Math.ceil(assessed.length * 0.05)) : []
  const selected = rows.find((s) => s.id === id) ?? rows[0]
  return (
    <div className="stack">
      <div className="split">
        <Card
          title="Inspection order"
          action={
            <select
              aria-label="Priority level"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option>All</option>
              {[...new Set(d.segments.map((s) => s.risk_level))].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          }
        >
          {rows.map((s) => (
            <button
              key={s.id}
              className={'listRow ' + (s === selected ? 'chosen' : '')}
              onClick={() => choose(s.id)}
            >
              <div>
                <strong>{s.road}</strong>
                <p>
                  {shortID(s.id)} · {s.length_km} km
                </p>
              </div>
              <Bar label={s.risk_level} value={s.risk_score} color={levelColor(s.risk_level)} />
              <ChevronRight />
            </button>
          ))}
          {!rows.length && <Empty>No priorities in this band.</Empty>}
        </Card>
        {selected && (
          <Card title={selected.road}>
            <h3>Reassessment weights</h3>
            <form
              className="auditGrid"
              key={selected.id}
              onSubmit={(e) => {
                e.preventDefault()
                const values = Object.fromEntries(
                  [...new FormData(e.currentTarget)].map(([key, value]) => [key, Number(value)]),
                )
                void mutate('/risk/' + selected.id + '/reassess', values)
              }}
            >
              {Object.entries(
                d.assessment_history.find((r) => r.segment_id === selected.id)?.weights ?? {
                  exposure: 20,
                  conflicts: 25,
                  speed: 25,
                  visibility: 18,
                  curves: 12,
                },
              ).map(([key, value]) => (
                <label key={key}>
                  {key[0].toUpperCase() + key.slice(1)}
                  <input
                    name={key}
                    type="number"
                    min={0}
                    max={100}
                    step=".1"
                    defaultValue={value}
                    required
                  />
                </label>
              ))}
              <Button>Reassess segment</Button>
            </form>
            <Evidence data={d} segment={selected} />
          </Card>
        )}
      </div>
      <Card title="Scoring method">
        <p>
          {top.length
            ? 'Highest 5% by score within assessed simulation segments · ' +
              top.map((s) => s.road).join(', ')
            : 'Top 5% requires at least 20 comparably assessed segments with confidence of 60% or more.'}
        </p>
        <p>
          High ≥ 70 · Moderate ≥ 40 · Low &lt; 40. Hazard uses repeated potential conflicts and baseline
          speed exceedances where radar is present. Night visibility deficit, local curve screening, user
          counts per pass and repeated flags add evidence. This experimental index guides field review.
          It cannot predict crashes.
        </p>
      </Card>
    </div>
  )
}
