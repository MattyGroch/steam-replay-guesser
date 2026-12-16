import { randomBytes } from 'node:crypto';
import { redirect, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { discordClientId } from '#lib/server/env.ts';

export const GET: RequestHandler = ({ cookies, url }) => {
	const clientId = discordClientId();
	if (!clientId) error(503, 'Discord login is not configured');
	const origin = process.env.ORIGIN ?? url.origin;
	const state = randomBytes(16).toString('hex');
	cookies.set('oauth_state', state, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: origin.startsWith('https'),
		maxAge: 600
	});
	const next = url.searchParams.get('next');
	if (next?.startsWith('/') && !next.startsWith('//'))
		cookies.set('oauth_next', next, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 600 });
	const scope = process.env.ALLOWED_GUILD_ID ? 'identify guilds' : 'identify';
	const q = new URLSearchParams({
		client_id: clientId,
		redirect_uri: `${origin}/auth/discord/callback`,
		response_type: 'code',
		scope,
		state,
		prompt: 'none'
	});
	redirect(302, `https://discord.com/oauth2/authorize?${q}`, { external: true });
};
