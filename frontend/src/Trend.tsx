import { useId } from 'react'
import { series, date, type Workspace } from './domain'
import { Card, Empty } from './ui'

export function Trend({ data }: Pick<Workspace, 'data'>) {
  const fillId = useId()
  const points = series(data)
  const upper = Math.ceil(Math.max(...points.map((p) => p.p85), 60) / 20) * 20
  const x = (i: number) => 38 + (i * 532) / Math.max(points.length - 1, 1)
  const y = (v: number) => 172 - (v / upper) * 150
  const line = (key: 'avg' | 'p85') =>
    points.map((p, i) => (i ? 'L' : 'M') + x(i) + ',' + y(p[key])).join(' ')
  return (
    <Card
      title="Speed profile"
      action={
        <div className="key">
          <span>Mean</span>
          <span>P85</span>
        </div>
      }
    >
      {points.length ? (
        <div className="trend">
          <svg
            viewBox="0 0 605 212"
            role="img"
            aria-label="Daily speed by simulated radar window in kilometres per hour"
          >
            <defs>
              <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#17877b" stopOpacity=".16" />
                <stop offset="100%" stopColor="#17877b" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <g key={f}>
                <path d={'M38 ' + y(f * upper) + 'h532'} stroke="#e6e8e4" strokeDasharray="4 4" />
                <text x="6" y={y(f * upper) + 5}>
                  {f * upper}
                </text>
              </g>
            ))}
            <path fill={`url(#${fillId})`} d={line('avg') + 'L570 172H38Z'} />
            {(['avg', 'p85'] as const).map((key, j) => (
              <g key={key} stroke={j ? '#dd921e' : '#128377'}>
                <path fill="none" strokeWidth="3" d={line(key)} />
                {points.map((p, i) => (
                  <circle key={i} cx={x(i)} cy={y(p[key])} r={4} fill="white" strokeWidth="2">
                    <title>
                      {date(p.day)} · {key} {p[key].toFixed(1)} km/h
                    </title>
                  </circle>
                ))}
              </g>
            ))}
            {points.map((p, i) => (
              <text key={p.day} x={x(i)} y="201" textAnchor="middle">
                {date(p.day).slice(0, -5)}
              </text>
            ))}
          </svg>
          <p>km/h · Simulated telemetry from survey and feedback nodes · P85 is the 85th percentile</p>
        </div>
      ) : (
        <Empty>No speed windows in this run.</Empty>
      )}
    </Card>
  )
}
