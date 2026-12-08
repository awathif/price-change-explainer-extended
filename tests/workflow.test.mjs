import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { requireRole } from '../src/server/lib/accounts.mjs'
import { costReport, decimal, format } from '../src/server/lib/costing.mjs'
import { openStore } from '../src/server/lib/store.mjs'
import { quote } from '../src/server/lib/validation.mjs'

const candidate = { item: '100005', price: '1.5000', currency: 'MYR', per: 1, effective: '2026-12-01',
  reason: 'Plastic resin and material cost increased.' }
const python = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3')
const dirs = ['../sample_data/exports', '../sample_data/company_files']
const data = JSON.parse(execFileSync(python, ['importer/legacy.py', ...dirs], { encoding: 'utf-8' }))

test('validates an exact quote, date, unit and meaningful-length reason', () => {
  assert.equal(quote.parse(candidate).price, '1.5')
  assert.equal(format(decimal('1.0001') + decimal('2.0050')), '3.0051')
  for (const invalid of [{ price: 1.5 }, { price: '1e3' }, { price: '0.00' }, { price: '1.0000001' },
    { per: 10 }, { reason: ' ' }, { effective: '2026-02-30' }, { supplier: '100006' }]) {
    assert.equal(quote.safeParse({ ...candidate, ...invalid }).success, false)
  }
})

test('reproduces SAP baseline, sums the row changes, and blocks unreconciled exports', () => {
  const report = costReport(data, '200001', [], data.date)
  assert.equal(report.projected, '61.6005')
  assert.equal(report.old, '58.0214')
  assert.equal(report.historicalDelta, '3.5791')
  assert.equal(report.rows.reduce((sum, row) => sum + decimal(row.historicalDelta), 0n), decimal('3.5791'))
  assert(report.rows.some(row => row.historicalDelta.startsWith('-')))
  const damaged = structuredClone(data)
  damaged.products['200001'].lines[0].unit = '999.0000'
  assert.equal(costReport(damaged, '200001', [], damaged.date).projected, null)
})

test('converts quote units and currencies exactly in a single-supplier BOM', () => {
  const sample = {
    date: '2026-12-01', items: { 1: 'Component' }, vendors: { 2: 'Supplier' }, old: {}, warnings: [],
    remarks: {}, fx: { MYR: [{ date: '1900-01-01', rate: '1' }], USD: [{ date: '2026-01-01', rate: '4.2' }] },
    conditions: { 1: [{ supplier: '2', price: '100.00', per: 100, currency: 'MYR', date: '2026-01-01', until: '9999-12-31' }] },
    products: { 3: { name: 'Product', total: '2.0000', lines: [{ item: '1', unit: '1.00000', qty: '2', value: '2.0000' }] } },
  }
  const offer = { id: 1, item: '1', supplier: '2', price: '300.00', currency: 'USD', per: 1000, effective: '2027-01-01' }
  assert.equal(costReport(sample, '3', [offer], '2026-12-31').projected, '2.0000')
  assert.equal(costReport(sample, '3', [offer], '2027-01-01').projected, '2.5200')
})

test('rejects missing users and suppliers in management and procurement roles', () => {
  assert.throws(() => requireRole(null, 'supplier'), { statusCode: 401 })
  assert.throws(() => requireRole({ role: 'supplier' }, 'manager', 'procurement'), { statusCode: 403 })
})

async function localPort() {
  const server = net.createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise(resolve => server.close(resolve))
  return port
}

