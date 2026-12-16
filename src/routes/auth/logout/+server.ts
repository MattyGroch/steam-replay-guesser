import { redirect } from '@sveltejs/kit';
import { destroySession } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies }) => {
	destroySession(getDb(), cookies);
	redirect(303, '/');
};
