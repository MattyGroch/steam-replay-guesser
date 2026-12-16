import { json } from '@sveltejs/kit';
import { asReplayYear } from '#lib/replay-years.ts';
import { getDb } from '#lib/server/db.ts';
import { createGame } from '#lib/server/games.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Log in first' }, { status: 401 });
	const b = (await request.json().catch(() => ({}))) as { title?: string; year?: number };
	const year = asReplayYear(b.year); // only years that have a readable Replay
	const game = createGame(getDb(), locals.user.id, String(b.title ?? ''), year);
	return json({ code: game.code });
};
