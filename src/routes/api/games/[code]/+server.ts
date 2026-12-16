import { deleteGame } from '#lib/server/games.ts';
import { gameRoute } from '#lib/server/http.ts';

export const DELETE = gameRoute(({ db, game, user, changed }) => {
	deleteGame(db, game, user.id);
	changed(); // open pages re-fetch and find the game gone
});
