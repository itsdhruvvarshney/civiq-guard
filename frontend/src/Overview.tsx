import { useState } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  Route,
  RadioTower,
  ScanLine,
  TriangleAlert,
  Printer,
} from 'lucide-react'
import { type Workspace, type Segment, total, mean, count, shortID, cash, clock, date } from './domain'
import { Card, Badge, Button, Table, Dialog, Empty } from './ui'
import { Trend } from './Trend'
import { RoadMap } from './Geography'
import { Evidence } from './Risk'

export function Metrics({ data: d }: Pick<Workspace, 'data'>) {
  const deployed = d.devices.filter((n) => n.mode === 'Feedback')
  const high = d.segments.filter((s) => ['HIGH', 'CRITICAL'].includes(s.risk_level))
  const values = [
    [
      Route,
      'Network coverage',
      total(d.segments.map((s) => s.length_km)).toFixed(1),
      'km',
      d.segments.length + ' mapped segments',
      '#map',
    ],
    [
      ScanLine,
      'Fleet passes',
      count(d.observations.length),
      '',
      d.vehicles.length + ' audit vehicles',
      '#fleet',
    ],
    [
      TriangleAlert,
      'High or critical priority',
      high.length,
      '',
      high.length ? 'Field review required' : 'No high-priority segments',
      '#risk',
    ],
    [
      RadioTower,
      'Feedback nodes',
      deployed.length,
      '',
      count(d.speeds.length) + ' network radar samples',
      '#nodes',
    ],
  ] as const
  return (
    <div className="stats">
      {values.map(([Icon, label, value, unit, detail, href]) => (
        <a key={label} className="stat" href={href}>
          <div className="row">
            <span className="statMark">
              <Icon />
            </span>
            {label}
            <ArrowUpRight className="right" size={16} />
          </div>
          <strong>
            {value}
            <span>{unit}</span>
          </strong>
          <p>{detail}</p>
        </a>
      ))}
    </div>
  )
}

