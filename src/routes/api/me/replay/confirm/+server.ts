import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { notifyGame } from '#lib/server/events.ts';
import { asReplayYear } from '#lib/replay-years.ts';
import { getDb } from '#lib/server/db.ts';
import { GameError } from '#lib/server/games.ts';
import { getMyGraph, saveMyGraph } from '#lib/server/profile.ts';
import type { RequestHandler } from './$types';

const Axes = z
	.array(z.object({ label: z.string().trim().min(1).max(40), value: z.number().min(0).max(1) }))
	.length(6);

/** Confirm my graph for a year (optionally with edited labels/values). Marks it "mapped". */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) return json({ error: 'Log in first' }, { status: 401 });
	try {
		const b = (await request.json().catch(() => ({}))) as { year?: number; axes?: unknown };
		const year = asReplayYear(b.year);
		const db = getDb();
		const existing = getMyGraph(db, user.id, year);
		let axes = existing?.axes;
		if (b.axes !== undefined) {
			const p = Axes.safeParse(b.axes);
			if (!p.success) throw new GameError('Graph needs 6 labelled values between 0 and 1');
			axes = p.data;
		}
		if (!axes) throw new GameError('No graph to confirm', 404);
		for (const id of saveMyGraph(db, user, year, axes, existing?.source ?? 'screenshot', 'mapped')) notifyGame(id);
		return json({ graph: getMyGraph(db, user.id, year) });
	} catch (e) {
		if (e instanceof GameError) return json({ error: e.message, code: e.code }, { status: e.status });
		console.error(e);
		return json({ error: 'Server error' }, { status: 500 });
	}
};
