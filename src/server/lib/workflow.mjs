import { AppError } from './accounts.mjs'
import { activeOffers, normalized, priceEvidence } from './costing.mjs'
import { audit, businessDate, transaction } from './store.mjs'

const columns = 'id,item,supplier,price,currency,per,effective,reason,created,status,flag,reviewed_at,review_reason'

export function supplierItems(data, supplier) {
  return Object.keys(data.conditions).filter(item => data.conditions[item].some(row => row.supplier === supplier))
    .map(item => ({ item, name: data.items[item] }))
}

export function history(db, supplier) {
  return db.prepare('SELECT ' + columns + ' FROM submissions WHERE supplier=? ORDER BY id DESC LIMIT 200').all(supplier)
}

export function queue(db) {
  return db.prepare('SELECT ' + columns + " FROM submissions WHERE status='pending' ORDER BY id LIMIT 200").all()
}

export function reviewHistory(db) {
  return db.prepare('SELECT ' + columns + " FROM submissions WHERE status IN ('approved','rejected') " +
    'ORDER BY reviewed_at DESC,id DESC LIMIT 200').all()
}

export function supplierCurrentItems(db, data, supplier, date) {
  const approved = eligiblePrices(db, date).filter(row => row.supplier === supplier)
  return supplierItems(data, supplier).map(item => {
    const sap = activeOffers(data, item.item, date)
      .filter(row => row.supplier === supplier)
      .sort((left, right) => right.date.localeCompare(left.date))[0]
    const quote = approved.find(row => row.item === item.item)
    const current = quote && (!sap || quote.effective >= sap.date)
      ? { price: quote.price, currency: quote.currency, per: quote.per, effective: quote.effective,
          until: null, source: 'Approved portal price' }
      : sap
        ? { price: sap.price, currency: sap.currency, per: sap.per, effective: sap.date,
            until: sap.until, source: 'Current SAP condition' }
        : null
    return { ...item, current }
  })
}

export function eligiblePrices(db, date) {
  return db.prepare(
    "SELECT " + columns + " FROM submissions s WHERE s.status='approved' AND s.effective<=? AND s.id=(" +
    "SELECT x.id FROM submissions x WHERE x.status='approved' AND x.item=s.item AND x.supplier=s.supplier AND x.effective<=? " +
    'ORDER BY x.effective DESC,x.id DESC LIMIT 1) ORDER BY s.item,s.supplier',
  ).all(date, date)
}

function previousPrice(db, data, item, supplier, date, exclude = 0) {
  const submitted = db.prepare(
    "SELECT " + columns + " FROM submissions WHERE item=? AND supplier=? AND status='approved' AND effective<=? AND id<>? ORDER BY effective DESC LIMIT 1",
  ).get(item, supplier, date, exclude)
  const fromSAP = activeOffers(data, item, date).find(row => row.supplier === supplier)
  if (submitted && (!fromSAP || submitted.effective >= fromSAP.date)) return submitted
  if (!fromSAP) return null
  const precise = priceEvidence(data, item, fromSAP).exact
  return precise ? { ...fromSAP, price: precise } : fromSAP
}

export function submit(db, data, actor, input) {
  if (!supplierItems(data, actor.supplier).some(row => row.item === input.item)) {
    throw new AppError(403, 'This item is outside your supplier account.')
  }
  if (!Object.hasOwn(data.fx, input.currency)) throw new AppError(422, 'Select a currency from the imported exchange rates.')
  if (input.effective < data.date) throw new AppError(422, 'Use an effective date on or after the current SAP costing date.')
  const current = normalized(data, input, data.date)
  if (current === null) throw new AppError(422, 'This currency has no rate at the current SAP costing date.')
  return transaction(db, () => {
    if (db.prepare('SELECT id FROM submissions WHERE supplier=? AND item=? AND price=? AND currency=? AND per=? AND effective=?')
      .get(actor.supplier, input.item, input.price, input.currency, input.per, input.effective)) {
      throw new AppError(409, 'This quote was already submitted.')
    }
    if (db.prepare("SELECT id FROM submissions WHERE supplier=? AND item=? AND effective=? AND status IN ('pending','approved')")
      .get(actor.supplier, input.item, input.effective)) throw new AppError(409, 'An active submission already covers this item and date.')
    const previous = previousPrice(db, data, input.item, actor.supplier, input.effective)
      ?? previousPrice(db, data, input.item, actor.supplier, data.date)
    const old = previous && normalized(data, previous, data.date)
    const difference = old === null ? 0n : current > old ? current - old : old - current
    const flag = !old ? 'Previous comparable price unavailable' :
      difference * 100n > old * 30n ? 'Changes by more than 30% in MYR per unit' : null
    const created = new Date().toISOString()
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO submissions(account,supplier,item,price,currency,per,effective,reason,created,flag)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(actor.id, actor.supplier, input.item, input.price, input.currency,
                                      input.per, input.effective, input.reason, created, flag)
    const id = Number(lastInsertRowid)
    audit(db, actor.id, 'submission', String(id), null, { ...input, supplier: actor.supplier, status: 'pending', flag }, input.reason)
    return { id, status: 'pending', flag }
  })
}

