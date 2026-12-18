import { scanPng } from './server/lens-ocr.ts'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

const MAX_UPLOAD = 25 * 1024 * 1024

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

async function handleScan(request: Request): Promise<Response> {
  try {
    const buf = await request.arrayBuffer()
    if (!buf.byteLength) return json(400, { error: 'No image data received' })
    if (buf.byteLength > MAX_UPLOAD) return json(413, { error: 'Image too large (max 25 MB)' })

    const result = await scanPng(new Uint8Array(buf))
    return json(200, result)
  } catch (err) {
    console.error(err)
    const e = err as Error & { status?: number; code?: string }
    return json(e.status || 500, { error: e.message, code: e.code })
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (request.method === 'POST' && pathname === '/scan') return handleScan(request)

    return env.ASSETS.fetch(request)
  },
}
