import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { join, resolve } from 'node:path'
import { audit, transaction } from './store.mjs'
import { AppError } from './accounts.mjs'

const exec = promisify(execFile)
let cachedRow

export function snapshot(db, required = true) {
  const row = db.prepare('SELECT imported_at FROM legacy WHERE id=1').get()
  if (!row) {
    if (required) throw new AppError(503, 'Legacy data is unavailable. Ask an administrator to import it.')
    return null
  }
  if (!cachedRow || cachedRow.db !== db || cachedRow.timestamp !== row.imported_at) {
    cachedRow = { db, timestamp: row.imported_at, data: JSON.parse(db.prepare('SELECT snapshot FROM legacy WHERE id=1').get().snapshot) }
  }
  return cachedRow.data
}

export function saveSnapshot(db, data, actor = null) {
  const now = new Date().toISOString()
  transaction(db, () => {
    db.prepare(`INSERT INTO legacy VALUES(1,?,?) ON CONFLICT(id)
      DO UPDATE SET snapshot=excluded.snapshot,imported_at=excluded.imported_at`).run(JSON.stringify(data), now)
    audit(db, actor, 'legacy_import', null, null, { products: Object.keys(data.products).length, warnings: data.warnings.length })
  })
  cachedRow = undefined
  return { date: data.date, products: Object.keys(data.products).length, warnings: data.warnings.length }
}

let importing = false
export async function importLegacy(db, actor = null) {
  if (importing) throw new AppError(409, 'An import is already running.')
  const { LEGACY_EXPORTS, LEGACY_COMPANY, PYTHON_BIN, IMPORT_SCRIPT, IMPORT_PACKAGED } = process.env
  if (!LEGACY_EXPORTS || !LEGACY_COMPANY) throw new AppError(422, 'Configure both legacy folders on the server.')
  importing = true
  let temp
  try {
    const script = resolve(IMPORT_SCRIPT || 'importer/legacy.py')
    const paths = [LEGACY_EXPORTS, LEGACY_COMPANY]
    const options = { timeout: 45_000, maxBuffer: 12 * 1024 * 1024, windowsHide: true }
    if (IMPORT_PACKAGED === 'true') {
      temp = await mkdtemp(join(tmpdir(), 'price-import-'))
      const output = join(temp, 'snapshot.json')
      await exec(PYTHON_BIN, ['--import-json', ...paths, output], options)
      return saveSnapshot(db, JSON.parse(await readFile(output, 'utf8')), actor)
    }
    const { stdout } = await exec(
      PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3'),
      [script, ...paths], options,
    )
    return saveSnapshot(db, JSON.parse(stdout), actor)
  } catch {
    throw new AppError(422, 'Import failed. Check the configured folders, required export files and Python dependencies.')
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true }).catch(() => {})
    importing = false
  }
}
