import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from './db';
import {
	addImported,
	confirmEntry,
	createGame,
	deleteGame,
	gameView,
	getGameById,
	GameError,
	joinGame,
	removeMember,
	revealGame,
	saveGuesses,
	setEntry,
	startGame,
	type AxisValue,
	type GameRow,
	type UserRow
} from './games';

const axes = (n: number): AxisValue[] =>
	['A', 'B', 'C', 'D', 'E', 'F'].map((label, i) => ({ label: label + n, value: ((i + n) % 6) / 6 }));

let db: Db;
const mkUser = (name: string, steam: string | null = null): UserRow => {
	const r = db
		.prepare('INSERT INTO users (discord_id,name,steam_id,created_at) VALUES (?,?,?,0)')
		.run('d-' + name, name, steam);
	return { id: Number(r.lastInsertRowid), discord_id: 'd-' + name, name, avatar: null, steam_id: steam };
};
const fresh = (g: GameRow) => getGameById(db, g.id)!;

let setupCount = 0;
beforeEach(() => {
	db = openDb(':memory:');
	setupCount = 0;
});

describe('collecting phase', () => {
	it('tracks joined -> received -> mapped status per member', () => {
		const host = mkUser('host');
		let game = createGame(db, host.id, 't', 2026);
		const m = joinGame(db, game, host);
		expect(gameView(db, game, host.id).roster[0].status).toBe('joined');
		setEntry(db, game, m, axes(1), 'screenshot', 'received');
		expect(gameView(db, game, host.id).roster[0].status).toBe('received');
		confirmEntry(db, game, m);
		expect(gameView(db, game, host.id).roster[0].status).toBe('mapped');
		game = fresh(game);
		expect(game.phase).toBe('collecting');
	});

	it('only host or the member themself can remove', () => {
		const host = mkUser('host');
		const other = mkUser('other');
		const game = createGame(db, host.id, 't', 2026);
		const m = joinGame(db, game, other);
		const stranger = mkUser('stranger');
		expect(() => removeMember(db, game, m, stranger.id)).toThrow(GameError);
		removeMember(db, game, m, host.id);
	});
});

function setup(n = 4) {
	const tag = setupCount++ ? 'x' + setupCount : '';
	const users = Array.from({ length: n }, (_, i) => mkUser('u' + i + tag));
	const game = createGame(db, users[0].id, 't', 2026);
	const ids = users.map((u, i) => {
		const m = joinGame(db, game, u);
		setEntry(db, game, m, axes(i), 'screenshot', 'mapped');
		return m;
	});
	return { users, game, ids };
}

describe('starting', () => {
	it('requires host and at least 3 mapped graphs', () => {
		const { users, game } = setup(2);
		expect(() => startGame(db, game, users[0].id)).toThrow(/at least 3/);
		const s = setup(3);
		expect(() => startGame(db, s.game, s.users[1].id)).toThrow(/host/);
		startGame(db, s.game, s.users[0].id);
		expect(fresh(s.game).phase).toBe('guessing');
	});

	it('drops unreviewed drafts and locks submissions', () => {
		const { users, game, ids } = setup(3);
		const late = mkUser('late');
		const lm = joinGame(db, game, late);
		setEntry(db, game, lm, axes(9), 'screenshot', 'received');
		startGame(db, game, users[0].id);
		expect(db.prepare('SELECT COUNT(*) c FROM entries').get()).toEqual({ c: ids.length });
		expect(() => setEntry(db, fresh(game), ids[0], axes(1), 'x', 'mapped')).toThrow(/not collecting/);
		expect(() => joinGame(db, fresh(game), mkUser('v'))).toThrow(GameError);
	});
});

describe('guessing and anonymity', () => {
	it('never leaks owners before reveal', () => {
		const { users, game } = setup(4);
		startGame(db, game, users[0].id);
		const view = gameView(db, fresh(game), users[1].id);
		expect(view.phase).toBe('guessing');
		if (view.phase !== 'guessing') return;
		expect(JSON.stringify(view.graphs)).not.toMatch(/memberId|owner/);
		// four graphs exist, you get the three that aren't yours (your own letter is just absent)
		const labels = view.graphs.map((g) => g.label).sort();
		expect(labels).toHaveLength(3);
		expect(view.ownLabel).toBeTruthy();
		expect(labels).not.toContain(view.ownLabel);
	});

	it('never shows you your own graph in the quiz', () => {
		const { users, game } = setup(4);
		startGame(db, game, users[0].id);
		const g = fresh(game);
		const mine = db.prepare('SELECT axes_json FROM entries e JOIN members m ON m.id=e.member_id WHERE m.user_id=?').get(users[2].id) as { axes_json: string };
		const view = gameView(db, g, users[2].id);
		if (view.phase !== 'guessing') throw new Error();
		expect(JSON.stringify(view.graphs)).not.toContain(JSON.parse(mine.axes_json)[0].label);
	});

	it('validates guesses: no self, no duplicates, valid players', () => {
		const { users, game, ids } = setup(4);
		startGame(db, game, users[0].id);
		const g = fresh(game);
		const v = gameView(db, g, users[0].id);
		if (v.phase !== 'guessing') throw new Error();
		const [l1, l2] = v.graphs.map((x) => x.label).filter((l) => l !== v.ownLabel);
		expect(() => saveGuesses(db, g, ids[0], { [v.ownLabel!]: ids[1] })).toThrow(/own graph/);
		expect(() => saveGuesses(db, g, ids[0], { [l1]: ids[1], [l2]: ids[1] })).toThrow(/one graph/);
		expect(() => saveGuesses(db, g, ids[0], { [l1]: ids[0] })).toThrow(/yourself/);
		expect(() => saveGuesses(db, g, ids[0], { ZZ: ids[1] })).toThrow(/Unknown/);
		saveGuesses(db, g, ids[0], { [l1]: ids[1] });
		saveGuesses(db, g, ids[0], { [l1]: ids[2], [l2]: ids[1] }); // replaces earlier answer
		expect(db.prepare('SELECT COUNT(*) c FROM guesses').get()).toEqual({ c: 2 });
	});
});