export function review(db, data, actor, decision) {
  return transaction(db, () => {
    const row = db.prepare('SELECT * FROM submissions WHERE id=?').get(decision.id)
    if (!row) throw new AppError(404, 'Submission not found.')
    if (row.status !== 'pending') throw new AppError(409, 'This submission has already been reviewed.')
    if (decision.status === 'approved') {
      if (!supplierItems(data, row.supplier).some(item => item.item === row.item)) {
        throw new AppError(409, 'This item and supplier are absent from the latest import.')
      }
      if (row.effective < data.date || normalized(data, row, data.date) === null) {
        throw new AppError(409, 'Request a new quote for a valid effective date and currency.')
      }
      if (db.prepare("SELECT id FROM submissions WHERE item=? AND supplier=? AND effective=? AND status='approved'")
        .get(row.item, row.supplier, row.effective)) throw new AppError(409, 'Another price is already approved for this item and date.')
    }
    const when = new Date().toISOString()
    db.prepare('UPDATE submissions SET status=?,reviewed_by=?,reviewed_at=?,review_reason=? WHERE id=?')
      .run(decision.status, actor.id, when, decision.reason, decision.id)
    audit(db, actor.id, decision.status === 'approved' ? 'approval' : 'rejection', String(row.id),
      { status: 'pending' }, { status: decision.status }, decision.reason)
    if (decision.status === 'approved') {
      const previous = previousPrice(db, data, row.item, row.supplier, row.effective, row.id)
      audit(db, actor.id, 'price_scheduled', String(row.id), priceValue(previous),
        { ...priceValue(row), effective: row.effective, supplier: row.supplier, item: row.item }, row.reason)
    }
    return { id: row.id, status: decision.status }
  })
}

function priceValue(row) {
  return row ? { price: row.price, currency: row.currency, per: row.per } : null
}

export function auditEffective(db, data) {
  if (!data) return
  transaction(db, () => {
    const due = db.prepare(`
      SELECT s.* FROM submissions s WHERE status='approved' AND effective<=?
      AND NOT EXISTS (SELECT 1 FROM audit WHERE action='price_effective' AND subject=CAST(s.id AS TEXT))
      ORDER BY effective,id`).all(businessDate())
    for (const row of due) {
      const previous = previousPrice(db, data, row.item, row.supplier, row.effective, row.id)
      audit(db, row.reviewed_by, 'price_effective', String(row.id), priceValue(previous),
        { ...priceValue(row), effective: row.effective, supplier: row.supplier, item: row.item }, row.reason)
    }
  })
}

export function exportPrices(db, data) {
  const header = ['MATNR','LIFNR','Price','Currency','Price unit','Effective date','Supplier reason','Submission']
  const escape = value => {
    let field = String(value)
    if (/^[\s]*[=+@-]|^[\t\r\n]/.test(field)) field = "'" + field
    return '"' + field.replaceAll('"', '""') + '"'
  }
  const prices = eligiblePrices(db, businessDate()).filter(row => row.effective >= data.date &&
    supplierItems(data, row.supplier).some(item => item.item === row.item))
  const lines = prices.map(row => [
    row.item.padStart(18, '0'), row.supplier.padStart(10, '0'), row.price, row.currency, row.per, row.effective, row.reason, row.id,
  ])
  return [header, ...lines].map(row => row.map(escape).join(',')).join('\r\n') + '\r\n'
}
