export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  run?: number,
): Promise<T> {
  const headers = new Headers()
  if (run) headers.set('X-Run-Id', String(run))
  if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api' + path, {
    method,
    headers,
    body: body instanceof FormData ? body : JSON.stringify(body),
  })
  if (response.status === 401 && !path.startsWith('/auth'))
    window.dispatchEvent(new Event('session-ended'))
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const problem = result?.detail
    throw new Error(
      Array.isArray(problem)
        ? problem.map((e) => e.msg).join(' · ')
        : problem || 'Local API unavailable. Check the backend and retry.',
    )
  }
  return result as T
}