describe('reveal and scoring', () => {
	it('scores correct guesses and excludes own graph from possible', () => {
		const { users, game, ids } = setup(3);
		startGame(db, game, users[0].id);
		const g = fresh(game);
		const labelOf = (mid: number) =>
			(db.prepare('SELECT label FROM entries WHERE member_id=?').get(mid) as { label: string }).label;
		// u0 guesses perfectly, u1 swaps the other two wrong, u2 doesn't answer
		saveGuesses(db, g, ids[0], { [labelOf(ids[1])]: ids[1], [labelOf(ids[2])]: ids[2] });
		saveGuesses(db, g, ids[1], { [labelOf(ids[0])]: ids[2], [labelOf(ids[2])]: ids[0] });
		expect(() => revealGame(db, g, users[1].id)).toThrow(/host/);
		revealGame(db, g, users[0].id);
		const v = gameView(db, fresh(game), users[2].id);
		if (v.phase !== 'revealed') throw new Error();
		const byName = Object.fromEntries(v.scores.map((s) => [s.name, s]));
		expect(byName.u0).toMatchObject({ correct: 2, possible: 2 });
		expect(byName.u1).toMatchObject({ correct: 0, possible: 2 });
		expect(byName.u2).toMatchObject({ correct: 0, possible: 2 });
		expect(v.scores[0].name).toBe('u0');
		expect(v.graphs.find((x) => x.owner === 'u1')!.guesses.some((x) => x.correct)).toBe(true);
	});
});

describe('deleting', () => {
	it('is host-only and removes everything belonging to the game', () => {
		const { users, game, ids } = setup(3);
		startGame(db, game, users[0].id);
		const g = fresh(game);
		saveGuesses(db, g, ids[0], {});
		expect(() => deleteGame(db, g, users[1].id)).toThrow(/host/);
		deleteGame(db, g, users[0].id);
		for (const t of ['games', 'members', 'entries', 'guesses'])
			expect(db.prepare(`SELECT COUNT(*) c FROM ${t}`).get()).toEqual({ c: 0 });
		expect(db.prepare('SELECT COUNT(*) c FROM users').get()).toEqual({ c: 3 }); // people are kept
	});
});

describe('graphs stay hidden until the game starts', () => {
	it('shows nobody else\'s axes while collecting, not even to the host', () => {
		const host = mkUser('host');
		const bob = mkUser('bob');
		const game = createGame(db, host.id, 't', 2026);
		joinGame(db, game, host);
		const bobMember = joinGame(db, game, bob);
		setEntry(db, game, bobMember, [{ label: 'SecretGenreBob', value: 0.5 }, ...axes(7).slice(1)], 'screenshot', 'mapped');
		for (const viewer of [host.id, bob.id, null]) {
			const json = JSON.stringify(gameView(db, game, viewer));
			if (viewer !== bob.id) expect(json).not.toContain('SecretGenreBob');
		}
		// ...but each person still sees their own
		expect(JSON.stringify(gameView(db, game, bob.id))).toContain('SecretGenreBob');
	});

	it('refuses a second player who linked the same Steam profile', () => {
		const host = mkUser('dupHost');
		const a = mkUser('dupA', '76561190000000042');
		const b = mkUser('dupB', '76561190000000042');
		const game = createGame(db, host.id, 't', 2026);
		joinGame(db, game, a);
		expect(() => joinGame(db, game, b)).toThrow(/already using/);
	});

	it('adds someone from Steam without exposing their graph, and they claim the spot on joining', () => {
		const host = mkUser('addHost');
		const game = createGame(db, host.id, 't', 2026);
		joinGame(db, game, mkUser('addPeer', '76561190000000050'));
		const id = addImported(db, game, host.id, { steamId: '76561190000000051', name: 'Imported Ivy', avatar: null }, axes(77));
		// not even the host who added them can see the graph before the game starts
		expect(JSON.stringify(gameView(db, fresh(game), host.id))).not.toContain('A77');
		expect(() => addImported(db, game, host.id, { steamId: '76561190000000051', name: 'Again', avatar: null }, null)).toThrow(/already/);
		const ivy = mkUser('ivyLogin', '76561190000000051');
		expect(joinGame(db, fresh(game), ivy)).toBe(id); // same spot, now owned by their account
		expect(db.prepare('SELECT user_id FROM members WHERE id=?').get(id)).toEqual({ user_id: ivy.id });
	});
});
