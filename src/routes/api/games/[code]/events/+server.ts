import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';
import { subscribeGame } from '#lib/server/events.ts';
import { getGameByCode } from '#lib/server/games.ts';
import type { RequestHandler } from './$types';

/** Server-Sent Events: a bare "changed" ping; clients re-fetch their own tailored view. */
export const GET: RequestHandler = ({ params, locals, request }) => {
	if (!locals.user) return json({ error: 'Log in first' }, { status: 401 });
	const game = getGameByCode(getDb(), params.code);
	if (!game) return json({ error: 'Game not found' }, { status: 404 });
	let cleanup = () => {};
	const stream = new ReadableStream({
		start(controller) {
			const enc = new TextEncoder();
			const send = (s: string) => {
				try {
					controller.enqueue(enc.encode(s));
				} catch {
					cleanup();
				}
			};
			send('retry: 3000\n\n');
			const unsub = subscribeGame(game.id, () => send('data: changed\n\n'));
			const ping = setInterval(() => send(': ping\n\n'), 25_000);
			cleanup = () => {
				unsub();
				clearInterval(ping);
			};
			request.signal.addEventListener('abort', () => {
				cleanup();
				try {
					controller.close();
				} catch {}
			});
		},
		cancel() {
			cleanup();
		}
	});
	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache, no-transform',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no'
		}
	});
};
