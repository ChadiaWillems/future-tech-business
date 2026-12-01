import { useAuthStore } from './stores/auth'

const GENERIC_ERROR = 'Er ging iets mis. Probeer het opnieuw.'

export class ApiError extends Error {
  constructor(status, data) {
    const sentence = (m) => (/[.!?]$/.test(m) ? m : `${m}.`)
    const msg = Array.isArray(data?.message) ? data.message.map(sentence).join(' ') : data?.message
    // Technical server errors are never shown to the user as such.
    const unreachable = [502, 503, 504].includes(status)
    super(unreachable ? 'De server is even niet bereikbaar. Probeer het zo meteen opnieuw.' : status >= 500 || !msg ? GENERIC_ERROR : msg)
    this.status = status
    this.data = data
  }
}

/** Small fetch wrapper: adds the JWT and turns NestJS error responses into an Error. */
export async function api(path, { method = 'GET', body, form } = {}) {
  const auth = useAuthStore()
  const headers = {}
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`
  let payload
  if (form) payload = form
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  // When the server is briefly unavailable (e.g. restarting), GET requests are retried a few times.
  // Saving or sending is never repeated automatically.
  const attempts = method === 'GET' ? 4 : 1
  let res = null
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      res = await fetch(`/api${path}`, { method, headers, body: payload })
    } catch {
      res = null
    }
    const temporary = !res || [502, 503, 504].includes(res.status)
    if (!temporary || attempt === attempts) break
    await new Promise((r) => setTimeout(r, 1500))
  }
  if (!res) throw new ApiError(0, { message: 'Geen verbinding. Controleer je internet en probeer het opnieuw.' })
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
  if (res.status === 401 && auth.token) {
    auth.logout()
    window.location.href = '/login'
  }
  if (!res.ok) throw new ApiError(res.status, data)
  return data
}
