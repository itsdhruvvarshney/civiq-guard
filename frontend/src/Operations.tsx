import { useState } from 'react'
import { CircleAlert, ShieldCheck, Siren, Database, Radio } from 'lucide-react'
import { Card, Badge, Button, Empty, Table } from './ui'
import { type Workspace, date, clock } from './domain'
import { Scenarios } from './Scenarios'

export function Safety({ data: d, mutate, session }: Workspace) {
  const [filter, choose] = useState('')
  const [location, setLocation] = useState('')
  const rows = d.incidents.filter((i) => !filter || i.status === filter)
  const states = ['PENDING REVIEW', 'ACKNOWLEDGED', 'VERIFIED', 'FALSE ALERT', 'CLOSED']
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
              <h3>
                #{i.id} · {i.incident_type}
              </h3>
              <Badge>{i.severity}</Badge>
            </div>
            <strong>{i.location_label}</strong>
            <p>{i.details}</p>
            {i.contact && <p>Callback {i.contact}</p>}
            {i.latitude !== null && (
              <p>
                Reported coordinates {i.latitude}, {i.longitude}
              </p>
            )}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                void mutate(
                  '/incidents/' + i.id,
                  { status: i.status, resolution: new FormData(e.currentTarget).get('resolution') },
                  'PATCH',
                )
              }}
            >
              <label>
                Resolution notes
                <input name="resolution" maxLength={1200} defaultValue={i.resolution || ''} />
              </label>
              <Button>Save notes</Button>
            </form>
            <div className="flex">
              <div>
                <p>Local alert · {i.source}</p>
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
      <Card title="Manual SOS" action={<Siren />}>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            const values = Object.fromEntries(new FormData(e.currentTarget))
            const segment = d.segments.find((s) => s.id === values.segment_id)
            const { exercise, ...details } = values
            const latitude = values.latitude ? Number(values.latitude) : null
            const longitude = values.longitude ? Number(values.longitude) : null
            if (
              await mutate('/incidents/sos', {
                ...details,
                exercise: session.demo || exercise !== 'reported',
                latitude,
                longitude,
                segment_id: values.segment_id || null,
                location_label: values.location_label || segment?.road || 'Location not verified',
              })
            ) {
              form.reset()
              choose('')
            }
          }}
        >
          <div className="note">
            <strong>Local review queue</strong>
            <p>This alert stays on this machine. Call emergency services directly if help is needed.</p>
          </div>
          <label>
            Road segment
            <select name="segment_id">
              <option value="">Manual location</option>
              {d.segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.road}
                </option>
              ))}
            </select>
          </label>
          <label>
            Location description
            <input name="location_label" maxLength={180} />
          </label>
          <div className="row">
            <label>
              Latitude
              <input name="latitude" type="number" min={-90} max={90} step="any" />
            </label>
            <label>
              Longitude
              <input name="longitude" type="number" min={-180} max={180} step="any" />
            </label>
          </div>
          {!session.demo && (
            <label>
              Alert type
              <select name="exercise">
                <option value="exercise">Practice</option>
                <option value="reported">Operator-reported alert</option>
              </select>
            </label>
          )}
          <Button
            type="button"
            onClick={(e) => {
              const form = e.currentTarget.closest('form')
              if (!navigator.geolocation || !form) {
                setLocation('Location unavailable. Enter coordinates manually.')
                return
              }
              setLocation('Requesting device location…')
              navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                  const lat = form.elements.namedItem('latitude') as HTMLInputElement
                  const lon = form.elements.namedItem('longitude') as HTMLInputElement
                  lat.value = coords.latitude.toFixed(6)
                  lon.value = coords.longitude.toFixed(6)
                  setLocation(
                    'Location supplied by this device. Accuracy ±' + Math.round(coords.accuracy) + ' m.',
                  )
                },
                () => setLocation('Location unavailable. Enter coordinates manually.'),
                { timeout: 8000 },
              )
            }}
          >
            Use current location
          </Button>
          {location && <p role="status">{location}</p>}
          <label>
            Optional callback contact
            <input name="contact" type="tel" maxLength={80} />
          </label>
          <a className="btn" href="tel:112">
            Call emergency services · India 112
          </a>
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
  const rows = d.references
    .filter((r) => JSON.stringify(r).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.id - b.id)
  return (
    <div className="stack">
      <Card
        title="Published sources"
        action={
          <input
            aria-label="Search research sources"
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
            <a href={r.url} target="_blank" rel="noreferrer">
              Read publisher source
            </a>
          </details>
        </Card>
      ))}
      <div className="pair">
        <Card title="Screening methodology">
          <p>
            Video analysis samples road users, track interactions and photometric conditions. GPS and
            attributed geometry associate findings with road segments.
          </p>
          <p>
            Risk combines available exposure, conflict, radar speed, visibility and curve evidence.
            Coverage shows missing measures. Inspect field conditions before choosing a treatment.
          </p>
          <p>
            Impact reports compare observation periods with sample size and source visible. Road geometry
            screens potential sharp curves for field survey.
          </p>
        </Card>
        <Card title="Data dictionary">
          <Table headers={['Source category', 'Record type']}>
            {[
              ['RESEARCH_REFERENCE', 'Published national, global and technical context'],
              ['SIMULATED_TELEMETRY', 'Scenario audits, road users, radar and node readings'],
              ['LIVE_HARDWARE', 'Validated gateway or instrument readings'],
              ['VIDEO_INFERENCE', 'Local clip metrics, detections and aligned GPS'],
              ['HUMAN_VERIFIED', 'Operator records and review actions'],
              ['OPEN_MAP_REFERENCE', 'Attributed road linework and curve screening'],
            ].map(([key, value]) => (
              <tr key={key}>
                <td>{key}</td>
                <td>{value}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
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
            OpenCV<Badge>{d.health.evidence_uploads ? 'Local' : 'Local workspace only'}</Badge>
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
