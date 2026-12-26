import { useEffect, useState, useRef } from 'react'
import {
  LayoutDashboard,
  Map,
  Gauge,
  Search,
  BusFront,
  ScanLine,
  ChartNoAxesColumn,
  Radar,
  Construction,
  ChartSpline,
  Siren,
  LibraryBig,
  Settings2,
  Menu,
  LogOut,
  Bell,
  ChevronRight,
  FileText,
  Shuffle,
  Download,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  CircleHelp,
} from 'lucide-react'
import { Brand, Button, Dialog, Loading, Failure, Toast } from './ui'
import { request } from './api'
import type { Session, Workspace } from './domain'
import type { Snapshot } from './contracts'
import { PlatformTour, tourSteps } from './PlatformTour'
import { Scenarios } from './Scenarios'
import { Login } from './Login'
import { Overview, Reports } from './Overview'
import { Events, ComparePeriods } from './FieldWorkflow'
import { Account } from './Account'
import { Edge } from './Edge'
import { Speed } from './Speed'
import { ProductReports } from './ProductReports'
import { FleetWorkflow, EvidenceArchive } from './FleetWorkflow'
import { CommandMetrics } from './CommandMetrics'
import { Geography } from './Geography'
import { Risk, Analysis, Fleet } from './Evidence'
import { Nodes, Plans, Verification } from './Deployment'
import { Safety, Research, Settings } from './Operations'

const navigation = [
  {
    group: 'Workspace',
    items: [
      ['overview', 'Command Centre', LayoutDashboard, Overview],
      ['map', 'Road Intelligence Map', Map, Geography],
      ['fleet', 'Fleet & Audits', BusFront, Fleet],
      ['analysis', 'AI Analysis', ScanLine, Analysis],
      ['risk', 'Risk Prioritisation', ChartNoAxesColumn, Risk],
    ],
  },
  {
    group: 'Field operations',
    items: [
      ['speed', 'Speed Intelligence', Gauge, Speed],
      ['nodes', 'Edge Devices', Radar, Nodes],
      ['plans', 'Intervention Planner', Construction, Plans],
      ['impact', 'Impact Verification', ChartSpline, Verification],
      ['sos', 'SOS & Incident Centre', Siren, Safety],
    ],
  },
  {
    group: 'Knowledge',
    items: [
      ['reports', 'Reports', FileText, Reports],
      ['research', 'Research Centre', LibraryBig, Research],
      ['settings', 'Settings', Settings2, Settings],
    ],
  },
] as const
const pageDescriptions = {
  overview: 'Network coverage, priority segments and roadside operations',
  map: 'Road geometry, field observations and segment evidence',
  fleet: 'Vehicle registry and road observation audits',
  analysis: 'Road-user, photometric and geospatial screening',
  risk: 'Segment rankings, assessment confidence and field-review priorities',
  speed: 'Radar distributions, screening thresholds and speed observations',
  nodes: 'Device health, transport diagnostics and power monitoring',
  plans: 'Field assessments, targeted treatments and deployment decisions',
  impact: 'Compare observation periods and intervention outcomes',
  sos: 'Local alerts, evidence review and incident follow-up',
  reports: 'Run-scoped evidence and operational exports',
  research: 'Published references, methodology and data provenance',
  settings: 'Operator access, scenario management and local diagnostics',
} as const

const pages = navigation.flatMap((group) => [...group.items])
const current = () => pages.find(([key]) => key === location.hash.slice(1).split('?')[0]) ?? pages[0]

export default function App() {
  const [session, setSession] = useState<Session>()
  const [error, setError] = useState('')
  const check = () => {
    setError('')
    request<Session>('/auth/session')
      .then(setSession)
      .catch((e) => setError(e.message))
  }
  useEffect(() => {
    check()
    window.addEventListener('session-ended', check)
    return () => window.removeEventListener('session-ended', check)
  }, [])
  if (error) return <Failure message={error} retry={check} />
  if (!session) return <Loading />
  if (!session.name)
    return <Login setup={session.setup} demo={session.demo} hosted={session.hosted} done={setSession} />
  return <Shell name={session.name} session={session} leave={check} />
}

