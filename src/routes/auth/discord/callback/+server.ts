import { error, redirect } from '@sveltejs/kit';
import { createSession, discordAvatarUrl, upsertDiscordUser } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';
import { discordClientId, discordClientSecret } from '#lib/server/env.ts';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const origin = process.env.ORIGIN ?? url.origin;
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get('oauth_state');
	cookies.delete('oauth_state', { path: '/' });
	if (!code || !state || state !== expected) error(400, 'Login expired, please try again');

	const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: discordClientId(),
			client_secret: discordClientSecret(),
			grant_type: 'authorization_code',
			code,
			redirect_uri: `${origin}/auth/discord/callback`
		})
	});
	if (!tokenRes.ok) error(502, 'Discord rejected the login');
	const { access_token } = (await tokenRes.json()) as { access_token: string };
	const auth = { Authorization: `Bearer ${access_token}` };

	const me = (await (await fetch('https://discord.com/api/users/@me', { headers: auth })).json()) as {
		id: string;
		username: string;
		global_name: string | null;
		avatar: string | null;
	};

	const guild = process.env.ALLOWED_GUILD_ID;
	if (guild) {
		const gs = (await (await fetch('https://discord.com/api/users/@me/guilds', { headers: auth })).json()) as {
			id: string;
		}[];
		if (!Array.isArray(gs) || !gs.some((g) => g.id === guild)) error(403, 'You are not in the allowed Discord server');
	}

	const user = upsertDiscordUser(getDb(), {
		id: me.id,
		name: me.global_name ?? me.username,
		avatar: discordAvatarUrl(me.id, me.avatar)
	});
	createSession(getDb(), cookies, user.id, origin.startsWith('https'));
	const next = cookies.get('oauth_next');
	cookies.delete('oauth_next', { path: '/' });
	redirect(302, next?.startsWith('/') && !next.startsWith('//') ? next : '/');
};
