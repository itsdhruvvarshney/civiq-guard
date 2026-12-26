import { useState } from 'react'
import { ArrowRight, HardDrive, LockKeyhole, UserRound } from 'lucide-react'
import { Brand, Button } from './ui'
import { request } from './api'
import type { Session } from './domain'

export function Login({
  setup,
  demo,
  done,
}: {
  setup: boolean
  demo: boolean
  done: (s: Session) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <main className="welcome">
      <section>
        <Brand />
        <div>
          <small>ROAD SAFETY INTELLIGENCE</small>
          <h1>
            Scan Wide.
            <br />
            <em>Deploy Narrow.</em>
          </h1>
          <p>
            Use repeat fleet observations to find priority stretches, target speed warnings and check
            their impact.
          </p>
        </div>
        <span className="row">
          <HardDrive size={16} /> Local workspace · Offline enabled
        </span>
      </section>
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          try {
            done(
              await request<Session>(
                setup ? '/auth/setup' : '/auth/login',
                'POST',
                Object.fromEntries(new FormData(event.currentTarget)),
              ),
            )
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <small>OPERATOR ACCESS</small>
        {demo && (
          <Button
            type="button"
            className="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                done(await request<Session>('/auth/demo', 'POST'))
              } catch (error) {
                setError((error as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            Enter jury demo
          </Button>
        )}
        <fieldset hidden={demo} disabled={demo}>
          <h1>{setup ? 'Set up workspace' : 'Welcome back'}</h1>
          <p>{setup ? 'Create the local account for this machine.' : 'Sign in to CIVIQ GUARD.'}</p>
          <label>
            <UserRound size={15} /> Operator name
            <input
              name="name"
              autoComplete="username"
              required
              pattern="[a-zA-Z0-9_.\-]{2,40}"
              title="2–40 letters, digits, dots, underscores or hyphens"
            />
          </label>
          <label>
            <LockKeyhole size={15} /> Password
            <input
              name="password"
              type="password"
              autoComplete={setup ? 'new-password' : 'current-password'}
              required
              minLength={8}
              maxLength={128}
              placeholder="At least 8 characters"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <Button className="primary" disabled={busy}>
            {busy ? 'Checking…' : setup ? 'Create account & sign in' : 'Sign in'}
            <ArrowRight />
          </Button>
        </fieldset>
      </form>
    </main>
  )
}
