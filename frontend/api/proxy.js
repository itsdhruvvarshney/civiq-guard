import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'])
const passHeaders = ['content-type', 'content-disposition', 'retry-after']

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const failure = (status, detail) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ detail }))
  }
  const {
    CIVIQ_BACKEND_URL: backend,
    CIVIQ_FRONTEND_ORIGIN: frontend,
    CIVIQ_PROXY_TOKEN: secret,
  } = process.env
  if (
    !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(backend ?? '') ||
    !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(frontend ?? '') ||
    !secret ||
    secret.length < 32
  )
    return failure(503, 'The hosted API configuration is incomplete.')

  const method = req.method
  if (!methods.has(method)) return failure(405, 'Method unavailable.')
  const read = method === 'GET' || method === 'HEAD'
  const origin = req.headers.origin
  if ((!read || origin) && origin !== frontend)
    return failure(403, 'Use the production application origin.')

  const path = req.query?.__civiq_path
  if (
    typeof path !== 'string' ||
    !path
      .split('/')
      .every((segment) => /^[A-Za-z0-9_.-]+$/.test(segment) && segment !== '.' && segment !== '..')
  )
    return failure(404, 'API path unavailable.')

  if (req.headers['content-type']?.toLowerCase().startsWith('multipart/'))
    return failure(503, 'Hosted uploads are unavailable. Use the local workspace for original evidence.')

  const target = new URL('/api/' + path, backend)
  for (const [key, value] of Object.entries(req.query)) {
    if (key === '__civiq_path') continue
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === 'string') target.searchParams.append(key, item)
    }
  }
  const headers = new Headers({ 'x-civiq-proxy-token': secret })
  for (const key of ['cookie', 'origin', 'content-type', 'x-run-id']) {
    if (typeof req.headers[key] === 'string') headers.set(key, req.headers[key])
  }

  try {
    const body =
      read || req.body === undefined
        ? undefined
        : typeof req.body === 'string' || Buffer.isBuffer(req.body)
          ? req.body
          : JSON.stringify(req.body)
    const upstream = await fetch(target, {
      method,
      headers,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(150_000),
    })
    res.statusCode = upstream.status
    for (const name of passHeaders) {
      const value = upstream.headers.get(name)
      if (value) res.setHeader(name, value)
    }
    const cookies = upstream.headers.getSetCookie()
    if (cookies.length) res.setHeader('Set-Cookie', cookies)
    if (!upstream.body) return res.end()
    await pipeline(Readable.fromWeb(upstream.body), res)
  } catch {
    if (!res.headersSent) failure(502, 'The API is unavailable or waking up. Try again shortly.')
    else res.destroy()
  }
}
