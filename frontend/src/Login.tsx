import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ChartNoAxesColumn,
  HardDrive,
  LockKeyhole,
  Radar,
  Route,
  ScanLine,
  Workflow,
} from 'lucide-react'
import { Brand, Button } from './ui'
import { request } from './api'
import type { Session } from './domain'

const stages = [
  [Route, 'Scan wide', 'Collect repeated road observations from fleet video and GPS.'],
  [ScanLine, 'Analyse', 'Review road users, low-light conditions and curve geometry.'],
  [ChartNoAxesColumn, 'Prioritise', 'Rank road segments by risk, coverage and evidence confidence.'],
  [Radar, 'Deploy narrow', 'Plan speed-warning infrastructure at selected locations.'],
  [Workflow, 'Verify', 'Compare observations before and after an intervention.'],
] as const

export function Login({
  setup,
  demo,
  hosted,
  done,
}: {
  setup: boolean
  demo: boolean
  hosted: boolean
  done: (s: Session) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const access = useRef<HTMLHeadingElement>(null)
  const username = useRef<HTMLInputElement>(null)

  async function signIn(path: string, credentials?: Record<string, FormDataEntryValue>) {
    setBusy(true)
    setError('')
    try {
      done(await request<Session>(path, 'POST', credentials))
    } catch (failure) {
      setError((failure as Error).message)
      access.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="welcome productEntry">
      <section className="entryHero" aria-labelledby="product-title">
        <Brand />
        <div className="entryMessage">
          <small>Evidence-driven road safety intelligence</small>
          <h1 id="product-title">
            Scan Wide.
            <br />
            <em>Deploy Narrow.</em>
          </h1>
          <p>
            Transforming everyday road observations into targeted, evidence-backed road safety
            interventions.
          </p>
          <div className="row">
            <Button
              className="primary"
              disabled={busy}
              onClick={() => (demo ? void signIn('/auth/demo') : username.current?.focus())}
            >
              {busy && demo ? 'Opening workspace…' : 'Enter Platform'} <ArrowRight />
            </Button>
            <a className="btn entrySecondary" href="#workflow">
              Explore the Platform <ArrowDown />
            </a>
          </div>
        </div>
        <span className="row">
          <HardDrive size={16} /> {hosted ? 'Hosted workspace' : 'Local workspace · Offline enabled'}
        </span>
      </section>
      <div className="entryAccess">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!demo)
              void signIn(
                setup ? '/auth/setup' : '/auth/login',
                Object.fromEntries(new FormData(event.currentTarget)),
              )
          }}
        >
          <h2 ref={access} tabIndex={-1}>
            {demo ? 'Open CIVIQ GUARD' : setup ? 'Set up your workspace' : 'Sign in to CIVIQ GUARD'}
          </h2>
          <p>
            {demo
              ? 'Explore a connected road network, work with illustrative scenarios and review the evidence behind each intervention.'
              : setup
                ? 'Create the first operator account for this local installation.'
                : 'Use your operator account to access roads, audits and evidence.'}
          </p>
          {demo ? (
            <Button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void signIn('/auth/demo')}
            >
              {busy ? 'Opening workspace…' : 'Open workspace'} <ArrowRight />
            </Button>
          ) : (
            <fieldset disabled={busy}>
              <label>
                Operator name
                <input
                  ref={username}
                  name="name"
                  autoComplete="username"
                  required
                  pattern={String.raw`[a-zA-Z0-9_.\-]{2,40}`}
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
                />
              </label>
              <Button className="primary" disabled={busy}>
                {busy ? 'Checking…' : setup ? 'Create account & sign in' : 'Sign in'} <ArrowRight />
              </Button>
            </fieldset>
          )}
          {error && (
            <p className="entryError" role="alert">
              {error}
            </p>
          )}
          {demo && (
            <p className="entrySource">
              <span className="sourceDot" /> Illustrative scenarios and simulated telemetry
            </p>
          )}
        </form>
      </div>
      <section className="entryWorkflow" id="workflow" aria-labelledby="workflow-title">
        <h2 id="workflow-title">From observation to verification</h2>
        <ol>
          {stages.map(([Icon, name, description]) => (
            <li key={name}>
              <Icon size={21} />
              <h3>{name}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
