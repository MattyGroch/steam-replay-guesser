import { json } from '@sveltejs/kit';
import { notifyGame } from '#lib/server/events.ts';
import { asReplayYear } from '#lib/replay-years.ts';
import { getDb } from '#lib/server/db.ts';
import { GameError } from '#lib/server/games.ts';
import { rateLimit } from '#lib/server/http.ts';
import { saveMyGraph } from '#lib/server/profile.ts';
import { ALLOWED_TYPES, extractFromScreenshot, type ImageType } from '#lib/server/vision.ts';
import type { RequestHandler } from './$types';

const MAX_BYTES = 6 * 1024 * 1024;

/** Screenshot -> vision -> saved as a draft ("received"). The owner reviews it, then confirms. */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) return json({ error: 'Log in first' }, { status: 401 });
	try {
		rateLimit(`extract:${user.id}`, 10, 3600_000);
		const form = await request.formData();
		const file = form.get('image');
		const y = Number(form.get('year'));
		const year = asReplayYear(y);
		if (!(file instanceof File)) throw new GameError('No image uploaded');
		if (file.size > MAX_BYTES) throw new GameError('Image is too large (max 6 MB)');
		if (!ALLOWED_TYPES.includes(file.type as ImageType)) throw new GameError('Use a PNG, JPEG or WebP image');
		let axes;
		try {
			axes = await extractFromScreenshot(Buffer.from(await file.arrayBuffer()), file.type as ImageType);
		} catch (e) {
			throw new GameError(e instanceof Error ? e.message : 'Could not read that image', 422);
		}
		// Only the numbers are kept; the image itself is never stored.
		for (const id of saveMyGraph(getDb(), user, year, axes, 'screenshot', 'received')) notifyGame(id);
		return json({ axes });
	} catch (e) {
		if (e instanceof GameError) return json({ error: e.message, code: e.code }, { status: e.status });
		console.error(e);
		return json({ error: 'Server error' }, { status: 500 });
	}
};
