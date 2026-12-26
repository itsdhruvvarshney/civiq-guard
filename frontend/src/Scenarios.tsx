import { useState } from 'react'
import { Shuffle } from 'lucide-react'
import { Badge, Button } from './ui'
import type { Workspace } from './domain'

export function Scenarios({ data, mutate }: Workspace) {
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="stack">
      <p>
        A new run starts with its own fleet history, telemetry and review queue. Reuse a seed to
        reproduce the original readings.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const seed = new FormData(e.currentTarget).get('seed')
          mutate('/simulations', seed ? { seed: Number(seed) } : {})
        }}
      >
        <label>
          Seed (optional)
          <input name="seed" type="number" min={0} max={2147483647} placeholder="Choose automatically" />
        </label>
        <Button className="primary">
          <Shuffle /> GENERATE NEW SCENARIO
        </Button>
      </form>
      <Button onClick={() => setConfirm(true)}>Restore reference scenario</Button>
      {confirm && (
        <div className="note">
          Create a fresh default run and keep all previous runs?
          <div className="row">
            <Button onClick={() => mutate('/simulations/reset')}>Reset with seed 2415</Button>
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
          </div>
        </div>
      )}
      <h3>Saved scenarios</h3>
      {data.runs.map((r) => (
        <div key={r.id} className="line flex">
          <div>
            <strong>
              Run {r.id} · Seed {r.seed}
            </strong>
            <p>
              {r.created_at.slice(0, 16).replace('T', ' ')} UTC · v{r.version}
            </p>
          </div>
          {r.id === data.active ? (
            <Badge tone="green">Current</Badge>
          ) : (
            <Button onClick={() => mutate('/simulations/' + r.id + '/activate')}>Load</Button>
          )}
        </div>
      ))}
    </div>
  )
}
