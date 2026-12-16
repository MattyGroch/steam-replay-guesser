import type { Db } from './db';
import { GameError, setEntry, type AxisValue, type GameRow, type UserRow } from './games';
import { getProfiles, getReplay } from './steam';

export interface MyGraph {
	axes: AxisValue[];
	status: 'received' | 'mapped';
	source: string;
}

export function getMyGraph(db: Db, userId: number, year: number): MyGraph | null {
	const r = db.prepare('SELECT * FROM user_graphs WHERE user_id=? AND year=?').get(userId, year) as
		| { axes_json: string; status: 'received' | 'mapped'; source: string }
		| undefined;
	return r ? { axes: JSON.parse(r.axes_json), status: r.status, source: r.source } : null;
}

/**
 * Save my graph for a year and copy it into every game of that year I'm in that is still collecting.
 * Returns those games' ids so the caller can notify open pages.
 */
export function saveMyGraph(
	db: Db,
	user: UserRow,
	year: number,
	axes: AxisValue[],
	source: string,
	status: 'received' | 'mapped'
): number[] {
	db.prepare(
		`INSERT INTO user_graphs (user_id,year,axes_json,status,source,updated_at) VALUES (?,?,?,?,?,?)
		 ON CONFLICT(user_id,year) DO UPDATE SET axes_json=excluded.axes_json,status=excluded.status,source=excluded.source,updated_at=excluded.updated_at`
	).run(user.id, year, JSON.stringify(axes), status, source, Date.now());
	const games = db
		.prepare(
			`SELECT g.*, m.id AS member_id FROM games g JOIN members m ON m.game_id=g.id
			 WHERE m.user_id=? AND g.year=? AND g.phase='collecting'`
		)
		.all(user.id, year) as (GameRow & { member_id: number })[];
	for (const g of games) setEntry(db, g, g.member_id, axes, source, status);
	return games.map((g) => g.id);
}

/** On joining: bring my saved graph for the game's year along. */
export function applyMyGraphToGame(db: Db, game: GameRow, memberId: number, userId: number) {
	const mine = getMyGraph(db, userId, game.year);
	if (mine) setEntry(db, game, memberId, mine.axes, mine.source, mine.status);
}

/**
 * Read my own Replay from Steam and save it. Cache first (works while Steam rate-limits us);
 * `refresh` re-checks Steam. Throws GameError with a `code` the UI understands.
 */
export async function importMyReplay(db: Db, user: UserRow, year: number, refresh: boolean): Promise<number[]> {
	if (!user.steam_id) throw new GameError('Link your Steam profile first', 400, 'steam_required');
	const r = await getReplay(db, user.steam_id, year, { force: refresh });
	if (r.status === 'error')
		throw new GameError('Steam is limiting requests from this server right now. Try again in a few minutes.', 503, 'steam_busy');
	if (r.status === 'none')
		throw new GameError(
			"Your Steam Replay isn't shared publicly. Set it to Public on your Replay page and retry, or upload a screenshot instead.",
			400,
			'replay_private'
		);
	db.prepare('UPDATE members SET steam_id=? WHERE user_id=? AND steam_id IS NULL').run(user.steam_id, user.id);
	return saveMyGraph(db, user, year, r.axes, 'steam_import', 'mapped');
}

const PROFILE_TTL_MS = 24 * 3600_000;

/** Store my Steam display name + avatar. Returns false only when Steam says that profile doesn't exist. */
export async function syncSteamProfile(db: Db, userId: number, steamId: string): Promise<boolean> {
	try {
		const p = (await getProfiles([steamId])).get(steamId);
		if (!p) return false;
		db.prepare('UPDATE users SET steam_name=?, steam_avatar=?, steam_synced_at=? WHERE id=?').run(p.name, p.avatar, Date.now(), userId);
	} catch {
		// Steam unreachable: keep whatever we had rather than failing the whole page
	}
	return true;
}

/** Refresh the stored name/avatar at most once a day. */
export async function refreshSteamProfileIfStale(db: Db, user: UserRow & { steam_synced_at?: number | null }) {
	if (!user.steam_id) return;
	if (user.steam_synced_at && Date.now() - user.steam_synced_at < PROFILE_TTL_MS) return;
	await syncSteamProfile(db, user.id, user.steam_id);
}
