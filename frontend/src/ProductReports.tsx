import { useState } from 'react'
import { Badge, Card, Empty, Table } from './ui'
import { auditTitle, type Workspace } from './domain'
import { speedRows } from './Speed'

const reports = ['assessment', 'audit', 'speed', 'device', 'intervention', 'impact'] as const
export function ProductReports({ data }: Workspace) {
  const [kind, choose] = useState<(typeof reports)[number]>('assessment')
  const rows: Record<typeof kind, (string | number | null | undefined)[][]> = {
    assessment: data.segments.map((s) => [s.road, s.risk_level, s.risk_score, s.source]),
    audit: data.audits.map((a) => [auditTitle(a), a.status, a.captured_at || a.uploaded_at, a.source]),
    speed: speedRows(data).map((r) => [r.segment, r.speed + ' km/h', r.at, r.source]),
    device: data.devices.map((d) => [d.code, d.state, d.heartbeat, d.source]),
    intervention: data.plans.map((p) => [p.title, p.status, p.assignee ?? 'Unassigned', p.source]),
    impact: data.verification.map((v) => [
      'Intervention ' + v.intervention_id,
      String(v.before.mean ?? 'Unavailable'),
      String(v.after.mean ?? 'Unavailable'),
      v.source,
    ]),
  }
  const headers = {
    assessment: ['Road', 'Priority', 'Screening score', 'Source'],
    audit: ['Audit', 'Status', 'Capture/upload', 'Source'],
    speed: ['Segment', 'Speed', 'Timestamp', 'Source'],
    device: ['Device', 'State', 'Heartbeat', 'Registry source'],
    intervention: ['Plan', 'Status', 'Assignee', 'Source'],
    impact: ['Plan', 'Before mean km/h', 'After mean km/h', 'Source'],
  }
  return (
    <div className="stack">
      <Card title="Report preview" action={<Badge>Run {data.active}</Badge>}>
        <div className="row">
          <label>
            Report family
            <select value={kind} onChange={(e) => choose(e.target.value as typeof kind)}>
              {reports.map((r) => (
                <option key={r} value={r}>
                  {r[0].toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <a
            className="btn primary"
            href={'/api/reports/' + kind + '/csv?run_id=' + data.active}
            download
          >
            Download CSV
          </a>
          <a className="btn" href={'/api/reports/' + kind + '/pdf?run_id=' + data.active} download>
            Download PDF
          </a>
        </div>
        <p>
          {rows[kind].length.toLocaleString('en-IN')} records · Scenario {data.active} · Source recorded
          per row
        </p>
        <p>
          Screening measures and period differences support engineering review. Field verification is
          required for deployment and treatment evaluation.
        </p>
        <Table headers={headers[kind]}>
          {rows[kind].map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>
                  {j === r.length - 1 && typeof v === 'string' ? <Badge>{v}</Badge> : (v ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </Table>
        {!rows[kind].length && <Empty>No records for this report family.</Empty>}
      </Card>
    </div>
  )
}
