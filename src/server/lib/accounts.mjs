import { compare, hash } from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import { audit, transaction } from './store.mjs'

const sessionDuration = 8 * 60 * 60
const unknownHash = await hash(randomBytes(32).toString('hex'), 12)
const fingerprint = text => createHash('sha256').update(text).digest('hex')
const publicColumns = 'id,email,name,role,supplier,enabled'

export class AppError extends Error {
  constructor(status, message) {
    super(message)
    this.statusCode = status
  }
}

export function applyRate(db, key, maximum, duration, now = Date.now()) {
  const result = db.prepare(`
    INSERT INTO rate_limits(key,hits,expires) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END
    RETURNING hits`).get(fingerprint(key), now + duration, now, now)
  return result.hits <= maximum
}

export function sessionAccount(db, token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
  return db.prepare(`SELECT a.id,a.email,a.name,a.role,a.supplier,a.enabled FROM sessions s
    JOIN accounts a ON a.id=s.account WHERE s.token=? AND s.expires>? AND a.enabled=1`)
    .get(fingerprint(token), Date.now()) ?? null
}

export function requireRole(account, ...allowed) {
  if (!account) throw new AppError(401, 'Sign in to continue.')
  if (!allowed.includes(account.role)) throw new AppError(403, 'This action is restricted to another role.')
  return account
}

export async function signIn(db, { email, password }, ip) {
  if (!applyRate(db, 'login:' + ip, 60, 15 * 60_000)) {
    audit(db, null, 'login_rate_limited', null)
    throw new AppError(429, 'Too many sign-in attempts. Try again in 15 minutes.')
  }
  const start = Date.now()
  const identity = db.prepare('SELECT * FROM accounts WHERE email=?').get(email)
  const match = await compare(password, identity?.hash ?? unknownHash)
  const result = transaction(db, () => {
    const account = identity && db.prepare('SELECT * FROM accounts WHERE id=?').get(identity.id)
    if (!account?.enabled || !match || account.locked_until > start) {
      if (account?.enabled && account.locked_until <= start && !match) {
        const failures = account.failures + 1
        db.prepare('UPDATE accounts SET failures=?,locked_until=? WHERE id=?')
          .run(failures >= 5 ? 0 : failures, failures >= 5 ? Date.now() + 15 * 60_000 : 0, account.id)
      }
      audit(db, account?.id ?? null, 'login_failed', null, null, null, account?.locked_until > start ? 'Locked' : 'Invalid sign-in')
      return null
    }
    db.prepare('UPDATE accounts SET failures=0,locked_until=0 WHERE id=?').run(account.id)
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    const token = randomBytes(32).toString('hex')
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(fingerprint(token), account.id, Date.now() + sessionDuration * 1000)
    audit(db, account.id, 'login', null)
    return { token, duration: sessionDuration, user: db.prepare(`SELECT ${publicColumns} FROM accounts WHERE id=?`).get(account.id) }
  })
  if (!result) throw new AppError(401, 'Sign-in failed. Check your details or try again after 15 minutes.')
  return result
}

export function signOut(db, token, actor) {
  transaction(db, () => {
    if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(fingerprint(token))
    audit(db, actor.id, 'logout', null)
  })
}

export function accounts(db) {
  return db.prepare(`SELECT ${publicColumns} FROM accounts ORDER BY id`).all()
}

export async function createAccount(db, input, actor = null) {
  const encrypted = await hash(input.password, 12)
  return transaction(db, () => {
    if (actor === null && db.prepare("SELECT id FROM accounts WHERE role='admin' LIMIT 1").get()) {
      throw new AppError(409, 'An administrator already exists.')
    }
    if (db.prepare('SELECT id FROM accounts WHERE email=?').get(input.email)) {
      throw new AppError(409, 'An account already uses that email address.')
    }
    const result = db.prepare('INSERT INTO accounts(email,name,hash,role,supplier) VALUES(?,?,?,?,?)')
      .run(input.email, input.name, encrypted, input.role, input.supplier ?? null)
    const id = Number(result.lastInsertRowid)
    audit(db, actor, 'account_created', String(id), null, { role: input.role, supplier: input.supplier ?? null })
    return { id }
  })
}

export function disableAccount(db, id, actor) {
  if (id === actor) throw new AppError(409, 'Ask another administrator to disable your account.')
  return transaction(db, () => {
    const account = db.prepare('SELECT role,enabled FROM accounts WHERE id=?').get(id)
    if (!account?.enabled) throw new AppError(404, 'Enabled account not found.')
    db.prepare('UPDATE accounts SET enabled=0 WHERE id=?').run(id)
    db.prepare('DELETE FROM sessions WHERE account=?').run(id)
    audit(db, actor, 'account_disabled', String(id), { enabled: true }, { enabled: false })
    return { id }
  })
}
