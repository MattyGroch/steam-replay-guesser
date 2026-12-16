import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';
import { syncSteamProfile } from '#lib/server/profile.ts';
import { resolveSteamInput } from '#lib/server/steam.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Log in first' }, { status: 401 });
	try {
		const { input } = (await request.json()) as { input: string };
		const steamId = await resolveSteamInput(String(input ?? ''));
		const db = getDb();
		db.prepare('UPDATE users SET steam_id=?, steam_name=NULL, steam_avatar=NULL, steam_synced_at=NULL WHERE id=?').run(steamId, locals.user.id);
		if (!(await syncSteamProfile(db, locals.user.id, steamId))) {
			db.prepare('UPDATE users SET steam_id=NULL WHERE id=?').run(locals.user.id);
			return json({ error: 'No Steam profile found with that ID' }, { status: 400 });
		}
		const u = db.prepare('SELECT steam_name, steam_avatar FROM users WHERE id=?').get(locals.user.id) as { steam_name: string | null; steam_avatar: string | null };
		return json({ steamId, name: u.steam_name, avatar: u.steam_avatar });
	} catch (e) {
		return json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 400 });
	}
};
