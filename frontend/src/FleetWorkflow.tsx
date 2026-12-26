import { useState } from 'react'
import { Button, Badge, Card, Empty, Table } from './ui'
import { auditTitle, type Workspace } from './domain'

export function FleetWorkflow({ data, mutate, session }: Workspace) {
  const [vehicleId, setVehicle] = useState(0)
  const vehicle = data.vehicles.find((v) => v.id === vehicleId)
  const corridors = [...new Set(data.segments.map((s) => s.corridor))]
  const vehicles = data.vehicles.filter((v) => v.status === 'Active')
  const [selected, setSelected] = useState(vehicles[0]?.id ?? 0)
  const selectedVehicle = vehicles.find((v) => v.id === selected)
  return (
    <div className="stack">
      <Card
        title="Fleet registry"
        action={
          <select
            aria-label="Select vehicle to edit"
            value={vehicleId}
            onChange={(e) => setVehicle(+e.target.value)}
          >
            <option value={0}>Add vehicle</option>
            {data.vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.code}
              </option>
            ))}
          </select>
        }
      >
        <form
          key={vehicleId}
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            void mutate(
              vehicle ? '/fleet/' + vehicle.id : '/fleet',
              Object.fromEntries(new FormData(e.currentTarget)),
              vehicle ? 'PUT' : 'POST',
            )
          }}
        >
          <label>
            Vehicle identifier
            <input required name="code" defaultValue={vehicle?.code} minLength={2} maxLength={40} />
          </label>
          <label>
            Category
            <select name="kind" defaultValue={vehicle?.kind}>
              <option>Government bus</option>
              <option>Police patrol</option>
            </select>
          </label>
          <label>
            Camera
            <input name="camera" defaultValue={vehicle?.camera ?? ''} maxLength={80} />
          </label>
          <label>
            Corridor
            <select name="corridor" defaultValue={vehicle?.corridor}>
              {corridors.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={vehicle?.status}>
              <option>Active</option>
              <option>Maintenance</option>
              <option>Retired</option>
            </select>
          </label>
          <Button>{vehicle ? 'Save vehicle' : 'Register vehicle'}</Button>
        </form>
        <Table headers={['Vehicle', 'Camera', 'Status', 'Corridor', 'Last sync', 'Audits']}>
          {data.vehicles.map((v) => (
            <tr key={v.id}>
              <td>
                {v.code} · {v.kind}
              </td>
              <td>{v.camera || 'Unassigned'}</td>
              <td>{v.status}</td>
              <td>{v.corridor}</td>
              <td>{v.last_sync?.slice(0, 16).replace('T', ' ') || 'No file sync'}</td>
              <td>{data.audits.filter((a) => a.vehicle_id === v.id).length}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card
        title="Start an audit"
        action={<Badge>{session.demo ? 'SIMULATED_TELEMETRY' : 'VIDEO_INFERENCE'}</Badge>}
      >
        {!data.health.evidence_uploads ? (
          <p className="note">{data.health.evidence_notice}</p>
        ) : session.demo ? (
          <div className="stack">
            <p>
              Run local OpenCV on a generated optics clip with a simulated GPS trace. The exercise shows
              real image processing on synthetic input. Road-user counts in the scenario remain
              simulated.
            </p>
            <div className="row">
              <Button className="primary" onClick={() => mutate('/audits/demo')}>
                Process Audit Footage
              </Button>
              <a href="#analysis">Open AI evidence</a>
              <a href="#map?gps=1">View GPS traces</a>
            </div>
          </div>
        ) : (
          <form
            className="auditGrid"
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const body = new FormData(form)
              body.set('captured_at', new Date(String(body.get('captured_at'))).toISOString())
              body.set('redact', String(body.has('redact')))
              if (!(body.get('gps') as File).size) body.delete('gps')
              if (await mutate('/audits/submit', body)) form.reset()
            }}
          >
            <label>
              Audit name
              <input name="name" minLength={2} maxLength={120} required />
            </label>
            <label>
              Vehicle
              <select
                name="vehicle_id"
                value={selected}
                onChange={(e) => setSelected(+e.target.value)}
                required
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Assigned corridor
              <input name="corridor" readOnly value={selectedVehicle?.corridor || ''} />
            </label>
            <label>
              Capture start · local clock
              <input name="captured_at" type="datetime-local" required />
            </label>
            <label>
              Frames per second
              <input name="sample_fps" type="number" min={5} max={10} defaultValue={5} required />
            </label>
            <label>
              Visibility flag threshold
              <input name="cutoff" type="number" min={10} max={90} defaultValue={55} required />
            </label>
            <label>
              Evidence retention · days
              <input name="retention_days" type="number" min={1} max={365} defaultValue={30} required />
            </label>
            <label>
              Outward-facing clip
              <input name="file" type="file" accept=".mp4,.avi,.mov,.mkv,.webm" required />
            </label>
            <label>
              GPS track · optional
              <input name="gps" type="file" accept=".csv,.gpx" />
            </label>
            <label className="row">
              <input type="checkbox" name="redact" defaultChecked /> Pixelate derived evidence images
            </label>
            <Button className="primary" disabled={!selectedVehicle}>
              Upload and queue analysis
            </Button>
            <p>
              Confirm the start time matches the video. GPS CSV requires timestamp, latitude and
              longitude. Include a UTC offset on every GPS timestamp.
            </p>
          </form>
        )}
      </Card>
      <Card title="Uploaded audit status">
        {data.audits.filter((a) => a.source === 'VIDEO_INFERENCE').length ? (
          <Table headers={['Audit', 'Source', 'Status', 'Progress', 'Result']}>
            {data.audits
              .filter((a) => a.source === 'VIDEO_INFERENCE')
              .map((a) => {
                const job = data.jobs.find((j) => j.audit_id === a.id)
                const result = JSON.parse(a.result_json || '{}')
                return (
                  <tr key={a.id}>
                    <td>{auditTitle(a)}</td>
                    <td>{a.source}</td>
                    <td>{a.status}</td>
                    <td>{job?.progress ?? 0}%</td>
                    <td>
                      {result.error ||
                        (result.sampled_frames
                          ? result.sampled_frames +
                            ' frames · ' +
                            (result.inference === 'MODEL_UNAVAILABLE'
                              ? 'photometry only'
                              : (result.detection_count ?? '—') + ' detections')
                          : 'Awaiting result')}
                      {a.status === 'FAILED' && a.captured_at && session.role !== 'Viewer' && (
                        <Button onClick={() => mutate('/audits/' + a.id + '/retry')}>
                          Retry analysis
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
          </Table>
        ) : (
          <Empty>Local uploads and job progress will appear here.</Empty>
        )}
      </Card>
    </div>
  )
}

export function EvidenceArchive({ data, mutate, session }: Workspace) {
  const [id, select] = useState(0)
  const uploads = data.audits.filter(
    (a) => a.source === 'VIDEO_INFERENCE' && a.status !== 'EVIDENCE REMOVED',
  )
  const audit = uploads.find((a) => a.id === id) ?? uploads[0]
  const [confirm, setConfirm] = useState<number>()
  const rows = data.frames.filter((f) => f.audit_id === audit?.id)
  if (!audit) return null
  return (
    <Card
      title="Audit evidence archive"
      action={
        <select
          aria-label="Select audit evidence"
          value={audit.id}
          onChange={(e) => select(+e.target.value)}
        >
          {uploads.map((a) => (
            <option key={a.id} value={a.id}>
              {auditTitle(a)}
            </option>
          ))}
        </select>
      }
    >
      <div className="row">
        <Badge>{audit.source}</Badge>
        {data.assets.some(
          (asset) => asset.audit_id === audit.id && asset.source === 'SIMULATED_TELEMETRY',
        ) && <Badge>Synthetic input · SIMULATED_TELEMETRY</Badge>}
        {session.role !== 'Viewer' && (
          <>
            <a
              className="btn"
              href={'/api/audits/' + audit.id + '/video'}
              target="_blank"
              rel="noreferrer"
            >
              Open authorised video
            </a>
            {session.role !== 'Field Engineer' && (
              <Button onClick={() => setConfirm(audit.id)}>Delete evidence files</Button>
            )}
          </>
        )}
      </div>
      {confirm === audit.id && (
        <div className="note">
          Delete the original video, GPS file and derived images for this audit? Summary and review
          history are retained.
          <div className="row">
            <Button
              className="danger"
              onClick={() => mutate('/audits/' + audit.id + '/evidence', undefined, 'DELETE')}
            >
              Delete files
            </Button>
            <Button onClick={() => setConfirm(undefined)}>Cancel</Button>
          </div>
        </div>
      )}
      <p>
        Retention setting {audit.retention_days} days · Capture {audit.captured_at || 'Unspecified'} ·{' '}
        {audit.redact ? 'Pixelated evidence' : 'Original derived images'}
      </p>
      <div className="triple">
        {rows
          .filter(() => audit.redact || session.role !== 'Viewer')
          .slice(0, 18)
          .map((f) => (
            <article key={f.id} className="line">
              <img
                className="evidenceImage"
                loading="lazy"
                src={'/api/evidence/' + f.id + '/image'}
                alt={'Audit frame ' + f.offset_seconds + ' seconds'}
              />
              <strong>{f.finding}</strong>
              <p>
                {f.offset_seconds}s · {f.engine} · {f.timestamp.slice(0, 19)} UTC
              </p>
              <p>
                {f.positioning
                  ? f.positioning.latitude.toFixed(5) +
                    ', ' +
                    f.positioning.longitude.toFixed(5) +
                    ' · ' +
                    (f.positioning.accuracy_m ?? 'unknown') +
                    ' m accuracy'
                  : 'GPS position unavailable'}{' '}
                · {f.segment_id || 'No road association'}
              </p>
              <p>
                {f.engine === 'OpenCV' ? 'Photometry' : f.tracks.length + ' objects'} · Visibility{' '}
                {f.metrics.visibility}/100 · Glare pixel ratio {f.metrics.glare}
              </p>
            </article>
          ))}
      </div>
      {!rows.length && <Empty>Evidence frames will appear after a queued audit completes.</Empty>}
    </Card>
  )
}
