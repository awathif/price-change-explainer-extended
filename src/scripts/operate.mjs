import { backup } from 'node:sqlite'
import { access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve } from 'node:path'
import { createAccount } from '../server/lib/accounts.mjs'
import { importLegacy, snapshot } from '../server/lib/snapshot.mjs'
import { openStore } from '../server/lib/store.mjs'
import * as schemas from '../server/lib/validation.mjs'

const [command, argument] = process.argv.slice(2)
const path = process.env.DB_PATH || '.data/procurement.sqlite'

async function mustBeNew(target) {
  try {
    await access(target, constants.F_OK)
    throw new Error('Destination already exists. Choose a new file.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function bootstrap(db) {
  const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env
  if (db.prepare("SELECT id FROM accounts WHERE role='admin' LIMIT 1").get()) return
  if (!ADMIN_EMAIL && !ADMIN_NAME && !ADMIN_PASSWORD) {
    if (command === 'bootstrap') throw new Error('Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD.')
    console.info(JSON.stringify({ event: 'awaiting_administrator' }))
    return
  }
  const input = schemas.account.safeParse({ email: ADMIN_EMAIL, name: ADMIN_NAME, password: ADMIN_PASSWORD, role: 'admin' })
  if (!input.success) throw new Error('Set a valid administrator name, email and password of at least 12 characters.')
  await createAccount(db, input.data)
  console.info(JSON.stringify({ event: 'administrator_created' }))
}

let db
try {
  if (command === 'restore') {
    if (!argument) throw new Error('A backup file is required.')
    const source = resolve(argument)
    const target = resolve(path)
    await access(source, constants.R_OK)
    await mustBeNew(target)
    db = openStore(source)
    if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Backup did not pass SQLite integrity check.')
    await backup(db, target)
    console.info(JSON.stringify({ event: 'database_restored' }))
  } else {
    db = openStore(path)
    switch (command) {
      case 'init':
        if (!snapshot(db, false) && process.env.LEGACY_EXPORTS && process.env.LEGACY_COMPANY) {
          console.info(JSON.stringify({ event: 'legacy_import', ...await importLegacy(db) }))
        }
        await bootstrap(db)
        break
      case 'bootstrap':
        await bootstrap(db)
        break
      case 'import':
        console.info(JSON.stringify({ event: 'legacy_import', ...await importLegacy(db) }))
        break
      case 'backup':
        if (!argument) throw new Error('Choose a destination for the database backup.')
        await mustBeNew(resolve(argument))
        await backup(db, resolve(argument))
        console.info(JSON.stringify({ event: 'database_backed_up' }))
        break
      default:
        throw new Error('Use init, bootstrap, import, backup FILE, or restore FILE.')
    }
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  db?.close()
}
