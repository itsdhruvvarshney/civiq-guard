import { useState } from 'react'
import { CircleAlert, ShieldCheck, Siren, Database, FileCheck, Radio } from 'lucide-react'
import { Card, Badge, Button, Empty, Table } from './ui'
import { type Workspace, date, clock } from './domain'
import { Scenarios } from './Scenarios'

export function Safety({ data: d, mutate }: Workspace) {
  const [filter, choose] = useState('')
  const rows = d.incidents.filter((i) => !filter || i.status === filter)
  const states = ['PENDING REVIEW', 'VERIFIED', 'FALSE ALERT', 'CLOSED']
  return (
    <div className="split">
      <Card
        title="Local review queue"
        action={
          <select aria-label="Incident status" value={filter} onChange={(e) => choose(e.target.value)}>
            <option value="">All statuses</option>
            {states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        }
      >
        {rows.map((i) => (
          <div className="line stack" key={i.id}>
            <div className="flex">
              <h3>{i.incident_type}</h3>
              <Badge>{i.severity}</Badge>
            </div>
            <strong>{i.location_label}</strong>
            <p>{i.details}</p>
            <div className="flex">
              <div>
                <p>Local exercise · {i.source}</p>
                <p>
                  {date(i.created_at)} · {clock(i.created_at)} UTC
                </p>
              </div>
              <select
                aria-label={'Review ' + i.id}
                value={i.status}
                onChange={(e) => mutate('/incidents/' + i.id, { status: e.target.value }, 'PATCH')}
              >
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            {d.reviews
              .filter((r) => r.incident_id === i.id)
              .map((r) => (
                <p key={r.id}>
                  {r.source} · {JSON.parse(r.decision).status} · {r.created_at.slice(0, 16)} UTC
                </p>
              ))}
          </div>
        ))}
        {!rows.length && <Empty>No items in this queue.</Empty>}
      </Card>
      <Card title="Manual SOS exercise" action={<Siren />}>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            const values = Object.fromEntries(new FormData(e.currentTarget))
            const segment = d.segments.find((s) => s.id === values.segment_id)!
            if (await mutate('/incidents/sos', { ...values, location_label: segment.road })) {
              form.reset()
              choose('')
            }
          }}
        >
          <div className="note">
            <strong>Local test only</strong>
            <p>
              This action adds a simulation record for human review. No emergency service receives it.
            </p>
          </div>
          <label>
            Road segment
            <select name="segment_id">
              {d.segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.road}
                </option>
              ))}
            </select>
          </label>
          <label>
            Severity
            <select name="severity">
              <option>HIGH</option>
              <option>MEDIUM</option>
              <option>LOW</option>
            </select>
          </label>
          <label>
            Reason for review
            <textarea
              name="details"
              required
              minLength={3}
              maxLength={1200}
              placeholder="Describe the scenario and location"
              onChange={(e) =>
                e.target.setCustomValidity(
                  e.target.value.trim().length < 3 ? 'Include a description.' : '',
                )
              }
            />
          </label>
          <Button className="danger">
            <CircleAlert /> Record local SOS
          </Button>
        </form>
      </Card>
    </div>
  )
}

export function Research({ data: d }: Workspace) {
  const [search, query] = useState('')
  const rows = d.references.filter((r) => JSON.stringify(r).toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="stack">
      <Card
        title="Published sources"
        action={
          <input
            placeholder="Search sources"
            type="search"
            value={search}
            onChange={(e) => query(e.target.value)}
          />
        }
      >
        <p>
          National and global context stays outside the corridor score. Citation addresses are provided
          for online follow-up. The values and notes are stored locally.
        </p>
      </Card>
      {!rows.length && <Empty>No references match your query.</Empty>}
      {rows.map((r) => (
        <Card key={r.id} title={r.title} action={<Badge tone="green">{r.source}</Badge>}>
          <p>
            {r.publisher} · {r.year ?? 'Undated'} · {r.section}
          </p>
          <div className="figures">
            {Object.entries(r.statistics).map(([name, value]) => (
              <div key={name}>
                <p>{name}</p>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <h3>{r.interpretation}</h3>
          <p>{r.limitations}</p>
          <details>
            <summary>Source URL</summary>
            <code>{r.url}</code>
          </details>
        </Card>
      ))}
    </div>
  )
}

export function Settings(workspace: Workspace) {
  const { data: d } = workspace
  return (
    <div className="split">
      <Card title="Scenario management" action={<Database />}>
        <Scenarios {...workspace} />
      </Card>
      <div className="stack">
        <Card title="Local diagnostics" action={<Radio />}>
          <div className="flex line">
            SQLite · Run {d.active}
            <Badge tone="green">Connected</Badge>
          </div>
          <div className="flex line">
            OpenCV<Badge>Local</Badge>
          </div>
          <div className="line">
            <strong>YOLOv8n / ByteTrack</strong>
            <p>{d.health.yolo_note}</p>
          </div>
          <div className="line">
            <strong>HLK-LD2415H · simulator</strong>
            <p>
              {d.health.serial_issue || 'Gateway configured for manual capture.'} Simulated speed and
              solar histories are available offline.
            </p>
            <a href="#nodes">Inspect nodes</a>
          </div>
          <div className="line">SOS dispatch · disconnected</div>
        </Card>
        <Card
          title="Physical gateway"
          action={<Badge>{d.hardware.length ? 'LIVE_HARDWARE' : 'No capture'}</Badge>}
        >
          <p>Device diagnostics are stored across runs, separately from simulation telemetry.</p>
          {d.health.serial_issue ? (
            <p>{d.health.serial_issue}</p>
          ) : (
            <Button onClick={() => workspace.mutate('/gateway/sample')}>Capture serial frame</Button>
          )}
          {d.hardware.map((h) => (
            <div key={h.id} className="line">
              <strong>
                {h.device} · {h.interface} · {h.model}
              </strong>
              <p>
                {h.speed_kmh} km/h · {h.watts} W · {h.battery_pct}% battery · {h.created_at.slice(0, 19)}{' '}
                UTC
              </p>
            </div>
          ))}
          {!d.hardware.length && <Empty>No hardware frames stored.</Empty>}
        </Card>
        <Card title="Decision history" action={<ShieldCheck />}>
          <p>HUMAN_VERIFIED · 15 most recent operator decisions for this run</p>
          {d.reviews.slice(0, 15).map((r) => (
            <div key={r.id} className="line">
              <strong>
                {r.event_id
                  ? 'Event ' + r.event_id
                  : r.incident_id
                    ? 'Alert ' + r.incident_id
                    : 'Plan ' + r.intervention_id}
              </strong>
              <p>
                {r.decision} · {r.created_at.slice(0, 16)} UTC
              </p>
            </div>
          ))}
          {!d.reviews.length && <Empty>Operator decisions will appear here.</Empty>}
        </Card>
      </div>
    </div>
  )
}
