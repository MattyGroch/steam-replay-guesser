import { error, redirect } from '@sveltejs/kit';
import { upsertDiscordUser } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db.ts';
import { createGame, getGameById, joinGame, saveGuesses, setEntry, startGame } from '#lib/server/games.ts';
import { latestReplayYear } from '#lib/replay-years.ts';
import type { RequestHandler } from './$types';

/**
 * Dev-server only (never in a production build): creates a demo game full of made-up players and graphs,
 * already in the guessing phase, with you as host and one of the players. Open /auth/dev/demo while logged in.
 */
const PLAYERS: { name: string; axes: [string, number][] }[] = [
	{ name: 'Ada (demo)', axes: [['Grand Strategy', 1], ['4X', 0.8], ['City Builder', 0.55], ['Turn-Based Strategy', 0.5], ['Puzzle', 0.2], ['Co-op', 0.1]] },
	{ name: 'Bram (demo)', axes: [['FPS', 1], ['Hero Shooter', 0.7], ['Extraction Shooter', 0.55], ['Competitive', 0.5], ['Looter Shooter', 0.3], ['Tactical', 0.15]] },
	{ name: 'Cleo (demo)', axes: [['Cozy', 1], ['Farming Sim', 0.85], ['Life Sim', 0.6], ['Relaxing', 0.45], ['Crafting', 0.4], ['Cute', 0.25]] },
	{ name: 'Dex (demo)', axes: [['Souls-like', 1], ['Action RPG', 0.75], ['Metroidvania', 0.6], ['Difficult', 0.5], ['Dark Fantasy', 0.35], ['Boss Rush', 0.2]] },
	{ name: 'Edda (demo)', axes: [['Visual Novel', 0.9], ['Story Rich', 1], ['Choices Matter', 0.6], ['Anime', 0.55], ['Mystery', 0.4], ['Walking Simulator', 0.15]] },
	{ name: 'Finn (demo)', axes: [['Roguelike', 1], ['Deckbuilder', 0.9], ['Bullet Heaven', 0.65], ['Pixel Graphics', 0.4], ['Indie', 0.35], ['Auto Battler', 0.3]] }
];
const YOU: [string, number][] = [['Trains', 0.9], ['Automation', 1], ['Factory Builder', 0.7], ['Logistics', 0.5], ['Sandbox', 0.35], ['Destruction', 0.2]];

export const GET: RequestHandler = ({ locals }) => {
	if (!import.meta.env.DEV) error(404, 'Not found');
	if (!locals.user) redirect(302, '/auth/discord/login');
	const db = getDb();
	const year = latestReplayYear();
	const game = createGame(db, locals.user.id, `Demo game ${new Date().toLocaleTimeString()}`, year);
	const toAxes = (a: [string, number][]) => a.map(([label, value]) => ({ label, value }));

	const memberIds: number[] = [];
	const me = joinGame(db, game, locals.user);
	setEntry(db, game, me, toAxes(YOU), 'screenshot', 'mapped');
	memberIds.push(me);
	const bots: number[] = [];
	PLAYERS.forEach((p, i) => {
		const u = upsertDiscordUser(db, { id: `demo-${p.name}`, name: p.name, avatar: null });
		db.prepare('UPDATE users SET steam_id=? WHERE id=?').run(`7656119000000${String(9000 + i)}`, u.id);
		const m = joinGame(db, game, { ...u, steam_id: `7656119000000${String(9000 + i)}` });
		setEntry(db, game, m, toAxes(p.axes), 'screenshot', 'mapped');
		bots.push(m);
		memberIds.push(m);
	});
	startGame(db, game, locals.user.id);

	// The demo players have already guessed (right about half the time), so "who has finished" and the reveal have data.
	const g = getGameById(db, game.id)!;
	const labels = db
		.prepare('SELECT e.member_id, e.label FROM entries e WHERE e.game_id=?')
		.all(game.id) as { member_id: number; label: string }[];
	for (const [bi, bot] of bots.entries()) {
		const others = labels.filter((l) => l.member_id !== bot);
		const owners = others.map((l) => l.member_id);
		const picks: Record<string, number> = {};
		const pool = [...owners];
		others.forEach((l, i) => {
			// a deterministic mix of right and wrong answers, still one-to-one
			const right = (i + bi) % 2 === 0 && pool.includes(l.member_id);
			const pick = right ? l.member_id : pool.find((o) => o !== l.member_id) ?? pool[0];
			picks[l.label] = pick;
			pool.splice(pool.indexOf(pick), 1);
		});
		try {
			saveGuesses(db, g, bot, picks);
		} catch {
			/* a demo player's guesses are a nicety; ignore a clash */
		}
	}
	redirect(302, `/g/${game.code}`);
};
