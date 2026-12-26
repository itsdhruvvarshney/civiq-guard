import { useEffect, useState, useRef } from 'react'
import {
  LayoutDashboard,
  Map,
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
  Database,
  FileText,
  Shuffle,
  Download,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { Brand, Button, Dialog, Loading, Failure, Toast, Badge } from './ui'
import { request } from './api'
import type { Session, Workspace } from './domain'
import type { Snapshot } from './contracts'
import { Scenarios } from './Scenarios'
import { Login } from './Login'
import { Overview, Reports } from './Overview'
import { Geography } from './Geography'
import { Risk, Analysis, Fleet } from './Evidence'
import { Nodes, Plans, Verification } from './Deployment'
import { Safety, Research, Settings } from './Operations'

const navigation = [
  {
    group: 'Workspace',
    items: [
      ['overview', 'Overview', LayoutDashboard, Overview],
      ['map', 'Road network', Map, Geography],
      ['fleet', 'Fleet audits', BusFront, Fleet],
      ['analysis', 'AI analysis', ScanLine, Analysis],
      ['risk', 'Risk priorities', ChartNoAxesColumn, Risk],
    ],
  },
  {
    group: 'Field operations',
    items: [
      ['nodes', 'Roadside nodes', Radar, Nodes],
      ['plans', 'Interventions', Construction, Plans],
      ['impact', 'Impact verification', ChartSpline, Verification],
      ['sos', 'SOS & review', Siren, Safety],
    ],
  },
  {
    group: 'Knowledge',
    items: [
      ['reports', 'Reports', FileText, Reports],
      ['research', 'Research centre', LibraryBig, Research],
      ['settings', 'Settings', Settings2, Settings],
    ],
  },
] as const
const pages = navigation.flatMap((group) => [...group.items])
const current = () => pages.find(([key]) => key === location.hash.slice(1)) ?? pages[0]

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
  if (!session.name) return <Login setup={session.setup} done={setSession} />
  return <Shell name={session.name} leave={check} />
}

function Shell({ name, leave }: { name: string; leave: () => void }) {
  const [page, setPage] = useState(current)
  const [data, setData] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState(false)
  const [compact, setCompact] = useState(false)
  const [scenarios, setScenarios] = useState(false)
  const revision = useRef(0)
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
  async function mutate(path: string, body?: unknown, method = 'POST') {
    if (busy) return false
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
      setBusy(false)
    }
  }
  if (error) return <Failure message={error} retry={refresh} />
  if (!data) return <Loading />
  const run = data.runs.find((r) => r.id === data.active)!
  const open = data.incidents.filter((i) => i.status === 'PENDING REVIEW').length
  const [key, label, , Page] = page
  const workspace: Workspace = { data, mutate }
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
          <span className="avatar">{name.slice(0, 2).toUpperCase()}</span>
          <div>
            {name}
            <span>Local operator</span>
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
            <button className="source" title={run.source} onClick={() => setScenarios(true)}>
              <i /> Simulation · Run {run.id}
            </button>
            <a className="bell" href="#sos" aria-label={open + ' alerts awaiting review'}>
              <Bell />
              {open > 0 && <i />}
            </a>
            <button
              className="avatar"
              title="Operator settings"
              onClick={() => (location.hash = 'settings')}
            >
              {name.slice(0, 2).toUpperCase()}
            </button>
          </div>
        </header>
        <main>
          <div className="heading">
            <div>
              <h1>{key === 'overview' ? 'Network overview' : label}</h1>
              <div className="legendSource">
                {key === 'research' ? 'RESEARCH_REFERENCE' : run.source} <span>·</span>{' '}
                {key === 'research'
                  ? 'Local reference library'
                  : 'Illustrative corridor · Scenario time in IST'}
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
          <fieldset disabled={busy} key={run.id + '-' + key}>
            <Page {...workspace} />
          </fieldset>
          <footer>
            Run {run.id} · Seed {run.seed} · {run.source} · Illustrative locations · Field survey
            required
          </footer>
        </main>
      </div>
      {scenarios && (
        <Dialog title="Scenario library" onClose={() => setScenarios(false)} drawer>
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
