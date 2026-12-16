import { GameError, getMemberForUser, saveGuesses } from '#lib/server/games.ts';
import { body, gameRoute } from '#lib/server/http.ts';

export const POST = gameRoute(async ({ event, db, game, user, changed }) => {
	const me = getMemberForUser(db, game.id, user.id);
	if (!me) throw new GameError('You are not in this game', 403);
	const b = await body<{ guesses?: Record<string, number> }>(event);
	const clean: Record<string, number> = {};
	for (const [k, v] of Object.entries(b.guesses ?? {})) if (Number.isInteger(v)) clean[k] = v;
	saveGuesses(db, game, me.id, clean);
	changed();
});
