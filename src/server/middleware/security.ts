/// <reference types="node" />
import { randomUUID, randomBytes } from 'node:crypto'
import { defineEventHandler, setResponseHeaders } from 'h3'

export default defineEventHandler((event) => {
  const requestId = randomUUID()
  const nonce = randomBytes(18).toString('base64')
  event.context.requestId = requestId
  event.context.cspNonce = nonce
  const start = performance.now()
  const production = process.env.NODE_ENV === 'production'
  const scripts = production ? "'self' 'nonce-" + nonce + "'" : "'self' 'unsafe-inline' 'unsafe-eval'"
  setResponseHeaders(event, {
    'X-Request-ID': requestId,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; script-src " + scripts
      + "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; "
      + "connect-src 'self'" + (production ? '' : ' ws:') + "; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
    ...(process.env.COOKIE_SECURE === 'true' ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
  })
  event.node.res.once('finish', () => {
    console.info(JSON.stringify({ event: 'request', requestId, method: event.node.req.method,
      status: event.node.res.statusCode, elapsedMs: Math.round(performance.now() - start) }))
  })
})
