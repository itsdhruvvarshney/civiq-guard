import { useState } from 'react'
import { ArrowUpRight, Upload, Check, X } from 'lucide-react'
import { date, clock, total, mean, type Workspace } from './domain'
import { Table, Button, Badge, Card, Empty, Bar } from './ui'
export { Risk } from './Risk'

export function Fleet({ data: d }: Workspace) {
  const [filter, choose] = useState('')
  const [vehicle, select] = useState('')
  const rows = d.observations.filter(
    (o) =>
      (!filter || o.light === filter) &&
      (!vehicle || d.audits.find((a) => a.id === o.audit_id)?.vehicle_id === +vehicle),
  )
  return (
    <div className="stack">
      <div className="triple">
        {d.vehicles.map((v) => {
          const passes = d.audits.filter((a) => a.vehicle_id === v.id)
          return (
            <button
              className={'stat ' + (String(v.id) === vehicle ? 'chosen' : '')}
              key={v.id}
              onClick={() => select(String(v.id) === vehicle ? '' : String(v.id))}
            >
              <h2>{v.code}</h2>
              <p>
                {v.kind} · {passes.length} passes
              </p>
              <p>
                {
                  new Set(
                    d.observations
                      .filter((o) => passes.some((p) => p.id === o.audit_id))
                      .map((o) => o.segment_id),
                  ).size
                }{' '}
                segments · Outward camera
              </p>
            </button>
          )
        })}
      </div>
      <Card
        title={'Pass history · ' + rows.length}
        action={
          <div className="row">
            <select aria-label="Vehicle" value={vehicle} onChange={(e) => select(e.target.value)}>
              <option value="">All vehicles</option>
              {d.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.code}
                </option>
              ))}
            </select>
            <select aria-label="Light" value={filter} onChange={(e) => choose(e.target.value)}>
              <option value="">Day & night</option>
              <option>Day</option>
              <option>Night</option>
            </select>
          </div>
        }
      >
        <p>
          Simulated GPS and clip metadata · Counts per pass may include the same user on another pass.
        </p>
        <Table
          headers={[
            'Vehicle / clip',
            'Segment',
            'Pass · IST',
            'GPS · lat, lon',
            'Window',
            'Visibility',
            'Users',
            'Flags',
          ]}
        >
          {rows.map((o) => {
            const audit = d.audits.find((a) => a.id === o.audit_id)!
            return (
              <tr key={o.id}>
                <td>
                  <b>{d.vehicles.find((v) => v.id === audit.vehicle_id)?.code}</b>
                  <p>{audit.original_filename}</p>
                </td>
                <td>{d.segments.find((s) => s.id === o.segment_id)?.road}</td>
                <td>
                  {date(o.observed_at)} · {clock(o.observed_at)}
                </td>
                <td>
                  {o.latitude}, {o.longitude}
                </td>
                <td>{o.light}</td>
                <td>{o.visibility}/100</td>
                <td>{total(Object.values(o.classes))}</td>
                <td>{d.events.filter((e) => e.observation_id === o.id).length}</td>
              </tr>
            )
          })}
        </Table>
        {!rows.length && <Empty>No passes match this filter.</Empty>}
      </Card>
    </div>
  )
}

