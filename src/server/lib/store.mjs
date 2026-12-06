import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const migrations = [`
CREATE TABLE legacy (id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL, imported_at TEXT NOT NULL);
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('supplier','manager','procurement','admin')),
  supplier TEXT, enabled INTEGER NOT NULL DEFAULT 1, failures INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0, CHECK ((role='supplier') = (supplier IS NOT NULL))
);
CREATE TABLE sessions (token TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE submissions (
  id INTEGER PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), supplier TEXT NOT NULL, item TEXT NOT NULL,
  price TEXT NOT NULL, currency TEXT NOT NULL, per INTEGER NOT NULL CHECK(per IN (1,100,1000)),
  effective TEXT NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  flag TEXT, reviewed_by INTEGER REFERENCES accounts(id), reviewed_at TEXT, review_reason TEXT,
  UNIQUE(supplier,item,effective,price,currency,per)
);
CREATE UNIQUE INDEX single_approved_date ON submissions(supplier,item,effective) WHERE status='approved';
CREATE INDEX supplier_history ON submissions(supplier,id);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY, timestamp TEXT NOT NULL, actor INTEGER REFERENCES accounts(id), action TEXT NOT NULL,
  subject TEXT, old_value TEXT, new_value TEXT, reason TEXT
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'Audit is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'Audit is append-only'); END;
CREATE TABLE ai_calls (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, actor INTEGER NOT NULL REFERENCES accounts(id),
  reserve INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX ai_by_day ON ai_calls(day);
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
`]

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  transaction(db, () => {
    const { user_version: version } = db.prepare('PRAGMA user_version').get()
    if (version > migrations.length) throw new Error('Database requires a newer application version.')
    for (let i = version; i < migrations.length; i++) {
      db.exec(migrations[i])
      db.exec(`PRAGMA user_version=${i + 1}`)
    }
  })
  return db
}

export function transaction(db, task) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = task()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function audit(db, actor, action, subject, before = null, after = null, reason = null) {
  db.prepare('INSERT INTO audit(timestamp,actor,action,subject,old_value,new_value,reason) VALUES(?,?,?,?,?,?,?)')
    .run(new Date().toISOString(), actor, action, subject, JSON.stringify(before), JSON.stringify(after), reason)
}

export const businessDate = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date)

let live
export function store() {
  return live ??= openStore(process.env.DB_PATH || '.data/procurement.sqlite')
}
export function closeStore() {
  live?.close()
  live = undefined
}