function Shell({ name, session, leave }: { name: string; session: Session; leave: () => void }) {
  const [page, setPage] = useState(current)
  const [routeKey, setRouteKey] = useState(location.hash)
  const [tour, setTour] = useState<number | null>(null)
  function showTour(step: number) {
    setTour(step)
    location.hash = tourSteps[step][0]
  }
  const [data, setData] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState(false)
  const [search, setSearch] = useState<string | null>(null)
  const [profile, setProfile] = useState(false)
  const [compact, setCompact] = useState(false)
  const [scenarios, setScenarios] = useState(false)
  const revision = useRef(0)
  const mutationPending = useRef(false)
  async function refresh() {
    const current = ++revision.current
    setError('')
    try {
      const fresh = await request<Snapshot>('/dashboard')
      if (current === revision.current) setData(fresh)
    } catch (e) {
      if (current === revision.current) setError((e as Error).message)
    }
  }
  useEffect(() => {
    refresh()
    function navigate() {
      setPage(current())
      setRouteKey(location.hash)
      setMenu(false)
      setScenarios(false)
      window.scrollTo(0, 0)
    }
    function synchronise() {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', synchronise)
    window.addEventListener('hashchange', navigate)
    return () => {
      window.removeEventListener('hashchange', navigate)
      document.removeEventListener('visibilitychange', synchronise)
    }
  }, [])
  useEffect(() => {
    if (!toast || toast.startsWith('Error')) return
    const timer = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(timer)
  }, [toast])
  const shouldPoll =
    data?.audits.some((a) => ['QUEUED', 'PROCESSING'].includes(a.status)) ||
    data?.devices.some((d) => d.state === 'Running' || d.connection !== 'Simulator')
  useEffect(() => {
    if (!shouldPoll) return
    const timer = setInterval(() => {
      if (!document.hidden) void refresh()
    }, 2000)
    return () => clearInterval(timer)
  }, [shouldPoll])
  async function mutate(path: string, body?: unknown, method = 'POST') {
    if (mutationPending.current) return false
    mutationPending.current = true
    setToast('')
    setBusy(true)
    try {
      await request(path, method, body, data?.active)
      if (path === '/auth/session') {
        leave()
        return true
      }
      await refresh()
      setScenarios(false)
      setToast(path.startsWith('/simulations') ? 'Scenario loaded' : 'Saved locally')
      return true
    } catch (e) {
      setScenarios(false)
      if ((e as Error).message.includes('scenario changed')) await refresh()
      setToast('Error · ' + (e as Error).message)
      return false
    } finally {
      mutationPending.current = false
      setBusy(false)
    }
  }
  if (error) return <Failure message={error} retry={refresh} />
  if (!data) return <Loading />
  const run = data.runs.find((r) => r.id === data.active)!
  const open = data.incidents.filter((i) => i.status === 'PENDING REVIEW').length
  const [key, label, , Page] = page
  const operatorLabel =
    session.demo && session.display_name === 'Jury operator'
      ? 'Workspace operator'
      : session.display_name || name
  const workspace: Workspace = { data, mutate, session }

  return (
    <div className={'shell ' + (compact ? 'compact ' : '') + (menu ? 'menu' : '')}>
      {menu && (
        <button className="shade" onClick={() => setMenu(false)} aria-label="Dismiss navigation" />
      )}
      <aside>
        <Brand />
        <nav>
          {navigation.map((group) => (
            <div key={group.group}>
              <small>{group.group}</small>
              {group.items.map(([id, text, Icon]) => (
                <a
                  href={'#' + id}
                  key={id}
                  title={text}
                  aria-current={key === id ? 'page' : undefined}
                  onClick={() => setMenu(false)}
                >
                  <Icon />
                  <span>{text}</span>
                  {id === 'sos' && open > 0 && <b>{open}</b>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="operator">
          <span className="avatar">{operatorLabel.slice(0, 2).toUpperCase()}</span>
          <div>
            {operatorLabel}
            <span>{session.role}</span>
          </div>
          <button
            onClick={() => mutate('/auth/session', undefined, 'DELETE')}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button className="mobile" aria-label="Open navigation" onClick={() => setMenu(true)}>
            <Menu />
          </button>
          <button className="desktop" aria-label="Toggle sidebar" onClick={() => setCompact(!compact)}>
            {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <div className="breadcrumb">
            Intelligence <ChevronRight size={14} />
            <b>{label}</b>
          </div>
          <div className="row right">
            <button aria-label="Search workspace" onClick={() => setSearch('')}>
              <Search />
            </button>
            <button
              aria-label="Explore the Workflow"
              title="Explore the Workflow"
              onClick={() => showTour(0)}
            >
              <CircleHelp />
            </button>
            <button
              className="source"
              title={'Scenario analysis · ' + run.source}
              onClick={() => setScenarios(true)}
            >
              <i /> <span>Scenario {run.id}</span>
            </button>
            <a className="bell" href="#sos" aria-label={open + ' alerts awaiting review'}>
              <Bell />
              {open > 0 && <i />}
            </a>
            <button className="avatar" title="Operator settings" onClick={() => setProfile(true)}>
              {operatorLabel.slice(0, 2).toUpperCase()}
            </button>
          </div>
        </header>
        <main>
          {tour !== null && (
            <PlatformTour
              step={tour}
              illustrative={session.demo}
              move={showTour}
              close={() => setTour(null)}
            />
          )}
          <div className="heading">
            <div>
              <h1>{label}</h1>
              <div className="legendSource">
                {pageDescriptions[key]}
                {key === 'overview' && (
                  <span className="overviewSource">Illustrative scenario · Scenario time in IST</span>
                )}
              </div>
            </div>
            <div className="row actions">
              {key === 'overview' && (
                <Button onClick={() => setScenarios(true)}>
                  <Shuffle /> Scenarios
                </Button>
              )}
              {['overview', 'reports', 'risk'].includes(key) && (
                <a className="btn primary" href={'/api/reports/export.csv?run_id=' + run.id} download>
                  <Download /> Export CSV
                </a>
              )}
              {key === 'map' && (
                <a className="btn primary" href="#risk">
                  <Layers /> Review priorities
                </a>
              )}
            </div>
          </div>
          <fieldset disabled={busy} key={run.id + '-' + routeKey}>
            <div className="stack">
              {key === 'fleet' && <FleetWorkflow {...workspace} />}
              {key === 'nodes' && <Edge {...workspace} />}
              {key === 'analysis' && <EvidenceArchive {...workspace} />}
              {key === 'sos' && <Events {...workspace} />}
              {key === 'impact' && <ComparePeriods {...workspace} />}
              {key === 'settings' && <Account session={session} refresh={leave} />}
              {key === 'reports' ? <ProductReports {...workspace} /> : <Page {...workspace} />}
              {key === 'overview' && <CommandMetrics {...workspace} />}
            </div>
          </fieldset>
          <footer>
            Run {run.id} · Seed {run.seed} · {run.source} · Illustrative locations · Field survey
            required
          </footer>
        </main>
      </div>
      {profile && (
        <Dialog title="Current operator" onClose={() => setProfile(false)}>
          <p>
            {operatorLabel} · {session.role}
          </p>
          <div className="row">
            <a className="btn" href="#settings" onClick={() => setProfile(false)}>
              Account settings
            </a>
            <Button onClick={() => mutate('/auth/session', undefined, 'DELETE')}>Sign out</Button>
          </div>
        </Dialog>
      )}
      {search !== null && (
        <Dialog title="Search workspace" onClose={() => setSearch(null)}>
          <input
            autoFocus
            aria-label="Find pages or roads"
            placeholder="Search pages, roads, vehicles or devices"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {[
            ...pages.map(([key, label]) => ({ key, label, href: '#' + key })),
            ...data.segments.map((s) => ({
              key: s.id,
              label: s.road + ' · ' + s.id,
              href: '#map?segment=' + s.id,
            })),
            ...data.vehicles.map((v) => ({
              key: 'v' + v.id,
              label: v.code + ' · ' + v.kind,
              href: '#fleet',
            })),
            ...data.devices.map((d) => ({ key: 'd' + d.id, label: d.name || d.code, href: '#nodes' })),
          ]
            .filter((item) => item.label.toLowerCase().includes(search.toLowerCase()))
            .slice(0, 15)
            .map((item) => (
              <a className="line flex" key={item.key} href={item.href} onClick={() => setSearch(null)}>
                {item.label}
              </a>
            ))}
        </Dialog>
      )}
      {scenarios && (
        <Dialog title="Scenario analysis" onClose={() => setScenarios(false)} drawer>
          <fieldset disabled={busy}>
            <Scenarios {...workspace} />
          </fieldset>
        </Dialog>
      )}
      {busy && (
        <div className="busy" role="status">
          Updating local records…
        </div>
      )}
      {toast && <Toast error={toast.startsWith('Error')} message={toast} close={() => setToast('')} />}
    </div>
  )
}
