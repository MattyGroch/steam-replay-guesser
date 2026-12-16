import { redirect, error } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';
import { gameView, getGameByCode } from '#lib/server/games.ts';
import type { PageServerLoad } from './$types';
import { discordClientId } from '#lib/server/env.ts';

export const load: PageServerLoad = ({ params, locals, depends, url }) => {
	depends('app:game');
	if (!locals.user) {
		redirect(302, discordClientId() ? `/auth/discord/login?next=${encodeURIComponent(url.pathname)}` : '/');
	}
	const db = getDb();
	const game = getGameByCode(db, params.code);
	if (!game) error(404, 'Game not found');
	return {
		view: gameView(db, game, locals.user.id),
		steamLinked: !!locals.user.steam_id,
		steamId: locals.user.steam_id,
		maxVision: !!process.env.ANTHROPIC_API_KEY
	};
};
