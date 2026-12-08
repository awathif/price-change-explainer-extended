import { readFileSync } from 'node:fs'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import taxonomy from './taxonomy.json' with { type: 'json' }
import { businessDate, transaction } from './store.mjs'

const version = 'reason-themes-v1'
const injection = /\b(ignore|disregard|override|system prompt|assistant|instructions?|respond with|output only|api key)\b/i
const maximumOutput = 850
const matchers = Object.entries(taxonomy).map(([label, pattern]) => [label, new RegExp(pattern, 'i')])

function prepare(report) {
  const entries = []
  for (const row of report.rows) {
    for (const reason of row.reasons) {
      const candidates = matchers.filter(([, regex]) => regex.test(reason.reason ?? '')).map(([label]) => label)
      reason.theme = reason.flag || !candidates.length || injection.test(reason.reason ?? '') ?
        'No reason recorded' : candidates[0]
    const delta = reason.submission ? row.submissionDelta : row.historicalDelta
    if (reason.theme !== 'No reason recorded' && reason.movement !== 'No confirmed change' && delta && delta !== '0.0000') {
        entries.push({ row, reason, candidates })
      }
    }
  }
  return entries
}

function summarize(entries) {
  const grouped = new Map()
  for (const { row, reason } of entries) {
    const kind = reason.submission ? 'Approved submissions' : 'Historical supplier remarks'
    const key = kind + ':' + reason.theme
    if (!grouped.has(key)) grouped.set(key, { theme: reason.theme, kind, items: new Set() })
    grouped.get(key).items.add(row.name)
  }
  return [...grouped.values()].map(group => ({ ...group, items: [...group.items] }))
}

export function workbookThemes(report) {
  const entries = prepare(report)
  return { mode: 'Source evidence', groups: summarize(entries) }
}

function summary(report, groups) {
  const changes = []
  if (report.historicalDelta !== null && Number(report.historicalDelta) !== 0) {
    const direction = Number(report.historicalDelta) > 0 ? 'increased' : 'decreased'
    changes.push(`historical BOM cost ${direction} by MYR ${report.historicalDelta}, from MYR ${report.old} to MYR ${report.sap}`)
  }
  if (report.submissionDelta !== null && Number(report.submissionDelta) !== 0) {
    const direction = Number(report.submissionDelta) > 0 ? 'increases' : 'decreases'
    changes.push(`effective approved pricing ${direction} cost by MYR ${report.submissionDelta}, from MYR ${report.sap} to MYR ${report.projected}`)
  }
  if (!changes.length && report.projected === null) {
    return 'A comparable total change is unavailable; check the component evidence.'
  }
  const costChange = changes.length ? `${report.name}: ${changes.join('; ')}.` :
    `${report.name}: no total cost change is shown in the available comparison.`
  const change = groups.length
    ? `Source remarks were classified as ${[...new Set(groups.map(group => group.theme))].slice(0, 2).join(' and ')}.`
    : 'No supplier explanation was verified for this change.'
  return `${costChange} ${change} Supplier remarks describe reported reasons, not proven causes.`
}

function setting(name, fallback) {
  const value = process.env[name] ?? fallback
  return /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : 0
}

function reserve(db, actor, units) {
  const cap = setting('AI_DAILY_MICRO_USD', 50000)
  const now = Date.now()
  const day = businessDate()
  return transaction(db, () => {
    const requests = db.prepare('SELECT COUNT(*) AS n FROM ai_calls WHERE actor=? AND created>?').get(actor, now - 60_000).n
    const spent = db.prepare('SELECT COALESCE(SUM(reserve),0) AS n FROM ai_calls WHERE day=?').get(day).n
    if (requests >= 4 || spent + units > cap) return false
    db.prepare('INSERT INTO ai_calls(day,actor,reserve,created) VALUES(?,?,?,?)').run(day, actor, units, now)
    return true
  })
}

export async function explain(db, report, actor) {
  const entries = prepare(report)
  const result = (mode) => {
    const groups = summarize(entries)
    return { mode, groups, summary: summary(report, groups),
      summaryLabel: mode === 'AI-classified themes' ? 'AI short summary' : 'Source-based summary' }
  }
  const key = process.env.LLM_API_KEY
  const model = process.env.LLM_MODEL || 'gpt-4o-mini'
  const inputRate = setting('AI_INPUT_MICRO_USD_PER_1K', 150)
  const outputRate = setting('AI_OUTPUT_MICRO_USD_PER_1K', 600)
  if (!key || !entries.length) return result('Source evidence')
  if (!inputRate || !outputRate) return result('Source evidence · AI billing settings are missing')
  const deadline = Date.now() + 24_000
  let prompt
  try {
    prompt = readFileSync(resolve(process.env.AI_PROMPT_PATH || 'prompts/reason-themes-v1.txt'), 'utf-8')
  } catch {
    return result('Source evidence · AI prompt unavailable')
  }
  const input = entries.slice(0, 48).map(({ candidates }, id) => ({ id, eligible: candidates }))
  const json = JSON.stringify(input)
  // UTF-8 byte length plus protocol overhead bounds billed input tokens conservatively.
  const inputUpper = Buffer.byteLength(json) + Buffer.byteLength(prompt) + 512
  const cost = Math.ceil((inputUpper * inputRate + maximumOutput * outputRate) / 1000)
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (!reserve(db, actor, cost)) return result('Source evidence · AI limit reached')
    const started = Date.now()
    let inputTokens, outputTokens, validatedThemes
    let status = 'fallback'
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(Math.max(1, Math.min(11000, deadline - started))),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, max_completion_tokens: maximumOutput, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: prompt }, { role: 'user', content: json }] }),
      })
      if (!response.ok) {
        if ([401, 402, 403].includes(response.status) && process.env.AI_SETTINGS_SIGNAL) {
          await writeFile(process.env.AI_SETTINGS_SIGNAL, '').catch(() => {})
        }
        if (response.status !== 429 && response.status < 500) return result('Source evidence · AI provider rejected the request')
        continue
      }
      const body = await response.json()
      inputTokens = body.usage?.prompt_tokens
      outputTokens = body.usage?.completion_tokens
      const output = JSON.parse(body.choices[0].message.content)
      const themes = output.themes
      if (Object.keys(output).length !== 1 || !themes || typeof themes !== 'object' || Array.isArray(themes) ||
          Object.keys(themes).length !== input.length || !input.every(entry => entry.eligible.includes(themes[entry.id]))) {
        return result('Source evidence · AI output could not be verified')
      }
      for (const entry of input) entries[entry.id].reason.theme = themes[entry.id]
      validatedThemes = [...new Set(Object.values(themes))].sort()
      status = 'validated'
      return result('AI-classified themes')
    } catch {
      if (Date.now() >= deadline) break
    } finally {
      const logPath = resolve(process.env.AI_LOG_PATH || '../logs/ai-runs.jsonl')
      try {
        await mkdir(dirname(logPath), { recursive: true, mode: 0o700 })
        await appendFile(logPath, JSON.stringify({
          time: new Date().toISOString(), event: 'ai_call', model, prompt: version, attempt, status,
          inputTokens, outputTokens, inputRows: input.length, inputCharacters: json.length, validatedThemes,
          elapsedMs: Date.now() - started, reservedMicroUsd: cost,
        }) + '\n', { encoding: 'utf8', mode: 0o600 })
      } catch {
        console.error(JSON.stringify({ event: 'ai_call_log_error', category: 'file_write' }))
      }
    }
  }
  return result('Source evidence · AI temporarily unavailable')
}