export function Overview({ data: d }: Workspace) {
  const [selected, select] = useState<Segment>()
  const [period, setPeriod] = useState('all')
  const points = d.observations.filter((o) => period === 'all' || period === o.light)
  const classes = [...new Set(points.flatMap((o) => Object.keys(o.classes)))]
  const traffic = classes
    .map((c) => ({ name: c, n: total(points.map((o) => o.classes[c] || 0)) }))
    .sort((a, b) => b.n - a.n)
  const n = total(traffic.map((c) => c.n))
  return (
    <div className="stack">
      <Metrics data={d} />
      <div className="split">
        <Card
          title="Road network"
          action={
            <a href="#map">
              Explore map <ArrowUpRight />
            </a>
          }
          style="mapCard"
        >
          <RoadMap data={d} select={select} />
        </Card>
        <Card
          title="Priority segments"
          action={
            <a href="#risk">
              View all <ChevronRight />
            </a>
          }
          style="rank"
        >
          <div className="flex muted">
            <span>Segment / road</span>
            <span>Risk score</span>
          </div>
          {d.segments.slice(0, 5).map((s) => (
            <button key={s.id} onClick={() => select(s)} className="rankLine">
              <div>
                <strong>{s.road}</strong>
                <p>
                  {shortID(s.id)} · {s.length_km} km
                </p>
              </div>
              <b className={s.risk_level}>{s.risk_score.toFixed(1)}</b>
              <ChevronRight size={16} />
            </button>
          ))}
          <a className="go" href="#plans">
            Review interventions <ArrowUpRight />
          </a>
        </Card>
      </div>
      <div className="split">
        <Trend data={d} />
        <Card
          title="Road user mix"
          action={
            <select
              aria-label="Light conditions"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="all">All passes</option>
              <option>Day</option>
              <option>Night</option>
            </select>
          }
        >
          <div className="mix">
            {!!n && (
              <div
                className="ring"
                style={{
                  background:
                    'conic-gradient(' +
                    traffic
                      .map(
                        (_, i) =>
                          'var(--c' +
                          i +
                          ') ' +
                          (total(traffic.slice(0, i).map((row) => row.n)) / n) * 100 +
                          '% ' +
                          (total(traffic.slice(0, i + 1).map((row) => row.n)) / n) * 100 +
                          '%',
                      )
                      .join(',') +
                    ')',
                }}
              >
                <div>
                  <strong>{count(n)}</strong>Observations
                </div>
              </div>
            )}
            {n > 0 ? (
              <div>
                {traffic.map((c, i) => (
                  <div className="splitKey" key={c.name}>
                    <i style={{ background: 'var(--c' + i + ')' }} />
                    {c.name}
                    <b>{Math.round((c.n / n) * 100)}%</b>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>No road users recorded for these light conditions.</Empty>
            )}
          </div>
        </Card>
      </div>
      <Card
        title="Evidence review"
        action={
          <a href="#sos">
            Review all <ChevronRight />
          </a>
        }
      >
        <Table headers={['Road', 'Flag', 'Recorded · IST', 'Confidence', 'Review']}>
          {d.events
            .filter((e) => !e.reviewer_id)
            .slice(0, 5)
            .map((e) => (
              <tr key={e.id}>
                <td>{d.segments.find((s) => s.id === e.segment_id)?.road}</td>
                <td>{e.event_type}</td>
                <td>
                  {date(e.observed_at)} · {clock(e.observed_at)}
                </td>
                <td>{Math.round(e.confidence * 100)}%</td>
                <td>
                  <Badge>Pending</Badge>
                </td>
              </tr>
            ))}
        </Table>
        {d.events.every((e) => e.reviewer_id) && <Empty>All events reviewed.</Empty>}
      </Card>
      {selected && (
        <Dialog title={selected.road} drawer onClose={() => select(undefined)}>
          <Evidence data={d} segment={selected} />
        </Dialog>
      )}
    </div>
  )
}

export function Reports({ data: d }: Workspace) {
  return (
    <div className="stack">
      <Metrics data={d} />
      <Card
        title="Corridor priority report"
        action={
          <Button onClick={() => window.print()}>
            <Printer /> Print / Save PDF
          </Button>
        }
      >
        <p>
          Run {d.active} · {d.observations.length} passes · Mean score{' '}
          {mean(d.segments.map((s) => s.risk_score)).toFixed(1)} / 100 · Planning estimate{' '}
          {cash(total(d.plans.map((p) => p.quantity * p.unit_cost_inr)))}
        </p>
        <Table headers={['Road', 'Section', 'Score', 'Confidence', 'Passes', 'Flags', 'Decision']}>
          {d.segments.map((s) => (
            <tr key={s.id}>
              <td>{s.road}</td>
              <td>{shortID(s.id)}</td>
              <td>{s.risk_score}</td>
              <td>{s.confidence}%</td>
              <td>{d.risks.find((r) => r.segment_id === s.id)?.passes}</td>
              <td>{d.events.filter((e) => e.segment_id === s.id).length}</td>
              <td>{d.plans.find((p) => p.segment_id === s.id)?.status || 'Monitor'}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Trend data={d} />
      <Card title="Deployment outcomes">
        <Table headers={['Node', 'Samples', 'Before P85', 'After P85', 'Change in mean', 'Source']}>
          {d.verification.map((v) => (
            <tr key={v.id}>
              <td>{d.devices.find((n) => n.id === v.device_id)?.code}</td>
              <td>
                {v.before.n} / {v.after.n}
              </td>
              <td>{v.before.p85} km/h</td>
              <td>{v.after.p85} km/h</td>
              <td>{(v.after.mean - v.before.mean).toFixed(1)} km/h</td>
              <td>{v.source}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Simulation limits">
        <p>
          Priority combines speed exposure, conflict indicators, visibility, geometry and repeat
          evidence. Confidence tracks coverage. Inspect each site before deployment.
        </p>
        <a href="#impact">
          View speed distributions <ArrowUpRight />
        </a>
      </Card>
    </div>
  )
}