function Video({ data: d, mutate }: Workspace) {
  const [chosen, setChosen] = useState(0)
  const uploads = d.audits.filter((a) => a.source === 'VIDEO_INFERENCE')
  const audit = uploads.find((a) => a.id === chosen) ?? uploads[0]
  const result: {
    error?: string
    metrics?: Record<string, number>
    sampled_frames: number
    visibility_indicator_0_100: number
    interpretation?: string
    road_user_detection?: {
      engine: string
      unique_track_ids: number
      detection_counts_by_class: Record<string, number>
      notice: string
    }
  } = JSON.parse(audit?.result_json || '{}')
  const asset = d.assets.find((a) => a.audit_id === audit?.id)
  const latest = d.jobs.find((j) => j.audit_id === audit?.id)
  const detection = result.road_user_detection
  if (!d.health.evidence_uploads) {
    return (
      <Card title="Video evidence">
        <p className="note">{d.health.evidence_notice}</p>
      </Card>
    )
  }
  return (
    <Card title="Local video screening" action={<Badge>VIDEO_INFERENCE</Badge>}>
      <div className="stack">
        <p>
          Use an authorised outward-facing clip up to 250 MB. Local uploads stay separate from scenario
          scoring.
        </p>
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            if (await mutate('/audits/upload', new FormData(form))) {
              setChosen(0)
              form.reset()
            }
          }}
        >
          <input
            type="file"
            required
            name="file"
            aria-label="Local clip"
            accept=".avi,.mp4,.mov,.mkv,.webm"
          />
          <Button className="primary">
            <Upload /> Upload
          </Button>
        </form>
        {audit ? (
          <>
            <select
              aria-label="Uploaded clip"
              value={audit.id}
              onChange={(e) => setChosen(+e.target.value)}
            >
              {uploads.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.id} · {a.original_filename} · {a.status}
                </option>
              ))}
            </select>
            <p>
              {asset?.size_bytes} bytes ·{' '}
              {latest ? latest.engine + ' · ' + latest.status : 'Ready for analysis'}
            </p>
            <div className="row">
              <Button onClick={() => mutate('/audits/' + audit.id + '/analyse')}>Run OpenCV</Button>
              {d.health.yolo_available && (
                <Button onClick={() => mutate('/audits/' + audit.id + '/detect')}>
                  Run YOLO + ByteTrack
                </Button>
              )}
            </div>
            {result.error && <p role="alert">{result.error}</p>}
            {result.metrics && <p>OpenCV · Measured from the uploaded clip · VIDEO_INFERENCE</p>}
            {result.metrics && (
              <>
                <Bar
                  label={'Visibility indicator · ' + result.sampled_frames + ' samples'}
                  value={result.visibility_indicator_0_100}
                />
                {Object.entries(result.metrics as Record<string, number>).map(([name, v]) => (
                  <div className="line flex" key={name}>
                    {name.replaceAll('_', ' ')}
                    <b>{v}</b>
                  </div>
                ))}
                <p>{result.interpretation}</p>
              </>
            )}
            {detection && (
              <div className="note">
                {detection.engine} · {detection.unique_track_ids} unique tracks
                <p>{JSON.stringify(detection.detection_counts_by_class)}</p>
                {detection.notice}
              </div>
            )}
          </>
        ) : (
          <Empty>Choose a local clip to measure visibility.</Empty>
        )}
        <div className="note">
          {d.health.yolo_note}{' '}
          {!d.health.yolo_available && (
            <a href="#fleet">
              Browse simulated passes <ArrowUpRight />
            </a>
          )}
        </div>
      </div>
    </Card>
  )
}

export function Analysis(workspace: Workspace) {
  const { data: d, mutate } = workspace
  const [filter, setFilter] = useState('Pending')
  const rows = d.events.filter(
    (e) => filter === 'All' || (filter === 'Pending' ? !e.reviewer_id : e.reviewer_id),
  )
  const classes = [...new Set(d.detections.filter((e) => e.observation_id).map((e) => e.category))]
  return (
    <div className="stack">
      <div className="pair">
        <Video {...workspace} />
        <Card title="Scenario evidence" action={<Badge>Simulated</Badge>}>
          <p>Generated event metadata · No model inference on these passes</p>
          {['Day', 'Night'].map((label) => (
            <Bar
              key={label}
              label={label + ' visibility index'}
              value={Math.round(
                mean(d.observations.filter((o) => o.light === label).map((o) => o.visibility)),
              )}
            />
          ))}
          <h3>Road user observations</h3>
          {classes.map((c) => (
            <div className="line flex" key={c}>
              {c}
              <b>
                {total(
                  d.detections.filter((e) => e.observation_id && e.category === c).map((e) => e.count),
                )}
              </b>
            </div>
          ))}
        </Card>
      </div>
      <Card
        title={'Event review · ' + rows.length}
        action={
          <select aria-label="Review status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>Pending</option>
            <option>Reviewed</option>
            <option>All</option>
          </select>
        }
      >
        <p>
          HUMAN_VERIFIED decisions describe the operator’s assessment of a simulated flag. Original
          scores stay reproducible.
        </p>
        {rows.map((row) => (
          <div key={row.id} className="line flex">
            <div>
              <strong>
                {d.segments.find((s) => s.id === row.segment_id)?.road} · {row.event_type}
              </strong>
              <p>
                {date(row.observed_at)} · {clock(row.observed_at)} IST ·{' '}
                {Math.round(row.confidence * 100)}% · {row.description}
              </p>
              {row.reviewer_id && <Badge>{row.verified ? 'Confirmed' : 'Dismissed'}</Badge>}
            </div>
            <div className="row">
              {['CONFIRMED', 'DISMISSED']
                .filter((decision) => !row.reviewer_id || row.verified !== (decision === 'CONFIRMED'))
                .map((decision) => (
                  <Button
                    key={decision}
                    onClick={() => mutate('/events/' + row.id, { decision }, 'PATCH')}
                  >
                    {decision === 'CONFIRMED' ? (
                      <>
                        <Check /> Confirm
                      </>
                    ) : (
                      <>
                        <X /> Dismiss
                      </>
                    )}
                  </Button>
                ))}
            </div>
          </div>
        ))}
        {!rows.length && <Empty>No events match this review filter.</Empty>}
      </Card>
    </div>
  )
}
