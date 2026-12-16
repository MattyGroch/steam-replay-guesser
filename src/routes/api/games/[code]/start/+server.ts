import { startGame } from '#lib/server/games.ts';
import { gameRoute } from '#lib/server/http.ts';

export const POST = gameRoute(({ db, game, user, changed }) => {
	startGame(db, game, user.id);
	changed();
});
