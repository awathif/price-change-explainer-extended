const SCALE = 10n ** 12n
const places = 12
const abs = value => value < 0n ? -value : value

export function decimal(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,12}))?$/.exec(String(value))
  if (!match) throw new Error('Unsupported decimal')
  const [, sign, whole, fraction = ''] = match
  const amount = BigInt(whole) * SCALE + BigInt(fraction.padEnd(places, '0'))
  return sign ? -amount : amount
}

export function format(value, precision = 4) {
  const amount = abs(value)
  const tail = String(amount % SCALE).padStart(places, '0').slice(0, precision)
  return (value < 0n ? '-' : '') + String(amount / SCALE) + (tail ? '.' + tail : '')
}

function rounded(value, precision) {
  const factor = 10n ** BigInt(places - precision)
  return (value + (value < 0n ? -factor : factor) / 2n) / factor * factor
}

const sum = values => values.reduce((total, value) => total + value, 0n)
const average = values => values.length ? sum(values) / BigInt(values.length) : 0n
const multiply = (left, right) => left * right / SCALE

export function rateAt(data, currency, date) {
  const rate = data.fx[currency]?.findLast(row => row.date <= date)
  return rate ? decimal(rate.rate) : null
}

export function normalized(data, offer, date, price = offer.price) {
  const rate = rateAt(data, offer.currency, date)
  return rate === null ? null : multiply(decimal(price), rate) / BigInt(offer.per)
}

export function activeOffers(data, item, date) {
  return (data.conditions[item] ?? []).filter(offer => offer.date <= date && date <= offer.until)
}

export function priceEvidence(data, item, offer) {
  const candidates = (data.remarks[item] ?? []).filter(row =>
    row.supplier === offer.supplier && row.date === offer.date)
  const matches = candidates.filter(row => row.price && row.currency === offer.currency &&
    (row.per === null || row.per === offer.per) && abs(decimal(row.price) - decimal(offer.price)) <= decimal('0.005'))
  const exact = new Set(matches.map(row => decimal(row.price)))
  const conflict = matches.length !== candidates.length || exact.size > 1 ||
    new Set(matches.map(row => row.reason)).size > 1
  return { exact: !conflict && exact.size === 1 ? matches[0].price : null, matches, candidates, conflict }
}

function recostLine(data, line, submissions, date) {
  const problems = []
  const baseline = decimal(line.unit)
  const offers = activeOffers(data, line.item, data.date)
  const details = offers.map(offer => {
    const evidence = priceEvidence(data, line.item, offer)
    const nominal = normalized(data, offer, data.date)
    const refined = evidence.exact ? normalized(data, offer, data.date, evidence.exact) : nominal
    const uncertainty = normalized(data, offer, data.date, '0.005')
    return { offer, nominal, refined, uncertainty, evidence }
  })
  const validFx = details.every(entry => entry.nominal !== null)
  const distinct = new Set(offers.map(offer => offer.supplier)).size === offers.length
  const error = validFx ? abs(average(details.map(entry => entry.nominal)) - baseline) : null
  // The condition report rounds every quote to cents. Verify the SAP value lies inside its rounding bounds.
  const tolerance = validFx ? average(details.map(entry => entry.uncertainty)) + decimal('0.000005') : null
  const valueMatches = abs(rounded(multiply(baseline, decimal(line.qty)), 4) - decimal(line.value)) <= decimal('0.0001')
  if (!validFx || !distinct || error > tolerance || !valueMatches || !offers.length) {
    return { unit: null, problems: ['SAP baseline could not be reconciled for this component.'], applied: [] }
  }
  const baselineTotal = baseline * BigInt(offers.length)
  const knownTotal = sum(details.filter(entry => entry.evidence.exact).map(entry => entry.refined))
  const estimated = details.filter(entry => !entry.evidence.exact)
  const allEstimateTotal = sum(details.map(entry => entry.refined))
  const estimateError = baselineTotal - allEstimateTotal
  let oldCosts = new Map(details.map(entry => [entry.offer.supplier, entry.refined]))
  if (estimated.length === 1) {
    // All other supplier prices are corroborated by the workbook. Infer the remaining MYR amount.
    const entry = estimated[0]
    const remainder = baselineTotal - knownTotal
    if (abs(remainder - entry.nominal) <= entry.uncertainty + decimal('0.00005')) {
      oldCosts.set(entry.offer.supplier, remainder)
    } else {
      problems.push('Workbook precision differs from the SAP baseline.')
      oldCosts = new Map(details.map(value => [value.offer.supplier, value.nominal]))
    }
  }
  if (offers.length === 1) oldCosts.set(offers[0].supplier, baseline)
  if (estimated.length === 0 && abs(estimateError) > decimal('0.00005')) {
    problems.push('Workbook precision differs from the SAP baseline.')
    oldCosts = new Map(details.map(entry => [entry.offer.supplier, entry.nominal]))
  }
  const applied = []
  const replacements = new Map()
  let change = 0n
  for (const quote of submissions.filter(row => row.item === line.item && row.effective <= date)) {
    const previous = offers.find(row => row.supplier === quote.supplier)
    const imported = activeOffers(data, line.item, date).find(row => row.supplier === quote.supplier)
    if ((imported && quote.effective < imported.date) || quote.effective < data.date && !previous) continue
    if (!(data.conditions[line.item] ?? []).some(row => row.supplier === quote.supplier)) {
      problems.push('An approved submission has an item or supplier absent from the latest import.')
      continue
    }
    const cost = normalized(data, quote, data.date)
    if (cost === null) return { unit: null, problems: [...problems, 'An approved price is missing a MYR exchange rate.'], applied }
    if (estimated.length > 1 && previous && !details.find(entry => entry.offer === previous).evidence.exact) {
      problems.push('A replaced supplier quote is rounded in SAP. Its submission impact is an estimate.')
    }
    const previousCost = oldCosts.get(quote.supplier)
    change += cost - (previousCost ?? 0n)
    oldCosts.set(quote.supplier, cost)
    replacements.set(quote.supplier, cost)
    applied.push({ supplier: data.vendors[quote.supplier], date: quote.effective, submitted: quote.created,
      submission: quote.id, reason: quote.reason, movement: previousCost === undefined ? 'New supplier offer' :
        cost > previousCost ? 'Up' : cost < previousCost ? 'Down' : 'No confirmed change' })
  }
  const newAverage = offers.every(offer => replacements.has(offer.supplier))
    ? average([...replacements.values()])
    : (baselineTotal + change) / BigInt(oldCosts.size)
  return { unit: rounded(newAverage, 5), problems, applied }
}

