import type { Snapshot, SegmentView } from './contracts'

export interface Distribution {
  n: number
  mean: number
  p85: number
  above: number
  bins: number[]
}
export interface Health {
  serial_issue: string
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
}
export interface Workspace {
  data: Snapshot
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
  level === 'HIGH' ? '#cf5134' : level === 'MODERATE' ? '#e7a024' : '#148674'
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
