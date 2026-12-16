import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { migrate } from './db';

describe('migrate', () => {
	it('adds the Steam profile columns to a database created before they existed', () => {
		const db = new Database(':memory:');
		db.exec(
			`CREATE TABLE users (id INTEGER PRIMARY KEY, discord_id TEXT UNIQUE NOT NULL, name TEXT NOT NULL, avatar TEXT, steam_id TEXT, created_at INTEGER NOT NULL);
			 INSERT INTO users (discord_id,name,steam_id,created_at) VALUES ('d1','Old User','76561190000000001',0);`
		);
		migrate(db);
		migrate(db); // running twice must be harmless
		const cols = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name);
		expect(cols).toEqual(expect.arrayContaining(['steam_name', 'steam_avatar', 'steam_synced_at']));
		expect(db.prepare('SELECT name, steam_id, steam_name FROM users').get()).toEqual({
			name: 'Old User',
			steam_id: '76561190000000001',
			steam_name: null
		});
	});
});
