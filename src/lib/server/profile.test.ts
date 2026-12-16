import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from './db';
import { createGame, gameView, getGameById, joinGame, setEntry, startGame, type AxisValue, type UserRow } from './games';
import { applyMyGraphToGame, getMyGraph, saveMyGraph } from './profile';

const axes = (tag: string): AxisValue[] => ['a', 'b', 'c', 'd', 'e', 'f'].map((l, i) => ({ label: tag + l, value: i / 5 }));

let db: Db;
let n = 0;
const mkUser = (name: string): UserRow => {
	const steam = '7656119' + String(++n).padStart(10, '0'); // distinct per user, like real accounts
	const r = db.prepare('INSERT INTO users (discord_id,name,steam_id,created_at) VALUES (?,?,?,0)').run('d-' + name, name, steam);
	return { id: Number(r.lastInsertRowid), discord_id: 'd-' + name, name, avatar: null, steam_id: steam };
};

beforeEach(() => {
	db = openDb(':memory:');
	n = 0;
});

describe('my graph per year', () => {
	it('is saved per user and year', () => {
		const u = mkUser('u');
		expect(getMyGraph(db, u.id, 2026)).toBeNull();
		saveMyGraph(db, u, 2026, axes('x'), 'steam_import', 'mapped');
		expect(getMyGraph(db, u.id, 2026)).toMatchObject({ status: 'mapped', source: 'steam_import' });
		expect(getMyGraph(db, u.id, 2025)).toBeNull();
	});

	it('comes along when I join a game of that year', () => {
		const host = mkUser('host');
		const me = mkUser('me');
		saveMyGraph(db, me, 2026, axes('mine'), 'steam_import', 'mapped');
		const game = createGame(db, host.id, 't', 2026);
		const m = joinGame(db, game, me);
		applyMyGraphToGame(db, game, m, me.id);
		const view = gameView(db, game, me.id);
		expect(view.roster.find((r) => r.isMe)!.status).toBe('mapped');
		expect(JSON.stringify(view.myEntry)).toContain('minea');
	});

	it('does not apply a graph from a different year', () => {
		const host = mkUser('host');
		const me = mkUser('me');
		saveMyGraph(db, me, 2025, axes('old'), 'steam_import', 'mapped');
		const game = createGame(db, host.id, 't', 2026);
		const m = joinGame(db, game, me);
		applyMyGraphToGame(db, game, m, me.id);
		expect(gameView(db, game, me.id).roster[0].status).toBe('joined');
	});

	it('updates my entry in open games of that year, but never in started ones', () => {
		const host = mkUser('host');
		const me = mkUser('me');
		const open = createGame(db, host.id, 'open', 2026);
		const otherYear = createGame(db, host.id, 'other-year', 2025);
		const started = createGame(db, host.id, 'started', 2026);
		joinGame(db, open, me);
		joinGame(db, otherYear, me);
		const mStarted = joinGame(db, started, me);
		// a game needs 3 mapped graphs to start
		setEntry(db, started, mStarted, axes('frozen'), 'x', 'mapped');
		for (const p of [mkUser('p1'), mkUser('p2')]) setEntry(db, started, joinGame(db, started, p), axes(p.name), 'x', 'mapped');
		startGame(db, started, host.id);

		const touched = saveMyGraph(db, me, 2026, axes('new'), 'screenshot', 'mapped');

		expect(touched).toEqual([open.id]);
		expect(JSON.stringify(gameView(db, open, me.id).myEntry)).toContain('newa');
		expect(gameView(db, otherYear, me.id).myEntry).toBeNull();
		const frozen = db.prepare('SELECT axes_json FROM entries WHERE member_id=?').get(mStarted) as { axes_json: string };
		expect(frozen.axes_json).toContain('frozena'); // untouched once the game started
		expect(getGameById(db, started.id)!.phase).toBe('guessing');
	});
});
