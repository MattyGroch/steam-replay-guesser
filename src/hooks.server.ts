import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, userForSession } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db.ts';
import { embedHtml, gameEmbed, homeEmbed, isLinkPreviewBot } from '#lib/server/embed.ts';
import { getGameByCode } from '#lib/server/games.ts';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = userForSession(getDb(), event.cookies.get(SESSION_COOKIE));

	// Chat apps (Discord, Slack...) fetch shared links without logging in. Give them a preview page
	// instead of the login redirect, so the unfurl shows this game and not Discord's own login page.
	if (event.request.method === 'GET' && isLinkPreviewBot(event.request.headers.get('user-agent'))) {
		const origin = process.env.ORIGIN ?? event.url.origin;
		const m = event.url.pathname.match(/^\/g\/([A-Za-z0-9]+)\/?$/);
		const html = (e: Parameters<typeof embedHtml>[0]) =>
			new Response(embedHtml(e), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
		if (m) {
			const db = getDb();
			const game = getGameByCode(db, m[1].toUpperCase());
			if (game) {
				const players = (db.prepare('SELECT COUNT(*) AS n FROM members WHERE game_id=?').get(game.id) as { n: number }).n;
				return html(gameEmbed(origin, game, players));
			}
		} else if (event.url.pathname === '/') {
			return html(homeEmbed(origin));
		}
	}
	return resolve(event);
};
