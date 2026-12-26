import { useState } from 'react'
import { Battery, Sun, ArrowRight, Check, RadioTower } from 'lucide-react'
import { type Workspace, type Distribution, total, mean, cash, clock, date } from './domain'
import { Card, Bar, Table, Badge, Button, Empty } from './ui'
import { Trend } from './Trend'

const statuses = [
  'PROPOSED',
  'AWAITING FIELD VERIFICATION',
  'APPROVED',
  'DEPLOYED',
  'COMPLETED',
  'REJECTED',
]

export function Plans({ data: d, mutate }: Workspace) {
  const [filter, change] = useState('')
  const categories = [
    'Speed management',
    'Road markings',
    'Delineation and visibility',
    'Lighting assessment',
    'Vegetation and obstructions',
    'Traffic calming feasibility',
    'Curve warning and survey',
    'Vulnerable road-user protection',
  ]
  const [category, setCategory] = useState(categories[0])
  const [candidate, setCandidate] = useState('')
  const [reason, setReason] = useState('')
  const suggestions = d.segments
    .filter((s) => s.risk_level === 'CRITICAL' || s.risk_level === 'HIGH')
    .flatMap((s) => {
      const revision = d.assessment_history.find((r) => r.segment_id === s.id)
      const baseline = d.risks.find((r) => r.segment_id === s.id)
      const evidence = revision?.dimensions || {}
      const proposals = [
        {
          category: 'Speed management',
          active: (evidence.speed ?? 0) >= 20,
          reason: 'Radar samples exceed the screening threshold.',
        },
        {
          category: 'Lighting assessment',
          active: (evidence.visibility ?? 0) >= 45,
          reason: 'Nighttime image evidence shows reduced photometric visibility.',
        },
        {
          category: 'Curve warning and survey',
          active: (evidence.curves ?? 0) >= 90 || Boolean(baseline?.curve_screen.candidate_count),
          reason: 'Attributed or illustrative geometry meets the curve screening threshold.',
        },
        {
          category: 'Vulnerable road-user protection',
          active: (evidence.exposure ?? 0) >= 55,
          reason: 'Repeated sampled exposure warrants a survey of vulnerable road users.',
        },
        {
          category: 'Traffic calming feasibility',
          active: (evidence.conflicts ?? 0) >= 40,
          reason: 'Repeated potential interactions warrant a conflict review.',
        },
      ]
      return proposals
        .filter(
          (p) =>
            p.active &&
            !d.plans.some((plan) => plan.segment_id === s.id && plan.category === p.category),
        )
        .map((p) => ({ ...p, road: s.road, segment: s.id, source: s.source }))
    })
  const available = d.segments.filter(
    (s) => !d.plans.some((p) => p.segment_id === s.id && p.category === category),
  )
  const rows = d.plans.filter((p) => !filter || p.status === filter)
  return (
    <div className="stack">
      {suggestions.length > 0 && (
        <Card title="Field survey recommendations">
          <Table
            headers={['Segment', 'Treatment to assess', 'Supporting indicator', 'Source', 'Action']}
          >
            {suggestions.map((p) => (
              <tr key={p.segment + p.category}>
                <td>{p.road}</td>
                <td>{p.category}</td>
                <td>{p.reason}</td>
                <td>{p.source}</td>
                <td>
                  <Button
                    onClick={() => {
                      setCategory(p.category)
                      setCandidate(p.segment)
                      setReason(p.reason)
                    }}
                  >
                    Use proposal
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Card
        title="Propose a field intervention"
        action={
          <select
            aria-label="Intervention category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setCandidate('')
              setReason('')
            }}
          >
            {categories.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        }
      >
        {available.length ? (
          <form
            className="plan"
            onSubmit={(e) => {
              e.preventDefault()
              const fields = new FormData(e.currentTarget)
              change('')
              mutate('/interventions', {
                segment_id: fields.get('segment_id'),
                quantity: Number(fields.get('quantity')),
                unit_cost_inr: Number(fields.get('cost')),
                category,
                reason: fields.get('reason') || null,
              })
            }}
          >
            <label>
              Candidate segment
              <select
                required
                name="segment_id"
                value={available.some((s) => s.id === candidate) ? candidate : available[0]?.id}
                onChange={(e) => {
                  setCandidate(e.target.value)
                  setReason('')
                }}
              >
                {available.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.road} · {s.risk_score}/100
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantity
              <input name="quantity" min={1} max={10000} required type="number" defaultValue={1} />
            </label>
            <label>
              Unit price · INR
              <input
                name="cost"
                required
                type="number"
                min={0}
                max={100000000}
                step=".01"
                placeholder="Estimate"
              />
            </label>
            <label>
              Reason for field review
              <input
                name="reason"
                minLength={5}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button className="primary">Add proposal</Button>
          </form>
        ) : (
          <Empty>Every segment already has a proposal in this category.</Empty>
        )}
      </Card>
      <Card
        title="Deployment plan"
        action={
          <select value={filter} aria-label="Plan status" onChange={(e) => change(e.target.value)}>
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        }
      >
        <div className="flex">
          <p>Planning estimate · {rows.length} items · INR</p>
          <h2>{cash(total(rows.map((p) => p.quantity * p.unit_cost_inr)))}</h2>
        </div>
        <p>
          Editing the plan records a decision. Scenario telemetry and historical windows describe the
          original trial.
        </p>
        {rows.map((p) => (
          <form
            key={[p.id, p.modified_at].join()}
            className="plan"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              mutate(
                '/interventions/' + p.id,
                {
                  quantity: Number(form.get('quantity')),
                  unit_cost_inr: Number(form.get('cost')),
                  status: form.get('status'),
                  assignee: form.get('assignee'),
                  completion_notes: form.get('completion_notes'),
                },
                'PATCH',
              )
            }}
          >
            <div>
              <strong>{d.segments.find((s) => s.id === p.segment_id)?.road}</strong>
              <p>{p.title}</p>
              <p>{p.basis}</p>
              <Badge>{p.source}</Badge>{' '}
              <a href={'#map?segment=' + encodeURIComponent(p.segment_id)}>
                Supporting segment evidence
              </a>
              {p.completed_result && (
                <p>
                  Completion comparison · {p.completed_result.source} · {p.completed_result.before.n}{' '}
                  before and {p.completed_result.after.n} after speed samples.{' '}
                  <a href="#impact">Review impact</a>
                </p>
              )}
              <label>
                Assigned engineer
                <input name="assignee" defaultValue={p.assignee ?? ''} maxLength={80} />
              </label>
              <label>
                Inspection / completion notes
                <input
                  name="completion_notes"
                  defaultValue={p.completion_notes ?? ''}
                  maxLength={1200}
                />
              </label>
            </div>
            <label>
              Quantity
              <input
                name="quantity"
                type="number"
                min={0}
                max={10000}
                defaultValue={p.quantity}
                required
              />
            </label>
            <label>
              Unit price · ₹
              <input
                name="cost"
                type="number"
                min={0}
                step=".01"
                max={100000000}
                defaultValue={p.unit_cost_inr}
                required
              />
            </label>
            <label>
              Plan status
              <select name="status" defaultValue={p.status}>
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <div>
              <strong>{cash(p.quantity * p.unit_cost_inr)}</strong>
              <Button>
                <Check /> Save
              </Button>
            </div>
          </form>
        ))}
        {!rows.length && <Empty>No plans in this status.</Empty>}
      </Card>
      <div className="pair">
        <Card title="Site checks">
          <p>
            Validate approach geometry, local speed policy, sign placement and seasonal solar coverage.
            Unit prices are scenario assumptions.
          </p>
          <a href="#risk">
            Review evidence <ArrowRight />
          </a>
        </Card>
        <Card title="Verification windows">
          <p>{d.verification.length} feedback devices have historical comparison samples.</p>
          <a href="#impact">
            Compare periods <ArrowRight />
          </a>
        </Card>
      </div>
    </div>
  )
}

export function Nodes({ data: d }: Workspace) {
  const [id, setId] = useState(d.devices[0]?.id)
  const device = d.devices.find((n) => n.id === id)
  if (!device) return <Empty>This run has no devices.</Empty>
  const rows = d.telemetry
    .filter((t) => t.device_id === id)
    .sort((a, b) => b.observed_at.localeCompare(a.observed_at))
  const solar = rows.map((t) => d.solar.find((s) => s.telemetry_id === t.id)!)
  return (
    <div className="stack">
      <div className="note">
        <strong>Simulated node history</strong>
        <p>
          {device.model} · Solar micro-nodes · Scenario snapshots in IST. Warnings count readings above
          the synthetic {device.threshold} km/h threshold during feedback windows.
        </p>
      </div>
      <div className="pair">
        <Card title="Radar inventory" action={<Badge>{d.devices.length} nodes</Badge>}>
          {d.devices.map((n) => {
            const latest = d.telemetry.find((t) => t.device_id === n.id)
            return (
              <button
                key={n.id}
                onClick={() => setId(n.id)}
                className={'line flex ' + (id === n.id ? 'chosen' : '')}
              >
                <div className="row">
                  <RadioTower />
                  <div>
                    <strong>{d.segments.find((s) => s.id === n.segment_id)?.road}</strong>
                    <p>
                      {n.code} · {n.mode}
                    </p>
                  </div>
                </div>
                <Badge tone={latest?.health === 'NOMINAL' ? 'green' : ''}>
                  {latest?.health ?? 'No samples'}
                </Badge>
              </button>
            )
          })}
        </Card>
        <Card title={device.code + ' · Last window'}>
          {solar.length ? (
            <>
              <p>
                {date(rows[0].observed_at)} · {clock(rows[0].observed_at)} IST
              </p>
              <Bar
                label="Battery charge"
                value={solar[0].battery_pct}
                note={solar[0].battery_pct + '%'}
              />
              <div className="line flex">
                <span className="row">
                  <Sun /> Solar generation
                </span>
                <b>{solar[0].watts} W</b>
              </div>
              <div className="line flex">
                <span className="row">
                  <Battery /> Battery range
                </span>
                <b>
                  {Math.min(...solar.map((s) => s.battery_pct))}–
                  {Math.max(...solar.map((s) => s.battery_pct))}%
                </b>
              </div>
              <div className="line flex">
                Warnings across windows<b>{total(rows.map((t) => t.warnings))}</b>
              </div>
            </>
          ) : (
            <Empty>No telemetry history.</Empty>
          )}
        </Card>
      </div>
      <Card title="Radar and energy history" action={<Badge>{device.source}</Badge>}>
        <Table
          headers={[
            'Window · IST',
            'Samples',
            'Mean km/h',
            'Above threshold',
            'Warnings',
            'Solar',
            'Battery',
            'Condition',
          ]}
        >
          {rows.map((t, i) => {
            const values = d.speeds.filter((s) => s.telemetry_id === t.id).map((s) => s.speed_kmh)
            return (
              <tr key={t.id}>
                <td>
                  {date(t.observed_at)} · {clock(t.observed_at)}
                </td>
                <td>{values.length}</td>
                <td>{mean(values).toFixed(1)}</td>
                <td>{values.filter((v) => v > device.threshold).length}</td>
                <td>{t.warnings}</td>
                <td>{solar[i].watts} W</td>
                <td>{solar[i].battery_pct}%</td>
                <td>{t.health}</td>
              </tr>
            )
          })}
        </Table>
        <details>
          <summary>Speed samples per window</summary>
          {rows.map((row) => (
            <div key={row.id} className="line">
              <b>
                {date(row.observed_at)} · {clock(row.observed_at)} IST
              </b>
              <p>
                {d.speeds
                  .filter((s) => s.telemetry_id === row.id)
                  .map((v) => v.speed_kmh)
                  .join(', ')}{' '}
                km/h
              </p>
            </div>
          ))}
        </details>
      </Card>
      <a href="#settings">
        View optional hardware diagnostics <ArrowRight />
      </a>
    </div>
  )
}

function DistributionBars({ before, after }: { before: Distribution; after: Distribution }) {
  const max = Math.max(...before.bins, ...after.bins, 1)
  return (
    <div
      className="bars"
      role="group"
      aria-label="Radar passage count by speed band in kilometres per hour"
    >
      {before.bins.map((_, i) => {
        const band = i === 6 ? '120+' : `${20 * i}–${20 * i + 19}`
        return (
          <div key={band}>
            {[before, after].map((distribution, j) => {
              const samples = distribution.bins[i] ?? 0
              const phase = j ? 'After' : 'Before'
              return (
                <span
                  key={phase}
                  tabIndex={0}
                  style={{ height: (115 * samples) / max }}
                  aria-label={`${phase}, ${band} km/h, ${samples} passages`}
                  title={`${phase} · ${band} km/h · ${samples} passages`}
                >
                  <b aria-hidden="true">{samples}</b>
                </span>
              )
            })}
            <small>{band}</small>
          </div>
        )
      })}
    </div>
  )
}

export function Verification({ data: d }: Workspace) {
  return (
    <div className="stack">
      <div className="note">
        Simulated before and after periods · Compare sample sizes and traffic mix before interpreting
        changes. The scenario assumes a speed response. Field effectiveness remains unmeasured.
      </div>
      <div className="pair">
        {d.verification
          .filter((row) => row.before.n && row.after.n)
          .map((row) => {
            const node = d.devices.find((n) => n.id === row.device_id)!
            const passes = d.observations
              .filter((o) => o.segment_id === node.segment_id)
              .sort((a, b) => a.observed_at.localeCompare(b.observed_at))
            const windows = [passes.slice(0, passes.length / 2), passes.slice(passes.length / 2)]
            // Device logs and GPS audits share the same fixed observation windows.
            const history = d.telemetry.filter((t) => t.device_id === node.id)
            const warnings = windows.map((period) =>
              total(
                history
                  .filter((t) => period.some((o) => o.observed_at === t.observed_at))
                  .map((t) => t.warnings),
              ),
            )
            const flags = windows.map(
              (rows) =>
                d.events.filter(
                  (e) =>
                    e.event_type === 'Possible conflict' && rows.some((o) => o.id === e.observation_id),
                ).length,
            )
            const a = row.before,
              b = row.after
            return (
              <Card
                key={row.id}
                title={d.segments.find((s) => s.id === node.segment_id)?.road}
                action={<Badge>{node.code}</Badge>}
              >
                <p>Speed distribution · km/h · counts per bin · amber before, teal after</p>
                <DistributionBars before={a} after={b} />
                <Table headers={['Survey metric', 'Before', 'After']}>
                  <tr>
                    <td>Observation windows</td>
                    <td colSpan={2}>{history.length / 2} per period</td>
                  </tr>
                  <tr>
                    <td>Conflict flags / passes</td>
                    <td>
                      {flags[0]} / {windows[0].length}
                    </td>
                    <td>
                      {flags[1]} / {windows[1].length}
                    </td>
                  </tr>
                  <tr>
                    <td>Warnings</td>
                    {warnings.map((count, i) => (
                      <td key={i}>{count}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Radar samples</td>
                    <td>{a.n}</td>
                    <td>{b.n}</td>
                  </tr>
                  <tr>
                    <td>Mean · km/h</td>
                    <td>{a.mean}</td>
                    <td>{b.mean}</td>
                  </tr>
                  <tr>
                    <td>85th percentile · km/h</td>
                    <td>{a.p85}</td>
                    <td>{b.p85}</td>
                  </tr>
                  <tr>
                    <td>Above {node.threshold} km/h</td>
                    <td>{((100 * a.above) / a.n).toFixed(1)}%</td>
                    <td>{((100 * b.above) / b.n).toFixed(1)}%</td>
                  </tr>
                </Table>
                <div className="note">
                  Mean change <b>{(b.mean - a.mean).toFixed(1)} km/h</b> · {row.source}
                </div>
              </Card>
            )
          })}
      </div>
      {!d.verification.length && <Empty>No comparison windows yet.</Empty>}
      <Trend data={d} />
    </div>
  )
}
