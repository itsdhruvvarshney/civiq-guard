import { useEffect, useState } from 'react'
import { request } from './api'
import type { Session } from './domain'
import { Badge, Button, Card, Empty, Table } from './ui'

const roles = ['Administrator', 'Road Safety Analyst', 'Field Engineer', 'Viewer']
export function Account({ session, refresh }: { session: Session; refresh: () => void }) {
  const [users, setUsers] = useState<Session[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const operatorLabel =
    session.demo && session.display_name === 'Jury operator'
      ? 'Workspace operator'
      : session.display_name || session.name
  const administrator = session.role === 'Administrator' && !session.demo
  async function load() {
    try {
      setUsers(await request<Session[]>('/account/users'))
    } catch (error) {
      setMessage((error as Error).message)
    }
  }
  useEffect(() => {
    if (administrator) void load()
  }, [administrator])
  async function submit(event: React.FormEvent<HTMLFormElement>, path: string, method: string) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setMessage('')
    try {
      await request(path, method, Object.fromEntries(new FormData(form)))
      if (path.startsWith('/account/users')) await load()
      if (method === 'PATCH') refresh()
      if (path.endsWith('users') || path.endsWith('password')) form.reset()
      setMessage('Account changes saved.')
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <Card title={operatorLabel} action={<Badge>{session.role}</Badge>}>
        <p>
          {session.demo
            ? 'Scenario workspace · isolated local access'
            : 'Private operator workspace · eight-hour session'}
        </p>
        {message && <p role="status">{message}</p>}
        <form className="row" onSubmit={(e) => submit(e, '/account/profile', 'PATCH')}>
          <label>
            Display name
            <input name="display_name" defaultValue={operatorLabel || ''} required maxLength={80} />
          </label>
          <Button disabled={busy}>Save profile</Button>
        </form>
      </Card>
      {!session.demo && (
        <Card title="Change password">
          <form className="stack" onSubmit={(e) => submit(e, '/account/password', 'PATCH')}>
            <label>
              Current password
              <input name="current" type="password" required autoComplete="current-password" />
            </label>
            <label>
              New password
              <input
                name="password"
                type="password"
                minLength={8}
                maxLength={128}
                required
                autoComplete="new-password"
              />
            </label>
            <Button disabled={busy}>Change password</Button>
          </form>
        </Card>
      )}
      {administrator && (
        <Card title="Operator management">
          <form className="row" onSubmit={(e) => submit(e, '/account/users', 'POST')}>
            <label>
              Username
              <input name="name" required minLength={2} maxLength={40} />
            </label>
            <label>
              Initial password
              <input
                name="password"
                type="password"
                minLength={8}
                maxLength={128}
                required
                autoComplete="new-password"
              />
            </label>
            <label>
              Role
              <select name="role" defaultValue="Viewer">
                {roles.map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
            </label>
            <Button disabled={busy}>Add operator</Button>
          </form>
          {users.length ? (
            <Table headers={['Operator', 'Display name', 'Role']}>
              {users.map((u) => (
                <tr key={u.name}>
                  <td>{u.name}</td>
                  <td>{u.display_name || '—'}</td>
                  <td>
                    <form
                      className="row"
                      onSubmit={(e) =>
                        submit(e, '/account/users/' + encodeURIComponent(u.name || ''), 'PATCH')
                      }
                    >
                      <select
                        aria-label={'Role for ' + u.name}
                        name="role"
                        defaultValue={u.role || 'Viewer'}
                      >
                        {roles.map((role) => (
                          <option key={role}>{role}</option>
                        ))}
                      </select>
                      <Button disabled={busy || u.name === session.name}>Save role</Button>
                    </form>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>Loading operator list</Empty>
          )}
        </Card>
      )}
    </div>
  )
}
