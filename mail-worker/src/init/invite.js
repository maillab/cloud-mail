export const durationSchema = [
  `CREATE TABLE IF NOT EXISTS invite_duration (
    owner TEXT PRIMARY KEY REFERENCES invite_member(id),
    minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 525600))`,
  `CREATE TRIGGER IF NOT EXISTS invite_start AFTER INSERT ON invite_device
    WHEN EXISTS(SELECT 1 FROM invite_duration WHERE owner=NEW.owner)
    BEGIN UPDATE invite_member SET expires=NEW.created+60000*(
      SELECT minutes FROM invite_duration WHERE owner=NEW.owner)
      WHERE id=NEW.owner; END`
]

export const inviteSchema = [
  `CREATE TABLE IF NOT EXISTS invite_policy (
    id INTEGER PRIMARY KEY CHECK(id=1), mode TEXT NOT NULL CHECK(mode IN ('public','invite','paused')),
    heartbeat INTEGER NOT NULL DEFAULT 0, grace INTEGER NOT NULL DEFAULT 0)`,
  "INSERT OR IGNORE INTO invite_policy(id,mode) VALUES(1,'public')",
  `CREATE TABLE IF NOT EXISTS invite_member (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    created INTEGER NOT NULL, expires INTEGER NOT NULL DEFAULT 0, limit_count INTEGER NOT NULL DEFAULT 3,
    note TEXT NOT NULL DEFAULT '', code_hash TEXT UNIQUE, valid_until INTEGER NOT NULL DEFAULT 0,
    lang TEXT NOT NULL DEFAULT 'en', last_issue INTEGER NOT NULL DEFAULT 0, last_update INTEGER NOT NULL DEFAULT 0,
    queued INTEGER NOT NULL DEFAULT 0, uses INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS invite_device (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES invite_member(id),
    digest TEXT UNIQUE NOT NULL, label TEXT NOT NULL, created INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS invite_delivery ON invite_member(queued) WHERE queued>0',
  'CREATE INDEX IF NOT EXISTS invite_owner ON invite_device(owner)',
  `CREATE TRIGGER IF NOT EXISTS invite_consume AFTER INSERT ON invite_device
    BEGIN UPDATE invite_member SET uses=uses+1,
      code_hash=CASE WHEN substr(id,1,2)='m_' THEN code_hash ELSE NULL END
      WHERE id=NEW.owner; END`,
  ...durationSchema
]

export function migrateInvites(db) {
  return db.batch(inviteSchema.map(sql => db.prepare(sql)))
}
