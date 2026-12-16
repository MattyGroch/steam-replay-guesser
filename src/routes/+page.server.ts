import { getDb } from '#lib/server/db.ts';
import { replayYears } from '#lib/replay-years.ts';
import { getMyGraph } from '#lib/server/profile.ts';
import type { PageServerLoad } from './$types';
import { discordClientId } from '#lib/server/env.ts';

export const load: PageServerLoad = ({ locals }) => {
	const devLogin = process.env.DEV_LOGIN === '1';
	const discord = !!discordClientId();
	if (!locals.user) return { games: [], devLogin, discord, years: replayYears(), latestYear: replayYears()[0] };
	const games = getDb()
		.prepare(
			`SELECT DISTINCT g.code, g.title, g.year, g.phase, g.created_at FROM games g
			 LEFT JOIN members m ON m.game_id=g.id
			 WHERE g.host_user_id=? OR m.user_id=? ORDER BY g.created_at DESC LIMIT 50`
		)
		.all(locals.user.id, locals.user.id) as { code: string; title: string; year: number; phase: string }[];
	const years = replayYears();
	const year = years[0]; // newest year that actually has a Replay
	return {
		games,
		devLogin,
		discord,
		years,
		latestYear: year,
		steamId: locals.user.steam_id,
		// my graph for every year we offer, so each year button can show whether one is on file
		graphs: Object.fromEntries(years.map((y) => [y, getMyGraph(getDb(), locals.user!.id, y)])),
		canUpload: !!process.env.ANTHROPIC_API_KEY
	};
};
