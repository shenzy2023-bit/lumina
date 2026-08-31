import { NextRequest, NextResponse } from 'next/server'

const BACKEND_URL = process.env.BACKEND_URL || 'https://luminabackend-xi.vercel.app'

// Proxy every /api/:path* request to the Lumina backend, preserving the
// streaming (SSE) response so the chat UI receives tokens incrementally.
// A plain next.config.ts `rewrites` rule buffers the stream on Vercel, which
// made the message hang in "waiting" state.

export async function handler(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params
  const pathname = Array.isArray(path) ? path.join('/') : String(path ?? '')

  const url = `${BACKEND_URL}/api/${pathname}${request.nextUrl.search}`

  const headers = new Headers(request.headers)
  headers.delete('host')
  headers.delete('connection')
  headers.delete('content-length')

  const init: RequestInit = {
    method: request.method,
    headers,
    // @ts-expect-error body may be a ReadableStream
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    cache: 'no-store',
    redirect: 'manual',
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
}

export const GET = handler
export const POST = handler
export const PUT = handler
export const DELETE = handler
export const PATCH = handler
export const OPTIONS = handler
export const HEAD = handler
