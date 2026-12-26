import type { Snapshot, SegmentView } from './contracts'

export interface TrackBox {
  label: string
  track: number | null
  confidence: number
  box: number[]
}
export interface Positioning {
  latitude: number
  longitude: number
  accuracy_m: number | null
  method: string
}
export interface GatewayValues {
  radar_speed_kmh?: number
  threshold_kmh?: number
  battery_voltage_v?: number
  battery_soc_pct?: number
  solar_power_w?: number
  load_power_w?: number
  temperature_c?: number
}
export interface Distribution {
  n: number
  mean: number
  p85: number
  above: number
  bins: number[]
}
export interface CompletionComparison {
  before: { n: number; mean: number | null; p85: number | null; above: number }
  after: { n: number; mean: number | null; p85: number | null; above: number }
  before_start: string
  boundary: string
  after_end: string
  source: string
  confidence: string
  missing: string[]
}
export interface Health {
  serial_issue: string
  evidence_uploads: boolean
  evidence_notice: string
  physical_devices: boolean
  yolo_available: boolean
  yolo_note: string
  radar_connected: boolean
  dispatch_connected: boolean
}
export interface CurveScreen {
  candidate_count: number
  candidates: {
    feature_index: number
    line_index: number
    point_index: number
    estimated_radius_m: number
    classification: string
  }[]
  notice: string
}
export interface Session {
  name: string | null
  setup: boolean
  role: string | null
  display_name: string | null
  demo: boolean
  hosted: boolean
}
export interface Workspace {
  data: Snapshot
  session: Session
  mutate: (path: string, body?: unknown, method?: string) => Promise<boolean>
}
export type Segment = SegmentView
export const total = (values: number[]) => values.reduce((a, b) => a + b, 0)
export const mean = (values: number[]) => (values.length ? total(values) / values.length : 0)
export const count = (value: number) => value.toLocaleString('en-IN')
export const cash = (value: number) => '₹' + count(value)
export const date = (value: string) =>
  new Date(value.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export const clock = (value: string) => value.slice(11, 16)
export const shortID = (id: string) => id.slice(-7)
export const levelColor = (level: string) =>
  level === 'CRITICAL'
    ? '#a71e42'
    : level === 'HIGH'
      ? '#ab432f'
      : level === 'MODERATE'
        ? '#925b0e'
        : level === 'UNASSESSED'
          ? '#5a6669'
          : '#16766a'
export function series(data: Snapshot) {
  const grouped = new Map<string, number[]>()
  const dates = new Map(data.telemetry.map((t) => [t.id, t.observed_at.slice(0, 10)]))
  for (const reading of data.speeds) {
    const day = dates.get(reading.telemetry_id)!
    if (!grouped.has(day)) grouped.set(day, [])
    grouped.get(day)!.push(reading.speed_kmh)
  }
  return [...grouped].sort().map(([day, values]) => ({
    day,
    avg: mean(values),
    p85: values.sort((a, b) => a - b)[Math.ceil(0.85 * values.length) - 1],
  }))
}

export const auditTitle = (audit: Snapshot['audits'][number]) =>
  audit.name === 'Synthetic clip · jury exercise'
    ? 'Synthetic clip · optics exercise'
    : audit.name || audit.original_filename
