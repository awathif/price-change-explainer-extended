import {
  createError, deleteCookie, getCookie, getHeader, getMethod, getQuery, getRequestIP, getRequestURL,
  setCookie, setResponseHeader, setResponseStatus,
} from 'h3'
import { AppError, accounts, applyRate, createAccount, disableAccount, requireRole, sessionAccount, signIn, signOut } from './accounts.mjs'
import { explain, workbookThemes } from './ai.mjs'
import { costReport } from './costing.mjs'
import { importLegacy, snapshot } from './snapshot.mjs'
import { businessDate, store } from './store.mjs'
import * as schemas from './validation.mjs'
import {
  eligiblePrices, exportPrices, history, queue, review, reviewHistory, submit, supplierCurrentItems, supplierItems,
} from './workflow.mjs'

const tokenName = 'procurement_session'
const cookieOptions = () => ({ path: '/', httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true' })
const maxRequest = 8192

function valid(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new AppError(422, issue.path.length ? issue.path.join('.') + ' — ' + issue.message : issue.message)
  }
  return result.data
}

async function body(event, schema) {
  if (!/^application\/json(?:;|$)/i.test(getHeader(event, 'content-type') ?? '')) {
    throw new AppError(415, 'Send JSON with this request.')
  }
  const origin = getHeader(event, 'origin')
  const expected = process.env.PUBLIC_ORIGIN || getRequestURL(event).origin
  if ((origin && origin !== expected) || getHeader(event, 'sec-fetch-site') === 'cross-site') {
    throw new AppError(403, 'This request must come from the supplier portal.')
  }
  if (Number(getHeader(event, 'content-length')) > maxRequest) throw new AppError(413, 'Request is too large.')
  const chunks = []
  let size = 0
  for await (const chunk of event.node.req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > maxRequest) {
      setResponseHeader(event, 'Connection', 'close')
      throw new AppError(413, 'Request is too large.')
    }
    chunks.push(chunk)
  }
  let input
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new AppError(400, 'The submitted JSON could not be read.')
  }
  return valid(schema, input)
}

function productReport(db, data, input) {
  if (!Object.hasOwn(data.products, input.product)) throw new AppError(404, 'Product not found.')
  const date = input.asOf ?? (businessDate() > data.date ? businessDate() : data.date)
  if (date < data.date) throw new AppError(422, 'Choose a projection date on or after the SAP costing date.')
  return costReport(data, input.product, eligiblePrices(db, date), date)
}

export async function dispatch(event) {
  const path = getRequestURL(event).pathname
  const method = getMethod(event)
  const route = method + ' ' + path
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (route === 'GET /api/health') {
    try {
      const db = store()
      db.prepare('SELECT 1 FROM accounts LIMIT 1').get()
      return { status: 'ok', database: 'ok', legacy: snapshot(db, false) ? 'ready' : 'awaiting import' }
    } catch {
      setResponseStatus(event, 503)
      return { status: 'degraded', database: 'unavailable' }
    }
  }
  try {
    const db = store()
    const ip = getRequestIP(event) || 'unknown'
    if (!applyRate(db, 'api:' + ip, 360, 60_000)) throw new AppError(429, 'Too many requests. Try again in a minute.')
    if (route === 'POST /api/session') {
      const session = await signIn(db, await body(event, schemas.login), ip)
      setCookie(event, tokenName, session.token, { ...cookieOptions(), maxAge: session.duration })
      return { user: session.user }
    }
    const token = getCookie(event, tokenName)
    const actor = sessionAccount(db, token)
    if (route === 'GET /api/session') return { user: actor }
    requireRole(actor, ...schemas.roles)
    switch (route) {
      case 'POST /api/logout':
        await body(event, schemas.disable.pick({}))
        signOut(db, token, actor)
        deleteCookie(event, tokenName, cookieOptions())
        return { signedOut: true }
      case 'GET /api/supplier': {
        requireRole(actor, 'supplier')
        const data = snapshot(db)
        const date = businessDate() > data.date ? businessDate() : data.date
        return { supplierName: data.vendors[actor.supplier] ?? actor.supplier,
          items: supplierCurrentItems(db, data, actor.supplier, date), currencies: Object.keys(data.fx).sort(),
          earliest: data.date, submissions: history(db, actor.supplier) }
      }
      case 'POST /api/supplier': {
        requireRole(actor, 'supplier')
        return submit(db, snapshot(db), actor, await body(event, schemas.quote))
      }
      case 'GET /api/manager': {
        requireRole(actor, 'manager')
        const data = snapshot(db)
        return { items: data.items, suppliers: data.vendors, submissions: queue(db), reviewed: reviewHistory(db),
          warnings: data.warnings, date: data.date }
      }
      case 'POST /api/manager':
        requireRole(actor, 'manager')
        return review(db, snapshot(db), actor, await body(event, schemas.review))
      case 'GET /api/export':
        requireRole(actor, 'manager')
        setResponseHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
        setResponseHeader(event, 'Content-Disposition', 'attachment; filename="approved-sap-prices.csv"')
        return exportPrices(db, snapshot(db))
      case 'GET /api/admin': {
        requireRole(actor, 'admin')
        const data = snapshot(db, false)
        return { accounts: accounts(db), suppliers: data?.vendors ?? {}, warnings: data?.warnings ?? [],
          date: data?.date ?? null }
      }
      case 'POST /api/admin/accounts': {
        requireRole(actor, 'admin')
        const input = await body(event, schemas.account)
        if (input.supplier && !Object.hasOwn(snapshot(db).vendors, input.supplier)) {
          throw new AppError(422, 'Choose an imported SAP supplier.')
        }
        return await createAccount(db, input, actor.id)
      }
      case 'POST /api/admin/disable':
        requireRole(actor, 'admin')
        return disableAccount(db, (await body(event, schemas.disable)).id, actor.id)
      case 'POST /api/admin/import':
        requireRole(actor, 'admin')
        await body(event, schemas.disable.pick({}))
        return await importLegacy(db, actor.id)
      case 'GET /api/products': {
        requireRole(actor, 'procurement')
        const data = snapshot(db)
        return { date: data.date, products: Object.entries(data.products).map(([id, value]) => ({ id, name: value.name })) }
      }
      case 'GET /api/comparison': {
        requireRole(actor, 'procurement')
        const report = productReport(db, snapshot(db), valid(schemas.product, getQuery(event)))
        return { ...report, answer: workbookThemes(report) }
      }
      case 'POST /api/explain': {
        requireRole(actor, 'procurement')
        const input = await body(event, schemas.product)
        const report = productReport(db, snapshot(db), input)
        const answer = await explain(db, report, actor.id)
        return { ...report, answer }
      }
      default:
        throw new AppError(404, 'Endpoint not found.')
    }
  } catch (error) {
    if (error instanceof AppError) throw createError({ statusCode: error.statusCode, data: { message: error.message } })
    console.error(JSON.stringify({ event: 'api_error', requestId: event.context.requestId,
      category: error?.code === 'ERR_SQLITE_ERROR' ? 'database' : 'application' }))
    throw createError({ statusCode: 503, data: { message: 'The service is temporarily unavailable.' } })
  }
}
