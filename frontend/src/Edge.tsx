import { useEffect, useState } from 'react'
import { request } from './api'
import type { DeviceView, GatewayReadingView } from './contracts'
import { type Workspace } from './domain'
import { Badge, Button, Card, Empty, Table } from './ui'

interface SerialStatus {
  state: string
  configuration_issue: string
  detail: string
  raw_hex: string
}

export function deviceStatus(node: DeviceView) {
  if (node.installation === 'Maintenance') return 'Maintenance'
  if (node.connection === 'Simulator') return node.state === 'Disconnected' ? 'Offline' : 'Simulated'
  if (!node.heartbeat) return 'Unconfigured'
  const time = Date.parse(node.heartbeat.endsWith('Z') ? node.heartbeat : node.heartbeat + 'Z')
  return Date.now() - time < 120000 ? 'Online' : 'Offline'
}
export function Edge({ data, mutate, session }: Workspace) {
  const [id, choose] = useState(0)
  const [diag, show] = useState(false)
  const [packets, update] = useState<(GatewayReadingView & { raw?: string })[]>([])
  const [error, setError] = useState('')
  const node = data.devices.find((d) => d.id === id)
  const [serial, setSerial] = useState<SerialStatus>()
  const connectionPath = '/gateway/devices/' + id + '/connection'
  useEffect(() => {
    setSerial(undefined)
    if (!node || node.connection === 'Simulator') return
    let current = true
    const observe = () =>
      request<SerialStatus>(connectionPath, 'GET', undefined, data.active)
        .then((value) => {
          if (current) setSerial(value)
        })
        .catch((error) => {
          if (current) setError(error.message)
        })
    void observe()
    const interval = window.setInterval(observe, 2000)
    return () => {
      current = false
      window.clearInterval(interval)
    }
  }, [node?.id, node?.connection, connectionPath, data.active])
  const [design, setDesign] = useState({ wh: 212, ah: 17, load: 8, panel: 30, sun: 4 })
  const power = (key: keyof typeof design, value: string) =>
    setDesign((d) => ({ ...d, [key]: Math.max(0, Number(value)) }))
  const latest = data.gateway_readings.find((r) => r.device_id === id)
  const historical = data.telemetry.find((r) => r.device_id === id)
  const solar = data.solar.find((s) => s.telemetry_id === historical?.id)
  const readings = latest?.readings
  const soc =
    readings?.battery_soc_pct ?? (node?.connection === 'Simulator' ? solar?.battery_pct : undefined)
  const remaining = soc === undefined || !node ? undefined : (node.battery_wh * soc) / 100
  const load = readings?.load_power_w || 0
  useEffect(() => {
    if (!diag || !id) return
    setError('')
    request<(GatewayReadingView & { raw?: string })[]>('/devices/' + id + '/diagnostics')
      .then(update)
      .catch((e) => setError(e.message))
  }, [id, diag, latest?.id])
  return (
    <div className="stack">
      <Card
        title="Device registry"
        action={
          <select
            aria-label="Select device"
            value={id}
            onChange={(e) => {
              choose(+e.target.value)
              show(false)
              update([])
            }}
          >
            <option value={0}>Register node</option>
            {data.devices.map((d) => (
              <option value={d.id} key={d.id}>
                {d.name || d.code}
              </option>
            ))}
          </select>
        }
      >
        <form
          key={id}
          className="auditGrid"
          onSubmit={(e) => {
            e.preventDefault()
            const fields = Object.fromEntries(new FormData(e.currentTarget))
            const numeric = ['latitude', 'longitude', 'battery_wh', 'battery_ah', 'load_w', 'panel_w']
            const body = Object.fromEntries(
              Object.entries(fields).map(([k, v]) => [
                k,
                numeric.includes(k) ? (v === '' ? null : Number(v)) : v,
              ]),
            )
            void mutate(node ? '/devices/' + id : '/devices', body, node ? 'PUT' : 'POST')
          }}
        >
          <label>
            Device ID
            <input name="code" required defaultValue={node?.code} minLength={2} maxLength={48} />
          </label>
          <label>
            Device name
            <input
              name="name"
              required
              minLength={2}
              maxLength={100}
              defaultValue={node?.name || node?.code}
            />
          </label>
          <label>
            Segment
            <select name="segment_id" defaultValue={node?.segment_id}>
              {data.segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.road}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hardware model
            <input name="model" required defaultValue={node?.model || 'HLK-LD2415H'} />
          </label>
          <label>
            Firmware
            <input name="firmware" defaultValue={node?.firmware || ''} />
          </label>
          <label>
            Operating mode
            <select name="mode" defaultValue={node?.mode}>
              <option>Survey</option>
              <option>Feedback</option>
            </select>
          </label>
          <label>
            Connection
            <select name="connection" defaultValue={node?.connection}>
              <option>Simulator</option>
              {!session.demo && data.health.physical_devices && (
                <>
                  <option>UART</option>
                  <option>RS485</option>
                  <option>ESP32</option>
                </>
              )}
            </select>
          </label>
          <label>
            Installation
            <select name="installation" defaultValue={node?.installation}>
              <option>Survey</option>
              <option>Installed</option>
              <option>Maintenance</option>
            </select>
          </label>
          <label>
            Latitude
            <input
              type="number"
              name="latitude"
              step="any"
              min={-90}
              max={90}
              defaultValue={node?.latitude ?? ''}
            />
          </label>
          <label>
            Longitude
            <input
              type="number"
              name="longitude"
              step="any"
              min={-180}
              max={180}
              defaultValue={node?.longitude ?? ''}
            />
          </label>
          {(
            [
              ['battery_wh', 'Battery capacity · Wh', 212],
              ['battery_ah', 'Battery rating · Ah', 17],
              ['load_w', 'Design load · W', 8],
              ['panel_w', 'Panel rating · W', 30],
            ] as const
          ).map(([key, label, value]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                type="number"
                step=".1"
                min={key === 'panel_w' ? 0 : 0.1}
                required
                defaultValue={node?.[key] ?? value}
              />
            </label>
          ))}
          <Button className="primary">{node ? 'Save device' : 'Register device'}</Button>
        </form>
      </Card>
      <Card title="Device inventory">
        <Table headers={['Node', 'Transport', 'Operating state', 'Installation', 'Heartbeat', 'Source']}>
          {data.devices.map((d) => (
            <tr key={d.id}>
              <td>
                <button onClick={() => choose(d.id)}>{d.name || d.code}</button>
              </td>
              <td>{d.connection}</td>
              <td>
                {deviceStatus(d)} · {d.state}
              </td>
              <td>{d.installation}</td>
              <td>{d.heartbeat?.slice(0, 19) || 'Awaiting heartbeat'}</td>
              <td>{d.source}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {node && (
        <Card
          title={node.name || node.code}
          action={
            <Badge>
              {node.connection === 'Simulator' ? 'SIMULATED_TELEMETRY' : 'Physical transport'}
            </Badge>
          }
        >
          {node.connection === 'Simulator' ? (
            <div className="stack">
              <div className="row">
                {(node.state === 'Disconnected'
                  ? ['Reconnect']
                  : ['Start', 'Pause', 'Stop', 'Disconnect']
                ).map((action) => (
                  <Button
                    key={action}
                    onClick={() => mutate('/devices/' + id + '/simulation', { action })}
                  >
                    {action}
                  </Button>
                ))}
              </div>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  void mutate('/devices/' + id + '/simulation', {
                    action: 'Inject',
                    speed: Number(new FormData(e.currentTarget).get('speed')),
                  })
                }}
              >
                <label>
                  Simulated speed · km/h
                  <input name="speed" type="number" min={0} max={350} step=".1" required />
                </label>
                <Button disabled={node.state === 'Disconnected'}>Inject speed event</Button>
              </form>
            </div>
          ) : (
            <div className="stack">
              <div className="row">
                <Badge>{serial?.state || 'Checking transport'}</Badge>
                <Button
                  disabled={Boolean(serial?.configuration_issue)}
                  onClick={() => mutate(connectionPath, { action: 'Connect' })}
                >
                  Connect serial monitor
                </Button>
                <Button onClick={() => mutate(connectionPath, { action: 'Disconnect' })}>
                  Disconnect
                </Button>
                <Button
                  disabled={Boolean(serial?.configuration_issue)}
                  onClick={() => mutate('/gateway/devices/' + id + '/read')}
                >
                  Capture serial reading
                </Button>
              </div>
              {(serial?.configuration_issue || serial?.detail || error) && (
                <p role="status">{serial?.configuration_issue || serial?.detail || error}</p>
              )}
              {serial?.raw_hex && (
                <details>
                  <summary>Latest raw serial bytes</summary>
                  <code>{serial.raw_hex}</code>
                </details>
              )}
            </div>
          )}
          <div className="figures">
            {[
              ['Battery voltage', readings?.battery_voltage_v, ' V'],
              [
                'State of charge',
                readings?.battery_soc_pct ??
                  (node.connection === 'Simulator' ? solar?.battery_pct : undefined),
                '%',
              ],
              [
                'Solar generation',
                readings?.solar_power_w ?? (node.connection === 'Simulator' ? solar?.watts : undefined),
                ' W',
              ],
              ['Load power', readings?.load_power_w, ' W'],
              ['Estimated energy from rated capacity', remaining?.toFixed(1), ' Wh'],
              [
                'Estimated autonomy at observed load',
                remaining !== undefined && load > 0 ? (remaining / load).toFixed(1) : undefined,
                ' h',
              ],
              ['Speed warning', latest?.warning_state, ''],
              [
                'Charging state',
                readings?.solar_power_w != null && readings.load_power_w != null
                  ? readings.solar_power_w > readings.load_power_w
                    ? 'Charging surplus'
                    : 'Load exceeds generation'
                  : undefined,
                '',
              ],
            ].map(([label, value, unit]) => (
              <div key={label}>
                <p>{label}</p>
                <strong>{value === undefined ? 'Unavailable' : String(value) + unit}</strong>
              </div>
            ))}
          </div>
          <Button onClick={() => show(!diag)}>{diag ? 'Hide diagnostics' : 'Open diagnostics'}</Button>
          {diag &&
            (error ? (
              <p role="alert">{error}</p>
            ) : packets.length ? (
              <Table headers={['Timestamp', 'Source', 'Warning', 'Packet']}>
                {packets.map((p) => (
                  <tr key={p.id}>
                    <td>{p.timestamp.slice(0, 19)}</td>
                    <td>{p.source}</td>
                    <td>{p.warning_state}</td>
                    <td>
                      <details>
                        <summary>Payload</summary>
                        <code>{JSON.stringify(p.readings)}</code>
                        {p.raw && <p>Raw hex · {p.raw}</p>}
                      </details>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>No packets captured yet.</Empty>
            ))}
        </Card>
      )}
      <Card title="Solar power budget" action={<Badge>Design assumption</Badge>}>
        <div className="row">
          {(
            [
              ['wh', 'Battery capacity · Wh'],
              ['ah', 'Battery rating · Ah'],
              ['load', 'Load · W'],
              ['panel', 'Panel · W'],
              ['sun', 'Equivalent sun hours'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={0}
                step=".1"
                value={design[key]}
                onChange={(e) => power(key, e.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="powerFlow">
          <span>Solar {Math.round(design.panel * design.sun * 0.82)} Wh/day</span>
          <b>→</b>
          <span>
            Battery {design.wh} Wh / {design.ah} Ah
          </span>
          <b>→</b>
          <span>Load {Math.round(design.load * 24)} Wh/day</span>
        </div>
        <p>
          Estimated reserve at 80% usable capacity ·{' '}
          {design.load ? ((design.wh * 0.8) / design.load).toFixed(1) + ' hours' : 'Enter positive load'}{' '}
          · assumed conversion efficiency 82%.
        </p>
      </Card>
    </div>
  )
}
