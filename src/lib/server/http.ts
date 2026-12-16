import { json, type RequestEvent } from '@sveltejs/kit';
import { getDb } from './db';
import { notifyGame } from './events';
import { GameError, getGameByCode, type GameRow, type UserRow } from './games';

export interface Ctx {
	event: RequestEvent;
	user: UserRow;
	game: GameRow;
	db: ReturnType<typeof getDb>;
	/** Tell every open page for this game to refresh. */
	changed: () => void;
}

/** Wraps a game-scoped JSON endpoint: auth, game lookup, error mapping. */
export function gameRoute(fn: (c: Ctx) => unknown | Promise<unknown>) {
	return async (event: RequestEvent) => {
		try {
			const user = event.locals.user;
			if (!user) return json({ error: 'Log in first' }, { status: 401 });
			const db = getDb();
			const game = getGameByCode(db, event.params.code ?? '');
			if (!game) return json({ error: 'Game not found' }, { status: 404 });
			const result = await fn({ event, user, game, db, changed: () => notifyGame(game.id) });
			return json(result ?? { ok: true });
		} catch (e) {
			if (e instanceof GameError) return json({ error: e.message, code: e.code }, { status: e.status });
			console.error(e);
			return json({ error: e instanceof Error ? e.message : 'Server error' }, { status: 500 });
		}
	};
}

const hits = new Map<string, number[]>();
/** Tiny in-memory sliding-window limiter. */
export function rateLimit(key: string, max: number, windowMs: number) {
	const t = Date.now();
	const arr = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
	if (arr.length >= max) throw new GameError('Slow down a bit and try again shortly', 429);
	arr.push(t);
	hits.set(key, arr);
}

export async function body<T = Record<string, unknown>>(event: RequestEvent): Promise<T> {
	try {
		return (await event.request.json()) as T;
	} catch {
		throw new GameError('Invalid request body');
	}
}
