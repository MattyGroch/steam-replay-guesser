import { error, redirect } from '@sveltejs/kit';
import { createSession, upsertDiscordUser } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

/** Local testing only: DEV_LOGIN=1 enables logging in as any made-up name. */
export const GET: RequestHandler = ({ url, cookies }) => {
	if (process.env.DEV_LOGIN !== '1') error(404, 'Not found');
	const name = (url.searchParams.get('name') ?? 'dev').slice(0, 32);
	const user = upsertDiscordUser(getDb(), { id: `dev-${name}`, name, avatar: null });
	createSession(getDb(), cookies, user.id, false);
	const next = url.searchParams.get('next');
	redirect(302, next?.startsWith('/') && !next.startsWith('//') ? next : '/');
};
