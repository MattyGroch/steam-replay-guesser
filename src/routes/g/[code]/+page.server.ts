import { error } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';
import { gameView, getGameByCode } from '#lib/server/games.ts';
import type { PageServerLoad } from './$types';
import { discordClientId } from '#lib/server/env.ts';

export const load: PageServerLoad = ({ params, locals, depends, url }) => {
	depends('app:game');
	const db = getDb();
	const game = getGameByCode(db, params.code);
	if (!game) error(404, 'Game not found');
	if (!locals.user) {
		// Landing page instead of bouncing straight to Discord: say what they're about to open and why they must log in.
		// Only what the link-preview embed already shows: name, year, phase and a player count.
		const players = (db.prepare('SELECT COUNT(*) AS n FROM members WHERE game_id=?').get(game.id) as { n: number }).n;
		return {
			preview: {
				title: game.title,
				year: game.year,
				phase: game.phase,
				players,
				loginUrl: discordClientId() ? `/auth/discord/login?next=${encodeURIComponent(url.pathname)}` : null
			}
		};
	}
	return {
		view: gameView(db, game, locals.user.id),
		steamLinked: !!locals.user.steam_id,
		steamId: locals.user.steam_id,
		maxVision: !!process.env.ANTHROPIC_API_KEY
	};
};
