import { useState } from 'react'
import { request } from './api'
import type { Workspace } from './domain'
import { Badge, Button, Card, Empty, Table } from './ui'

export function Events({ data, mutate }: Workspace) {
  const [kind, choose] = useState('')
  const [state, setState] = useState('')
  const [selected, select] = useState(0)
  const rows = data.events.filter(
    (e) => (!kind || e.event_type === kind) && (!state || e.state === state),
  )
  const event = rows.find((e) => e.id === selected) ?? rows[0]
  const frame =
    event &&
    data.frames.find(
      (f) =>
        f.timestamp === event.observed_at &&
        f.segment_id === event.segment_id &&
        f.finding === event.event_type,
    )
  return (
    <Card
      title="Operational event centre"
      action={
        <div className="row">
          <select aria-label="Event category" value={kind} onChange={(e) => choose(e.target.value)}>
            <option value="">All event types</option>
            {[...new Set(data.events.map((e) => e.event_type))].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Event review state"
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="">All states</option>
            {[...new Set(data.events.map((e) => e.state))].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
      }
    >
      {event ? (
        <form
          key={event.id + event.modified_at}
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void mutate(
              '/events/' + event.id,
              Object.fromEntries(new FormData(e.currentTarget)),
              'PATCH',
            )
          }}
        >
          <label>
            Event
            <select value={event.id} onChange={(e) => select(+e.target.value)}>
              {rows.map((e) => (
                <option key={e.id} value={e.id}>
                  #{e.id} · {e.event_type} ·{' '}
                  {data.segments.find((s) => s.id === e.segment_id)?.road || 'Unassigned'}
                </option>
              ))}
            </select>
          </label>
          <div className="flex">
            <strong>{event.description}</strong>
            <Badge>{event.source}</Badge>
          </div>
          <p>
            {event.observed_at.slice(0, 19)} · {event.state} · {Math.round(event.confidence * 100)}%
            signal confidence
          </p>
          {frame && (
            <a href={'/api/evidence/' + frame.id + '/image'} target="_blank" rel="noreferrer">
              View supporting frame · Audit {frame.audit_id}
            </a>
          )}
          {event.segment_id && (
            <a href={'#map?segment=' + encodeURIComponent(event.segment_id)}>Open segment evidence</a>
          )}
          <div className="row">
            <label>
              Assignee
              <input name="assignee" defaultValue={event.assignee || ''} maxLength={80} />
            </label>
            <label>
              Decision
              <select name="decision">
                <option value="ASSIGNED">Update assignment</option>
                <option value="CONFIRMED">Accept</option>
                <option value="DISMISSED">Reject</option>
                <option value="FLAGGED">Flag for inspection</option>
              </select>
            </label>
          </div>
          <label>
            Reviewer notes
            <textarea name="notes" maxLength={1000} />
          </label>
          <Button>Save event decision</Button>
          <Table headers={['Date', 'Decision', 'Reviewer ID', 'Notes', 'Source']}>
            {data.reviews
              .filter((r) => r.event_id === event.id)
              .map((r) => (
                <tr key={r.id}>
                  <td>{r.created_at.slice(0, 19)}</td>
                  <td>{r.decision}</td>
                  <td>{r.user_id}</td>
                  <td>{r.notes || '—'}</td>
                  <td>{r.source}</td>
                </tr>
              ))}
          </Table>
        </form>
      ) : (
        <Empty>No events match the current filters.</Empty>
      )}
    </Card>
  )
}

interface PeriodStats {
  n: number
  mean: number | null
  p85: number | null
  above: number
  passes: number
  flags: number
  bins: number[]
  visibility: number | null
}
interface Comparison {
  before: PeriodStats
  after: PeriodStats
  source: string
  sources: { radar: string; audit: string }
  confidence: string
  missing: string[]
  threshold: number
  notice: string
}
export function ComparePeriods({ data }: Workspace) {
  const [result, setResult] = useState<Comparison>()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Card title="Compare observation periods">
      <form
        className="auditGrid"
        onSubmit={async (e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const segment = fields.get('segment')
          fields.delete('segment')
          setBusy(true)
          setStatus('')
          setResult(undefined)
          try {
            setResult(
              await request<Comparison>(
                '/impact/' + segment + '/compare',
                'POST',
                Object.fromEntries(fields),
                data.active,
              ),
            )
          } catch (error) {
            setStatus((error as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          Segment
          <select name="segment">
            {data.segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.road}
              </option>
            ))}
          </select>
        </label>
        <label>
          Baseline start
          <input name="before_start" type="datetime-local" defaultValue="2025-11-03T00:00" required />
        </label>
        <label>
          Intervention boundary
          <input name="boundary" type="datetime-local" defaultValue="2025-11-06T00:00" required />
        </label>
        <label>
          Follow-up end
          <input name="after_end" type="datetime-local" defaultValue="2025-11-11T00:00" required />
        </label>
        <Button disabled={busy}>{busy ? 'Comparing…' : 'Compare periods'}</Button>
      </form>
      <p>Simulation windows use scenario time in IST. Physical and video evidence use UTC boundaries.</p>
      {status && <p role="alert">{status}</p>}
      {result && (
        <>
          <p>
            {result.confidence} comparison · Threshold {result.threshold} km/h
          </p>
          <p>
            Radar selection {result.sources.radar} · Audit and visibility selection{' '}
            {result.sources.audit}
          </p>
          {!!(result.before.n + result.after.n) && (
            <Table headers={['Radar speed band', 'Before samples', 'After samples']}>
              {result.before.bins.map((value, index) => (
                <tr key={index}>
                  <td>{index === 6 ? '120+' : index * 20 + '–' + (index * 20 + 19)} km/h</td>
                  <td>{value}</td>
                  <td>{result.after.bins[index]}</td>
                </tr>
              ))}
            </Table>
          )}
          <Table headers={['Measure', 'Before', 'After', 'Change']}>
            {(
              [
                ['Radar sample count', 'n'],
                ['Mean km/h', 'mean'],
                ['P85 km/h', 'p85'],
                ['Over threshold', 'above'],
                ['Audit coverage', 'passes'],
                ['Conflict candidates', 'flags'],
                ['Night visibility index', 'visibility'],
              ] as const
            ).map(([label, key]) => {
              const a = result.before[key],
                b = result.after[key]
              return (
                <tr key={key}>
                  <td>{label}</td>
                  <td>{a ?? 'Unavailable'}</td>
                  <td>{b ?? 'Unavailable'}</td>
                  <td>{a && b !== null ? (((b - a) * 100) / a).toFixed(1) + '%' : '—'}</td>
                </tr>
              )
            })}
          </Table>
          {result.before.passes > 0 && result.after.passes > 0 && (
            <p>
              Conflict candidates per covered audit or pass ·{' '}
              {(result.before.flags / result.before.passes).toFixed(2)} before ·{' '}
              {(result.after.flags / result.after.passes).toFixed(2)} after
            </p>
          )}
          <p>
            {result.notice}{' '}
            {result.missing.length ? 'Missing measures · ' + result.missing.join(', ') : ''}
          </p>
        </>
      )}
    </Card>
  )
}
