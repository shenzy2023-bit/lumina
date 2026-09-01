import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const rawBackendUrl = process.env.BACKEND_URL || 'https://luminabackend-xi.vercel.app'
const BACKEND_URL = rawBackendUrl.replace(/\/+$/, '')

// Proxy every /api/:path* request to the Lumina backend, preserving the
// streaming (SSE) response so the chat UI receives tokens incrementally.
// A plain next.config.ts `rewrites` rule buffers the stream on Vercel, which
// made the message hang in "waiting" state.

async function proxy(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await ctx.params
    const pathname = Array.isArray(path) ? path.join('/') : String(path ?? '')

    const url = `${BACKEND_URL}/api/${pathname}${request.nextUrl.search}`

    const headers = new Headers(request.headers)
    headers.delete('host')
    headers.delete('connection')
    headers.delete('content-length')
    // Remove accept-encoding so upstream sends uncompressed stream (no gzip buffer stall on SSE)
    headers.delete('accept-encoding')

    // Buffer the request body: chat payloads are small, and passing a
    // ReadableStream through fetch() requires duplex: 'half' (Node 18+),
    // which is fragile inside Next.js route handlers.
    const bodyBuffer = ['GET', 'HEAD'].includes(request.method)
      ? undefined
      : await request.arrayBuffer()

    const init: RequestInit = {
      method: request.method,
      headers,
      body: bodyBuffer,
      cache: 'no-store',
      redirect: 'follow',
    }

    const upstream = await fetch(url, init)

    const resHeaders = new Headers(upstream.headers)
    resHeaders.delete('content-encoding')
    resHeaders.delete('transfer-encoding')
    resHeaders.delete('content-length')

    // Required for SSE / chunked streaming through Next.js route handlers.
    resHeaders.set('Cache-Control', 'no-cache, no-transform')
    resHeaders.set('Connection', 'keep-alive')
    if (!resHeaders.has('X-Accel-Buffering')) {
      resHeaders.set('X-Accel-Buffering', 'no')
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: resHeaders,
    })
  } catch (error) {
    console.error('[API Proxy Error]:', error)
    return NextResponse.json(
      { detail: `Backend proxy hatası: ${error instanceof Error ? error.message : String(error)}` },
      { status: 502 }
    )
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE, proxy as PATCH, proxy as OPTIONS, proxy as HEAD }