test('production journey: import, role isolation, quote, approval, AI, and backup restore', { timeout: 45000 }, async t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'procurement-test-'))
  const port = await localPort()
  const base = 'http://127.0.0.1:' + port
  const password = randomBytes(16).toString('hex')
  const dbPath = path.join(directory, 'portal.sqlite')
  const env = { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', NITRO_HOST: '127.0.0.1',
    PORT: String(port), NITRO_PORT: String(port), PUBLIC_ORIGIN: base, COOKIE_SECURE: 'false',
    DB_PATH: dbPath, AI_PROMPT_PATH: '../prompts/reason-themes-v1.txt', LLM_API_KEY: 'test-provider-standin',
    AI_LOG_PATH: path.join(directory, 'logs', 'ai-runs.jsonl'),
    AI_DAILY_MICRO_USD: '50000', AI_INPUT_MICRO_USD_PER_1K: '150', AI_OUTPUT_MICRO_USD_PER_1K: '600',
    LEGACY_EXPORTS: dirs[0], LEGACY_COMPANY: dirs[1], ADMIN_EMAIL: 'admin@example.test', ADMIN_NAME: 'Demo Admin',
    ADMIN_PASSWORD: password }
  const operate = (...args) => execFileSync(process.execPath, ['scripts/operate.mjs', ...args], { env, encoding: 'utf8' })
  operate('init')
  const child = spawn(process.execPath, ['--import', '../tests/fake-openai.mjs', '.output/server/index.mjs'], { env })
  let logs = ''
  child.stdout.on('data', chunk => { logs += chunk })
  child.stderr.on('data', chunk => { logs += chunk })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const closed = new Promise(resolve => child.once('exit', resolve))
      child.kill()
      await closed
    }
    rmSync(directory, { recursive: true, force: true })
  })
  for (let retry = 0; retry < 60; retry++) {
    if (await fetch(base + '/api/health').then(response => response.ok).catch(() => false)) break
    if (child.exitCode !== null || retry === 59) assert.fail(logs)
    await sleep(100)
  }

  async function request(url, { token, input, status = 200 } = {}) {
    const response = await fetch(base + url, { method: input === undefined ? 'GET' : 'POST',
      headers: { ...(token ? { cookie: token } : {}), ...(input === undefined ? {} : {
        'Content-Type': 'application/json', Origin: base,
      }) }, body: input === undefined ? undefined : JSON.stringify(input) })
    assert.equal(response.status, status, await response.clone().text())
    return response
  }
  async function login(email, expected = 200) {
    const response = await request('/api/session', { input: { email, password }, status: expected })
    if (expected !== 200) return null
    const header = response.headers.get('set-cookie')
    assert.match(header, /HttpOnly/i)
    assert.match(header, /SameSite=Strict/i)
    return header.split(';')[0]
  }
  const home = await request('/')
  assert.match(home.headers.get('content-security-policy'), /script-src 'self' 'nonce-/)
  assert.match(await home.text(), /Procurement workspace/)
  await request('/api/products', { status: 401 })
  const admin = await login('admin@example.test')
  const supplierIds = data.conditions[candidate.item].slice(0, 2).map(row => row.supplier)
  assert.equal(new Set(supplierIds).size, 1, 'Historical conditions are grouped by supplier.')
  const suppliers = [...new Set(data.conditions[candidate.item].map(row => row.supplier))]
  const other = Object.keys(data.vendors).find(id => !suppliers.includes(id))
  for (const [email, name, role, supplier] of [
    ['supplier@example.test', 'Supplier One', 'supplier', suppliers[0]],
    ['other@example.test', 'Supplier Two', 'supplier', other],
    ['manager@example.test', 'Item Manager', 'manager'],
    ['procurement@example.test', 'Procurement User', 'procurement'],
  ]) await request('/api/admin/accounts', { token: admin, input: { email, name, role, password, ...(supplier ? { supplier } : {}) } })
  const first = await login('supplier@example.test')
  const second = await login('other@example.test')
  const manager = await login('manager@example.test')
  const procurement = await login('procurement@example.test')
  await request('/api/supplier', { token: second, input: candidate, status: 403 })
  await request('/api/admin', { token: first, status: 403 })
  await request('/api/manager', { token: first, status: 403 })
  const supplierWorkspace = await (await request('/api/supplier', { token: first })).json()
  assert.equal(supplierWorkspace.supplierName, data.vendors[suppliers[0]])
  assert(supplierWorkspace.items.some(item => item.item === candidate.item && item.current?.price))
  const submitted = await (await request('/api/supplier', { token: first, input: candidate })).json()
  assert.match(submitted.flag, /30%/)
  await request('/api/supplier', { token: first, input: { ...candidate, price: '1.50' }, status: 409 })
  assert.equal((await (await request('/api/supplier', { token: second })).json()).submissions.length, 0)
  const comparisonPath = '/api/comparison?product=200001&asOf=2026-12-01'
  const pending = await (await request(comparisonPath, { token: procurement })).json()
  assert.equal(pending.submissionDelta, '0.0000')
  const pendingManager = await (await request('/api/manager', { token: manager })).json()
  assert(pendingManager.submissions.some(row => row.id === submitted.id))
  assert.equal(pendingManager.reviewed.length, 0)
  await request('/api/manager', { token: manager, input: { id: submitted.id, status: 'approved', reason: 'Supplier provided a material breakdown.' } })
  const approvedManager = await (await request('/api/manager', { token: manager })).json()
  assert(approvedManager.reviewed.some(row => row.id === submitted.id && row.status === 'approved'))
  await request('/api/manager', { token: manager, input: { id: submitted.id, status: 'rejected', reason: 'Already reviewed.' }, status: 409 })
  const approved = await (await request(comparisonPath, { token: procurement })).json()
  assert(Number(approved.submissionDelta) > 0)
  assert(approved.rows.some(row => row.reasons.some(reason => reason.submission === submitted.id && reason.reason === candidate.reason)))
  const explained = await (await request('/api/explain', { token: procurement, input: { product: '200001', asOf: candidate.effective } })).json()
  assert.equal(explained.answer.mode, 'AI-classified themes')
  assert(explained.answer.groups.some(group => group.theme === 'Materials and components' && group.kind === 'Approved submissions'))
  assert.equal(explained.answer.summaryLabel, 'AI short summary')
  assert.match(explained.answer.summary, /MYR/)
  const aiLog = readFileSync(env.AI_LOG_PATH, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert(aiLog.length > 0)
  assert(aiLog.every(row => row.event === 'ai_call' && !('actor' in row) && !('email' in row) &&
    !('reason' in row) && row.model === (env.LLM_MODEL || 'gpt-4o-mini')))
  assert(!readFileSync(env.AI_LOG_PATH, 'utf8').includes(env.LLM_API_KEY))
  const alternate = await (await request('/api/supplier', { token: first, input: { ...candidate, effective: '2027-03-01' } })).json()
  await request('/api/manager', { token: manager, input: { id: alternate.id, status: 'rejected', reason: 'Existing quote remains effective.' } })
  const reviewedManager = await (await request('/api/manager', { token: manager })).json()
  assert(reviewedManager.reviewed.some(row => row.id === alternate.id && row.status === 'rejected'))
  assert((await (await request('/api/supplier', { token: first })).json()).submissions.some(row => row.status === 'rejected'))
  assert.match(await (await request('/api/export', { token: manager })).text(), /Supplier reason/)
  const now = performance.now()
  const samples = await Promise.all(Array.from({ length: 20 }, async () => {
    const start = performance.now()
    await request(comparisonPath, { token: procurement })
    return performance.now() - start
  }))
  const p95 = samples.sort((a, b) => a - b)[18]
  t.diagnostic('20 concurrent authenticated comparisons, p95 ' + Math.round(p95) + ' ms, batch ' + Math.round(performance.now() - now) + ' ms')
  assert(p95 < 1000)
  const backup = path.join(directory, 'backup.sqlite')
  operate('backup', backup)
  const restore = path.join(directory, 'restored.sqlite')
  execFileSync(process.execPath, ['scripts/operate.mjs', 'restore', backup], { env: { ...env, DB_PATH: restore } })
  const restored = openStore(restore)
  try {
    assert.equal(restored.prepare('SELECT status FROM submissions WHERE id=?').get(submitted.id).status, 'approved')
    assert.throws(() => restored.exec('DELETE FROM audit'), /append-only/)
    assert.equal(restored.prepare("SELECT count(*) AS n FROM audit WHERE action='price_scheduled'").get().n, 1)
  } finally {
    restored.close()
  }
  const list = await (await request('/api/admin', { token: admin })).json()
  await request('/api/admin/disable', { token: admin, input: { id: list.accounts.find(row => row.role === 'supplier').id } })
  await request('/api/supplier', { token: first, status: 401 })
})
