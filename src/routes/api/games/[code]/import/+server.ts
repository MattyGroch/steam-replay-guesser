import { addImported, GameError } from '#lib/server/games.ts';
import { body, gameRoute, rateLimit } from '#lib/server/http.ts';
import { getProfiles, getReplay, resolveSteamInput } from '#lib/server/steam.ts';

/**
 * "Add user": look someone up by Steam name / profile link / ID and add them to the roster.
 * If their Replay isn't public we warn first and only add on `confirm`.
 * The response never contains their graph: nobody sees a graph before the game starts.
 */
export const POST = gameRoute(async ({ event, db, game, user, changed }) => {
	rateLimit(`import:${user.id}`, 12, 60_000);
	const b = await body<{ input?: string; confirm?: boolean }>(event);
	const input = String(b.input ?? '').trim();
	if (!input) throw new GameError('Enter a Steam profile link, name or ID');
	let steamId: string;
	try {
		steamId = await resolveSteamInput(input);
	} catch (e) {
		throw new GameError(e instanceof Error ? e.message : "Couldn't find that Steam profile", 400);
	}
	const profile = (await getProfiles([steamId]).catch(() => new Map())).get(steamId);
	if (!profile) throw new GameError('No Steam profile found for that', 404);
	const replay = await getReplay(db, steamId, game.year);

	if (replay.status !== 'ok' && !b.confirm) {
		return {
			added: false,
			needsConfirm: true,
			name: profile.name,
			avatar: profile.avatar,
			warning:
				replay.status === 'error'
					? `Steam is busy, so I couldn't check ${profile.name}'s ${game.year} Replay. You can add them anyway; their graph will be missing until they join themselves or it's retried.`
					: `${profile.name}'s ${game.year} Replay isn't public (friends-only or private). You can add them anyway, but they'll need to set it to Public or upload a screenshot after logging in.`
		};
	}
	addImported(db, game, user.id, profile, replay.status === 'ok' ? replay.axes : null);
	changed();
	return { added: true, name: profile.name, hasGraph: replay.status === 'ok' };
});
