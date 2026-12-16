import { json } from '@sveltejs/kit';
import { notifyGame } from '#lib/server/events.ts';
import { asReplayYear } from '#lib/replay-years.ts';
import { getDb } from '#lib/server/db.ts';
import { GameError } from '#lib/server/games.ts';
import { rateLimit } from '#lib/server/http.ts';
import { getMyGraph, importMyReplay } from '#lib/server/profile.ts';
import type { RequestHandler } from './$types';

/** Import my own Replay for `year` from Steam and save it (it also flows into my open games of that year). */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) return json({ error: 'Log in first' }, { status: 401 });
	try {
		rateLimit(`import-me:${user.id}`, 30, 3600_000);
		const b = (await request.json().catch(() => ({}))) as { year?: number; refresh?: boolean };
		const year = asReplayYear(b.year);
		const db = getDb();
		for (const id of await importMyReplay(db, user, year, !!b.refresh)) notifyGame(id);
		return json({ graph: getMyGraph(db, user.id, year) });
	} catch (e) {
		if (e instanceof GameError) return json({ error: e.message, code: e.code }, { status: e.status });
		console.error(e);
		return json({ error: 'Server error' }, { status: 500 });
	}
};
