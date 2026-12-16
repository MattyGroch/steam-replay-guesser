import { revealGame } from '#lib/server/games.ts';
import { gameRoute } from '#lib/server/http.ts';

export const POST = gameRoute(({ db, game, user, changed }) => {
	revealGame(db, game, user.id);
	changed();
});
