import { randomInt } from 'node:crypto';
import type { Db } from './db';

export interface AxisValue {
	label: string;
	/** 0..1 radius fraction */
	value: number;
}

export type Phase = 'collecting' | 'guessing' | 'revealed';
export class GameError extends Error {
	constructor(
		message: string,
		public status = 400,
		public code?: string
	) {
		super(message);
	}
}

export interface UserRow {
	id: number;
	discord_id: string;
	name: string;
	avatar: string | null;
	steam_id: string | null;
	steam_name?: string | null;
	steam_avatar?: string | null;
	steam_synced_at?: number | null;
}
export interface GameRow {
	id: number;
	code: string;
	host_user_id: number;
	title: string;
	year: number;
	phase: Phase;
}
interface MemberRow {
	id: number;
	game_id: number;
	user_id: number | null;
	steam_id: string | null;
	display_name: string;
	avatar: string | null;
	source: 'self' | 'steam_import' | 'screenshot';
	added_by: number | null;
}
interface EntryRow {
	member_id: number;
	axes_json: string;
	status: 'received' | 'mapped';
	source: string;
	label: string | null;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const now = () => Date.now();

export function createGame(db: Db, hostUserId: number, title: string, year: number): GameRow {
	for (let i = 0; i < 10; i++) {
		let code = '';
		for (let j = 0; j < 6; j++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
		try {
			const r = db
				.prepare('INSERT INTO games (code, host_user_id, title, year, created_at) VALUES (?,?,?,?,?)')
				.run(code, hostUserId, title.trim().slice(0, 80) || 'Steam Replay Guess', year, now());
			return getGameById(db, Number(r.lastInsertRowid))!;
		} catch (e) {
			if (!String(e).includes('UNIQUE')) throw e;
		}
	}
	throw new Error('could not allocate game code');
}

/** Host only, any phase. Members, graphs and guesses go with it (ON DELETE CASCADE). */
export function deleteGame(db: Db, game: GameRow, actorUserId: number) {
	if (game.host_user_id !== actorUserId) throw new GameError('Only the host can delete this game', 403);
	db.prepare('DELETE FROM games WHERE id=?').run(game.id);
}

export const getGameById = (db: Db, id: number) =>
	db.prepare('SELECT * FROM games WHERE id=?').get(id) as GameRow | undefined;
export const getGameByCode = (db: Db, code: string) =>
	db.prepare('SELECT * FROM games WHERE code=?').get(code.toUpperCase()) as GameRow | undefined;

function requirePhase(game: GameRow, phase: Phase) {
	if (game.phase !== phase) throw new GameError(`Game is ${game.phase}, not ${phase}`, 409);
}

/** Join as yourself. */
export function joinGame(db: Db, game: GameRow, user: UserRow): number {
	requirePhase(game, 'collecting');
	const existing = db
		.prepare('SELECT id FROM members WHERE game_id=? AND user_id=?')
		.get(game.id, user.id) as { id: number } | undefined;
	if (existing) return existing.id;
	if (user.steam_id) {
		const claim = db.prepare('SELECT id, user_id FROM members WHERE game_id=? AND steam_id=?').get(game.id, user.steam_id) as
			| { id: number; user_id: number | null }
			| undefined;
		if (claim && claim.user_id === null) {
			// someone added this person from Steam earlier: they're taking over their own spot
			db.prepare('UPDATE members SET user_id=?, display_name=?, avatar=? WHERE id=?').run(
				user.id,
				user.name,
				user.avatar ?? user.steam_avatar ?? null,
				claim.id
			);
			return claim.id;
		}
		if (claim) throw new GameError('Someone else in this game is already using that Steam profile', 409, 'steam_taken');
	}
	const r = db
		.prepare(
			"INSERT INTO members (game_id,user_id,steam_id,display_name,avatar,source,joined_at) VALUES (?,?,?,?,?,'self',?)"
		)
		.run(game.id, user.id, user.steam_id, user.name, user.avatar ?? user.steam_avatar ?? null, now());
	return Number(r.lastInsertRowid);
}

export function getMemberForUser(db: Db, gameId: number, userId: number) {
	return db.prepare('SELECT * FROM members WHERE game_id=? AND user_id=?').get(gameId, userId) as
		| MemberRow
		| undefined;
}

/** Add someone who hasn't logged in yet, from their Steam profile. Their graph (if any) stays hidden like everyone's. */
export function addImported(
	db: Db,
	game: GameRow,
	addedBy: number,
	p: { steamId: string; name: string; avatar: string | null },
	axes: AxisValue[] | null
): number {
	requirePhase(game, 'collecting');
	if (db.prepare('SELECT 1 FROM members WHERE game_id=? AND steam_id=?').get(game.id, p.steamId))
		throw new GameError('They are already in this game', 409, 'already_in');
	const r = db
		.prepare(
			"INSERT INTO members (game_id,user_id,steam_id,display_name,avatar,source,added_by,joined_at) VALUES (?,NULL,?,?,?,'steam_import',?,?)"
		)
		.run(game.id, p.steamId, p.name, p.avatar, addedBy, now());
	const id = Number(r.lastInsertRowid);
	if (axes) setEntry(db, game, id, axes, 'steam_import', 'mapped');
	return id;
}

export function setEntry(
	db: Db,
	game: GameRow,
	memberId: number,
	axes: AxisValue[],
	source: string,
	status: 'received' | 'mapped'
) {
	requirePhase(game, 'collecting');
	db.prepare(
		`INSERT INTO entries (member_id,game_id,axes_json,status,source,updated_at) VALUES (?,?,?,?,?,?)
		 ON CONFLICT(member_id) DO UPDATE SET axes_json=excluded.axes_json,status=excluded.status,source=excluded.source,updated_at=excluded.updated_at`
	).run(memberId, game.id, JSON.stringify(axes), status, source, now());
}

export function confirmEntry(db: Db, game: GameRow, memberId: number, axes?: AxisValue[]) {
	requirePhase(game, 'collecting');
	const e = db.prepare('SELECT * FROM entries WHERE member_id=?').get(memberId) as
		| EntryRow
		| undefined;
	if (!e && !axes) throw new GameError('No graph to confirm', 404);
	setEntry(db, game, memberId, axes ?? JSON.parse(e!.axes_json), e?.source ?? 'screenshot', 'mapped');
}

export function removeMember(db: Db, game: GameRow, memberId: number, actorUserId: number) {
	requirePhase(game, 'collecting');
	const m = db.prepare('SELECT * FROM members WHERE id=? AND game_id=?').get(memberId, game.id) as
		| MemberRow
		| undefined;
	if (!m) throw new GameError('No such member', 404);
	const isHost = game.host_user_id === actorUserId;
	if (!isHost && m.user_id !== actorUserId) throw new GameError('Not allowed', 403);
	db.prepare('DELETE FROM members WHERE id=?').run(memberId);
}

function shuffle<T>(a: T[]): T[] {
	const r = [...a];
	for (let i = r.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[r[i], r[j]] = [r[j], r[i]];
	}
	return r;
}
const labelFor = (i: number) => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');

export function startGame(db: Db, game: GameRow, actorUserId: number) {
	if (game.host_user_id !== actorUserId) throw new GameError('Only the host can start', 403);
	requirePhase(game, 'collecting');
	const ents = db
		.prepare("SELECT member_id FROM entries WHERE game_id=? AND status='mapped'")
		.all(game.id) as { member_id: number }[];
	if (ents.length < 3) throw new GameError('Need at least 3 mapped graphs to start');
	db.transaction(() => {
		// Drop unreviewed drafts: they are not part of the game.
		db.prepare("DELETE FROM entries WHERE game_id=? AND status!='mapped'").run(game.id);
		shuffle(ents).forEach((e, i) =>
			db.prepare('UPDATE entries SET label=? WHERE member_id=?').run(labelFor(i), e.member_id)
		);
		db.prepare("UPDATE games SET phase='guessing', started_at=? WHERE id=?").run(now(), game.id);
	})();
}

/** guesses: entry label -> guessed member id */
export function saveGuesses(
	db: Db,
	game: GameRow,
	guesserMemberId: number,
	guesses: Record<string, number>
) {
	requirePhase(game, 'guessing');
	const entries = db
		.prepare('SELECT member_id,label FROM entries WHERE game_id=?')
		.all(game.id) as { member_id: number; label: string }[];
	const byLabel = new Map(entries.map((e) => [e.label, e.member_id]));
	const candidateIds = new Set(entries.map((e) => e.member_id));
	const used = new Set<number>();
	for (const [label, guessed] of Object.entries(guesses)) {
		const entryMember = byLabel.get(label);
		if (!entryMember) throw new GameError(`Unknown graph ${label}`);
		if (entryMember === guesserMemberId) throw new GameError('You cannot guess your own graph');
		if (!candidateIds.has(guessed)) throw new GameError('Guessed player is not in this game');
		if (guessed === guesserMemberId) throw new GameError('You cannot guess yourself');
		if (used.has(guessed)) throw new GameError('Each player can only be assigned to one graph');
		used.add(guessed);
	}
	db.transaction(() => {
		db.prepare('DELETE FROM guesses WHERE game_id=? AND guesser_member_id=?').run(
			game.id,
			guesserMemberId
		);
		const ins = db.prepare(
			'INSERT INTO guesses (game_id,guesser_member_id,entry_member_id,guessed_member_id) VALUES (?,?,?,?)'
		);
		for (const [label, guessed] of Object.entries(guesses))
			ins.run(game.id, guesserMemberId, byLabel.get(label)!, guessed);
	})();
}

export function revealGame(db: Db, game: GameRow, actorUserId: number) {
	if (game.host_user_id !== actorUserId) throw new GameError('Only the host can reveal', 403);
	requirePhase(game, 'guessing');
	db.prepare("UPDATE games SET phase='revealed', revealed_at=? WHERE id=?").run(now(), game.id);
}

export interface Score {
	memberId: number;
	name: string;
	correct: number;
	possible: number;
}

/** A guesser can't guess their own graph, so `possible` excludes it. Unanswered graphs count as wrong. */
export function computeScores(db: Db, game: GameRow): Score[] {
	const entries = db.prepare('SELECT member_id FROM entries WHERE game_id=?').all(game.id) as {
		member_id: number;
	}[];
	const entryIds = new Set(entries.map((e) => e.member_id));
	const guessers = db
		.prepare('SELECT id,display_name FROM members WHERE game_id=? AND user_id IS NOT NULL')
		.all(game.id) as { id: number; display_name: string }[];
	const rows = db
		.prepare('SELECT guesser_member_id g,entry_member_id e,guessed_member_id x FROM guesses WHERE game_id=?')
		.all(game.id) as { g: number; e: number; x: number }[];
	return guessers
		.map((m) => ({
			memberId: m.id,
			name: m.display_name,
			correct: rows.filter((r) => r.g === m.id && r.e === r.x).length,
			possible: entryIds.size - (entryIds.has(m.id) ? 1 : 0)
		}))
		.sort((a, b) => b.correct - a.correct || a.name.localeCompare(b.name));
}

export type RosterStatus = 'joined' | 'received' | 'mapped';

/** State for the lobby/game page, tailored to the viewer so nothing leaks before reveal. */
export function gameView(db: Db, game: GameRow, viewerUserId: number | null) {
	const members = db
		.prepare('SELECT * FROM members WHERE game_id=? ORDER BY joined_at, id')
		.all(game.id) as MemberRow[];
	const entries = db.prepare('SELECT * FROM entries WHERE game_id=?').all(game.id) as EntryRow[];
	const entryByMember = new Map(entries.map((e) => [e.member_id, e]));
	const me = members.find((m) => viewerUserId != null && m.user_id === viewerUserId) ?? null;
	const isHost = viewerUserId === game.host_user_id;

	const roster = members.map((m) => {
		const e = entryByMember.get(m.id);
		const status: RosterStatus = !e ? 'joined' : e.status === 'mapped' ? 'mapped' : 'received';
		return {
			id: m.id,
			name: m.display_name,
			avatar: m.avatar,
			source: m.source,
			status,
			isMe: m.id === me?.id,
			canRemove: isHost || m.user_id === viewerUserId
		};
	});

	const base = {
		game: { code: game.code, title: game.title, year: game.year, phase: game.phase },
		isHost,
		me: me && { id: me.id, hasSteamId: !!me.steam_id },
		roster,
		mappedCount: roster.filter((r) => r.status === 'mapped').length,
		myEntry: me && entryByMember.has(me.id)
			? {
					axes: JSON.parse(entryByMember.get(me.id)!.axes_json) as AxisValue[],
					status: entryByMember.get(me.id)!.status
				}
			: null
	};
	if (game.phase === 'collecting') return { ...base, phase: 'collecting' as const };

	const graphs = entries
		.filter((e) => e.label)
		.sort((a, b) => a.label!.localeCompare(b.label!, undefined, { numeric: true }))
		.map((e) => ({ label: e.label!, axes: JSON.parse(e.axes_json) as AxisValue[], memberId: e.member_id }));
	const candidates = roster.filter((r) => graphs.some((g) => g.memberId === r.id));
	const guessRows = db
		.prepare('SELECT guesser_member_id g,entry_member_id e,guessed_member_id x FROM guesses WHERE game_id=?')
		.all(game.id) as { g: number; e: number; x: number }[];
	const guessers = roster.filter((r) => members.find((m) => m.id === r.id)?.user_id != null);
	const progress = guessers.map((g) => {
		const needed = graphs.length - (graphs.some((x) => x.memberId === g.id) ? 1 : 0);
		return { id: g.id, name: g.name, done: guessRows.filter((r) => r.g === g.id).length >= needed };
	});

	if (game.phase === 'guessing') {
		const myGuesses: Record<string, number> = {};
		if (me)
			for (const r of guessRows.filter((r) => r.g === me.id)) {
				const lbl = graphs.find((g) => g.memberId === r.e)?.label;
				if (lbl) myGuesses[lbl] = r.x;
			}
		return {
			...base,
			phase: 'guessing' as const,
			// Owner ids are stripped (the anonymity boundary), and your own graph is left out entirely:
			// the quiz never shows you your own graph. Labels keep their letters, so yours is just missing.
			graphs: graphs.filter((g) => g.memberId !== me?.id).map(({ label, axes }) => ({ label, axes })),
			ownLabel: me ? (graphs.find((g) => g.memberId === me.id)?.label ?? null) : null,
			candidates: candidates.map(({ id, name, avatar }) => ({ id, name, avatar })),
			myGuesses,
			progress
		};
	}

	const nameOf = new Map(roster.map((r) => [r.id, r.name]));
	return {
		...base,
		phase: 'revealed' as const,
		graphs: graphs.map((g) => ({
			label: g.label,
			axes: g.axes,
			owner: nameOf.get(g.memberId)!,
			ownerId: g.memberId,
			guesses: guessRows
				.filter((r) => r.e === g.memberId)
				.map((r) => ({ guesser: nameOf.get(r.g)!, guessed: nameOf.get(r.x)!, correct: r.x === g.memberId }))
		})),
		scores: computeScores(db, game),
		progress
	};
}

export type GameView = ReturnType<typeof gameView>;
