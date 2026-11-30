import { appendFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// One append-only log shared with the browser half. The feature is invisible
// when it works and silent when it does not, so every decision branch leaves a
// line here.
const LOG_ROUTE = '/api/dsh-voice-space/log'
const LOG_FILE = join(tmpdir(), 'dsh-voice-space.log')

async function write(line) {
  try {
    await mkdir(tmpdir(), { recursive: true })
    await appendFile(LOG_FILE, line, 'utf8')
  } catch { /* logging never breaks the feature */ }
}

async function handleLog(request) {
  try {
    const body = await request.text()
    await write(`${new Date().toISOString()} ${body}\n`)
  } catch { }
  return Response.json({ ok: true })
}

export const inject = ['connection']

export function apply(ctx) {
  const connection = ctx.get('connection')
  if (!connection || typeof connection.fetch?.register !== 'function') {
    void write('HOST apply: connection.fetch unavailable\n')
    return
  }
  const dispose = connection.fetch.register({
    path: LOG_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: handleLog,
  })
  ctx.effect(() => () => dispose())
  void write('HOST apply: log endpoint registered\n')
}
