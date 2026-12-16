import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  discord_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  avatar TEXT,
  steam_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  host_user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  year INTEGER NOT NULL,
  phase TEXT NOT NULL DEFAULT 'collecting' CHECK (phase IN ('collecting','guessing','revealed')),
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  revealed_at INTEGER
);
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  steam_id TEXT,
  display_name TEXT NOT NULL,
  avatar TEXT,
  source TEXT NOT NULL CHECK (source IN ('self','steam_import','screenshot')),
  added_by INTEGER REFERENCES users(id),
  joined_at INTEGER NOT NULL,
  UNIQUE (game_id, user_id),
  UNIQUE (game_id, steam_id)
);
CREATE TABLE IF NOT EXISTS entries (
  member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  axes_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('received','mapped')),
  source TEXT NOT NULL,
  label TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS guesses (
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  guesser_member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  entry_member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  guessed_member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  PRIMARY KEY (game_id, guesser_member_id, entry_member_id)
);
-- A person's own graph for a year: the source of truth that games copy from.
CREATE TABLE IF NOT EXISTS user_graphs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  axes_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('received','mapped')),
  source TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, year)
);
CREATE TABLE IF NOT EXISTS replay_cache (
  steam_id TEXT NOT NULL,
  year INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','none','error')),
  axes_json TEXT,
  name TEXT,
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, year)
);
`;

/** Columns added after first release; CREATE TABLE IF NOT EXISTS won't add them to an existing database. */
const ADDED_COLUMNS: [table: string, column: string, type: string][] = [
	['users', 'steam_name', 'TEXT'],
	['users', 'steam_avatar', 'TEXT'],
	['users', 'steam_synced_at', 'INTEGER']
];

export function migrate(db: Db) {
	db.exec(SCHEMA);
	for (const [table, column, type] of ADDED_COLUMNS) {
		const have = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === column);
		if (!have) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
	}
}

export function openDb(path: string): Db {
	if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
	const db = new Database(path);
	db.pragma('journal_mode = WAL');
	db.pragma('foreign_keys = ON');
	migrate(db);
	return db;
}

let shared: Db | undefined;
export function getDb(): Db {
	return (shared ??= openDb(process.env.DATABASE_PATH ?? './data/app.db'));
}
