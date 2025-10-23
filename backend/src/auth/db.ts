import { Database } from 'bun:sqlite'

let db: Database | null = null

export function getDb() {
  if (!db) {
    db = new Database('data.sqlite')
    migrate(db)
  }
  return db
}

function migrate(db: Database) {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    avatar_url TEXT,
    created_at TEXT NOT NULL
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS oauth_accounts (
    provider TEXT NOT NULL,
    provider_user_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(provider, provider_user_id)
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    csrf_secret TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    nonce TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`)

  // best-effort add avatar_url if missing (older DBs)
  try { db.run('ALTER TABLE users ADD COLUMN avatar_url TEXT') } catch {}
}
