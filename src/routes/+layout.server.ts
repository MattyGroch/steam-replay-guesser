import { getDb } from '#lib/server/db.ts';
import { refreshSteamProfileIfStale } from '#lib/server/profile.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const u = locals.user;
	if (!u) return { user: null };
	const db = getDb();
	await refreshSteamProfileIfStale(db, u); // at most one Steam API call per user per day
	const s = db.prepare('SELECT steam_name, steam_avatar FROM users WHERE id=?').get(u.id) as {
		steam_name: string | null;
		steam_avatar: string | null;
	};
	return { user: { name: u.name, steamId: u.steam_id, steamName: s.steam_name, steamAvatar: s.steam_avatar } };
};