function historicalReasons(data, line, old, historicalDelta) {
  if (!historicalDelta) return []
  return activeOffers(data, line.item, data.date).flatMap(offer => {
    const { matches, candidates, conflict } = priceEvidence(data, line.item, offer)
    const base = { supplier: data.vendors[offer.supplier], date: offer.date }
    const previous = old?.offers.find(row => row.supplier === offer.supplier)
    const price = matches[0]?.price ?? offer.price
    if (previous?.currency === offer.currency) {
      const diff = decimal(price) / BigInt(offer.per) - decimal(previous.price) / BigInt(previous.per)
      const tolerance = matches.length ? 0n : decimal('0.005') / BigInt(offer.per)
      base.movement = diff > tolerance ? 'Up' : diff < -tolerance ? 'Down' : 'No confirmed change'
    }
    if (!offer.date.startsWith(data.date.slice(0, 4)) || !matches.length) {
      return [{ ...base, flag: candidates.length ? 'Supplier quote could not be matched' : 'No reason recorded',
        candidates: candidates.map(row => row.source) }]
    }
    return matches.map(row => ({ ...base, reason: row.reason, source: row.source, flag: conflict ? 'Conflicting workbook rows' : null }))
  })
}

export function costReport(data, product, submissions, date) {
  const current = data.products[product]
  const old = data.old[product]
  const rows = new Map()
  for (const line of old?.lines ?? []) {
    const group = rows.get(line.item) ?? { old: 0n, current: 0n, projected: 0n, currentLines: [], oldLines: [], reasons: [], notes: [] }
    group.old += decimal(line.value)
    group.oldLines.push(line)
    rows.set(line.item, group)
  }
  for (const line of current.lines) {
    const group = rows.get(line.item) ?? { old: 0n, current: 0n, projected: 0n, currentLines: [], oldLines: [], reasons: [], notes: [] }
    group.current += decimal(line.value)
    const result = recostLine(data, line, submissions, date)
    const value = result.unit === null ? null : rounded(multiply(result.unit, decimal(line.qty)), 4)
    if (!result.applied.length && value !== null) group.projected = group.projected === null ? null : group.projected + decimal(line.value)
    else group.projected = value === null || group.projected === null ? null : group.projected + value
    group.currentLines.push(line)
    group.notes.push(...result.problems)
    for (const reason of result.applied) if (!group.reasons.some(row => row.submission === reason.submission)) group.reasons.push(reason)
    rows.set(line.item, group)
  }
  const comparable = !current.blocked && [...rows.values()].every(row => row.projected !== null)
  const projected = comparable ? sum([...rows.values()].map(row => row.projected)) : null
  const results = [...rows].map(([item, row]) => {
    const previous = old ? row.old : null
    const historicalDelta = previous === null ? null : row.current - previous
    const eligible = comparable ? row.projected : null
    const delta = eligible === null ? null : eligible - row.current
    const notes = [...new Set(row.notes)]
    if (old && !row.oldLines.length) notes.push('Added to the BOM.')
    if (old && !row.currentLines.length) notes.push('Removed from the BOM.')
    if (row.oldLines.length && row.currentLines.length &&
        sum(row.oldLines.map(line => decimal(line.qty))) !== sum(row.currentLines.map(line => decimal(line.qty)))) {
      notes.push('BOM quantities changed.')
    }
    const evidence = row.currentLines.length ? historicalReasons(data, row.currentLines[0], row.oldLines[0], historicalDelta) : []
    return { item, name: data.items[item] ?? item, previous: previous === null ? null : format(previous),
      sap: format(row.current), projected: eligible === null ? null : format(eligible),
      historicalDelta: historicalDelta === null ? null : format(historicalDelta),
      submissionDelta: delta === null ? null : format(delta),
      totalDelta: eligible === null || previous === null ? null : format(eligible - previous),
      sources: [...row.oldLines, ...row.currentLines].map(line => line.source), notes,
      reasons: [...evidence, ...row.reasons] }
  })
  results.sort((a,b) => Number(abs(decimal(b.totalDelta ?? b.historicalDelta ?? b.submissionDelta ?? '0')) -
                               abs(decimal(a.totalDelta ?? a.historicalDelta ?? a.submissionDelta ?? '0'))))
  const sap = decimal(current.total)
  return { product, name: current.name, date, sapDate: data.date, sap: format(sap), old: old ? format(decimal(old.total)) : null,
    projected: projected === null ? null : format(projected),
    historicalDelta: old ? format(sap - decimal(old.total)) : null,
    submissionDelta: projected === null ? null : format(projected - sap),
    baseline: comparable ? 'SAP baseline reconciled within the exported price precision.' : 'SAP baseline or approved prices could not be reconciled.',
    rows: results }
}
