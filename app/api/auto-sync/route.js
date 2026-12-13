// Called by every page load (see components/Nav.js) so the site keeps itself
// current without anyone pressing "Sync ESPN". It runs the same sync as that
// button (holding CRON_SECRET server-side), but at most once every
// MIN_GAP_MS per server instance, and a request that arrives while a sync is
// running waits for that one instead of starting a second. The browser adds
// its own throttle on top, so a quiet league makes only a handful of calls a day.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MIN_GAP_MS = 10 * 60 * 1000
let lastStart = 0
let inflight = null

export async function GET(request) {
  if (inflight) return Response.json({ ...(await inflight), shared: true })
  if (Date.now() - lastStart < MIN_GAP_MS) return Response.json({ skipped: true, lastSync: new Date(lastStart).toISOString() })
  lastStart = Date.now()
  inflight = (async () => {
    const headers = {}
    if (process.env.CRON_SECRET) headers['Authorization'] = `Bearer ${process.env.CRON_SECRET}`
    try {
      const res = await fetch(new URL('/api/espn-sync', request.url).toString(), { headers, cache: 'no-store' })
      const data = await res.json()
      return { ran: true, ok: res.ok && !data.error, week: data.week, errors: data.errors || [], draftPicksImported: data.draftPicksImported || 0 }
    } catch (e) {
      return { ran: true, ok: false, errors: [e.message] }
    }
  })().finally(() => { inflight = null })
  return Response.json(await inflight)
}
