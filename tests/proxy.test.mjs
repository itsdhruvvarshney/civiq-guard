import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import handler from '../frontend/api/proxy.js'

test('hosted proxy constrains origins and forwards sessions, bodies and exports', async () => {
  const origin = 'https://civiq-test.vercel.app'
  const backend = 'https://civiq-backend-test.onrender.com'
  const token = randomBytes(32).toString('hex')
  Object.assign(process.env, {
    CIVIQ_FRONTEND_ORIGIN: origin,
    CIVIQ_BACKEND_URL: backend,
    CIVIQ_PROXY_TOKEN: token,
  })
  const fetchLocal = globalThis.fetch
  let calls = 0
  globalThis.fetch = async (url, options) => {
    calls++
    assert.equal(url.origin, backend)
    assert.equal(options.headers.get('x-civiq-proxy-token'), token)
    if (url.pathname === '/api/auth/login') {
      assert.equal(options.headers.get('origin'), origin)
      assert.deepEqual(JSON.parse(options.body), { name: 'operator', password: 'test-only' })
      return new Response('{"name":"operator"}', {
        headers: {
          'content-type': 'application/json',
          'set-cookie': 'guard_session=test-session; Secure; HttpOnly; Path=/api; SameSite=Strict',
        },
      })
    }
    assert.equal(url.pathname, '/api/reports/speed/csv')
    assert.equal(url.search, '?run_id=3')
    assert.equal(options.headers.get('cookie'), 'guard_session=test-session')
    assert.equal(options.headers.get('x-run-id'), '3')
    return new Response('speed,source\n82.4,SIMULATED_TELEMETRY\n', {
      headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="speed.csv"' },
    })
  }
  const server = createServer(async (req, res) => {
    req.query = Object.fromEntries(new URL(req.url, 'http://loopback').searchParams)
    if (req.headers['content-type'] === 'application/json') {
      let body = ''
      for await (const part of req) body += part
      req.body = JSON.parse(body)
    }
    await handler(req, res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  try {
    const loginUrl = base + '/api/proxy?__civiq_path=auth%2Flogin'
    const body = JSON.stringify({ name: 'operator', password: 'test-only' })
    const denied = await fetchLocal(loginUrl, {
      method: 'POST',
      headers: { Origin: 'https://unrelated.vercel.app' },
      body,
    })
    assert.equal(denied.status, 403)
    assert.equal(calls, 0)
    const invalid = await fetchLocal(base + '/api/proxy?__civiq_path=..%2Fsecret')
    assert.equal(invalid.status, 404)
    assert.equal(calls, 0)
    const login = await fetchLocal(loginUrl, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body,
    })
    assert.equal(login.status, 200)
    assert.equal(login.headers.get('cache-control'), 'no-store')
    assert.match(login.headers.get('set-cookie'), /Secure; HttpOnly/)
    const report = await fetchLocal(base + '/api/proxy?__civiq_path=reports%2Fspeed%2Fcsv&run_id=3', {
      headers: { Cookie: 'guard_session=test-session', 'X-Run-Id': '3' },
    })
    assert.equal(report.status, 200)
    assert.equal(report.headers.get('content-disposition'), 'attachment; filename="speed.csv"')
    assert.match(await report.text(), /82\.4,SIMULATED_TELEMETRY/)
  } finally {
    globalThis.fetch = fetchLocal
    server.close()
    await once(server, 'close')
  }
})
