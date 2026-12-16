import { randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { Db } from './db';
import type { UserRow } from './games';

export const SESSION_COOKIE = 'sid';
const SESSION_MS = 30 * 24 * 3600_000;

export function upsertDiscordUser(
	db: Db,
	d: { id: string; name: string; avatar: string | null }
): UserRow {
	db.prepare(
		`INSERT INTO users (discord_id,name,avatar,created_at) VALUES (?,?,?,?)
		 ON CONFLICT(discord_id) DO UPDATE SET name=excluded.name, avatar=excluded.avatar`
	).run(d.id, d.name, d.avatar, Date.now());
	return db.prepare('SELECT * FROM users WHERE discord_id=?').get(d.id) as UserRow;
}

export function createSession(db: Db, cookies: Cookies, userId: number, secure: boolean) {
	const id = randomBytes(32).toString('hex');
	const expires = Date.now() + SESSION_MS;
	db.prepare('INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,?)').run(id, userId, expires);
	cookies.set(SESSION_COOKIE, id, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		expires: new Date(expires)
	});
}

export function userForSession(db: Db, sid: string | undefined): UserRow | null {
	if (!sid) return null;
	const row = db
		.prepare(
			`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>?`
		)
		.get(sid, Date.now()) as UserRow | undefined;
	return row ?? null;
}

export function destroySession(db: Db, cookies: Cookies) {
	const sid = cookies.get(SESSION_COOKIE);
	if (sid) db.prepare('DELETE FROM sessions WHERE id=?').run(sid);
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export const discordAvatarUrl = (id: string, hash: string | null) =>
	hash ? `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=64` : null;
