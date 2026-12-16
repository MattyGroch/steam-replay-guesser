import { GameError, joinGame } from '#lib/server/games.ts';
import { applyMyGraphToGame } from '#lib/server/profile.ts';
import { gameRoute } from '#lib/server/http.ts';

export const POST = gameRoute(({ db, game, user, changed }) => {
	if (!user.steam_id) throw new GameError('Link your Steam profile before joining a game.', 400, 'steam_required');
	const memberId = joinGame(db, game, user);
	applyMyGraphToGame(db, game, memberId, user.id); // my saved graph for this year comes along
	changed();
	return { memberId };
});
