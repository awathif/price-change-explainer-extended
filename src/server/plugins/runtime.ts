/// <reference types="node" />
import { closeStore, store, transaction } from '../lib/store.mjs'
import { snapshot } from '../lib/snapshot.mjs'
import { auditEffective } from '../lib/workflow.mjs'

export default defineNitroPlugin((nitro) => {
  const maintain = () => {
    try {
      const db = store()
      auditEffective(db, snapshot(db, false))
      transaction(db, () => {
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
        db.prepare('DELETE FROM rate_limits WHERE expires<=?').run(Date.now())
      })
    } catch {
      console.error(JSON.stringify({ event: 'maintenance_failed' }))
    }
  }
  maintain()
  const timer = setInterval(maintain, 60_000)
  timer.unref()
  nitro.hooks.hook('close', () => {
    clearInterval(timer)
    closeStore()
  })
  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = event.context.cspNonce
    if (!nonce) return
    for (const part of [html.head, html.body, html.bodyAppend, html.bodyPrepend]) {
      if (!part) continue
      for (let i = 0; i < part.length; i++) {
        part[i] = part[i]!.replace(/<script(?=[\s>])/g, '<script nonce="' + nonce + '"')
      }
    }
  })
})
