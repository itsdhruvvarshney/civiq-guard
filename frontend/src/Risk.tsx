import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { type Workspace, type Segment, shortID, levelColor } from './domain'
import { Bar, Badge, Card, Empty } from './ui'

export function Evidence({ data: d, segment: s }: { data: Workspace['data']; segment: Segment }) {
  const risk = d.risks.find((r) => r.segment_id === s.id)!
  const plan = d.plans.find((p) => p.segment_id === s.id)
  const events = d.events.filter((e) => e.segment_id === s.id)
  return (
    <div className="stack">
      <div className="flex">
        <Badge tone={s.risk_level}>{s.risk_level}</Badge>
        <small>
          {shortID(s.id)} · km {s.km_start}–{s.km_end}
        </small>
      </div>
      <div className="score">
        <b className={s.risk_level}>{s.risk_score}</b>
        <div>
          Priority / 100
          <p>
            {risk.passes} passes · {risk.confidence}% evidence confidence
          </p>
        </div>
      </div>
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
      <p>
        Inputs range from 0 to 100. Higher values raise inspection priority. Confidence describes pass
        and sample coverage.
      </p>
      <div className="note">
        <strong>{risk.curve_screen.candidate_count} bend candidates</strong>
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
              {Math.round(rows.reduce((sum, o) => sum + o.visibility, 0) / rows.length)}/100 visibility
            </strong>
          </div>
        )
      })}
      <p>
        {d.devices.some((n) => n.segment_id === s.id)
          ? 'Radar coverage · baseline speed windows included'
          : 'No radar coverage · hazard uses conflict frequency alone'}
      </p>
      <h3>Recent screening flags</h3>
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

export function Risk({ data: d }: Workspace) {
  const [filter, setFilter] = useState('All')
  const [id, choose] = useState('')
  const rows = d.segments.filter((s) => filter === 'All' || s.risk_level === filter)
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
            <Evidence data={d} segment={selected} />
          </Card>
        )}
      </div>
      <Card title="Scoring method">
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
