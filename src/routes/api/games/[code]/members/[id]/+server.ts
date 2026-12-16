import { GameError, removeMember } from '#lib/server/games.ts';
import { gameRoute } from '#lib/server/http.ts';

export const DELETE = gameRoute(({ event, db, game, user, changed }) => {
	const id = Number(event.params.id);
	if (!Number.isInteger(id)) throw new GameError('Bad member id');
	removeMember(db, game, id, user.id);
	changed();
});
