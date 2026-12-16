import type { Db } from './db';
import { normalizeAxes, parseReplayHtml } from '#lib/steam-replay-parse.ts';
import type { AxisValue } from './games';

const UA = 'steam-replay-guesser/0.1 (friend-group game)';
const CACHE_OK_MS = 24 * 3600_000;
const CACHE_NONE_MS = 10 * 60_000; // short: people fix their Replay visibility and want a recheck

// Steam's store throttles bursts (429/403), so all replay-page fetches go through one polite queue.
const MIN_GAP_MS = 1500;
const COOLDOWN_MS = 120_000;
let queue: Promise<unknown> = Promise.resolve();
let nextAt = 0;
let coolUntil = 0;
/** Resolves to null (without calling Steam) while cooling down, so callers fail fast and retry later. */
function throttled<T>(fn: () => Promise<T>): Promise<T | null> {
	const run = queue.then(async () => {
		if (Date.now() < coolUntil) return null;
		const wait = nextAt - Date.now();
		if (wait > 0) await new Promise((r) => setTimeout(r, wait));
		nextAt = Date.now() + MIN_GAP_MS;
		return fn();
	});
	queue = run.catch(() => {});
	return run;
}

export const isSteamId64 = (s: string) => /^7656119\d{10}$/.test(s);

const key = () => {
	const k = process.env.STEAM_API_KEY;
	if (!k) throw new Error('STEAM_API_KEY is not set');
	return k;
};

/** Accepts a SteamID64, a /profiles/<id> or /id/<vanity> URL, a replay URL, or a bare vanity name. */
export async function resolveSteamInput(input: string): Promise<string> {
	const s = input.trim();
	if (isSteamId64(s)) return s;
	const replay = s.match(/store\.steampowered\.com\/replay\/(\d{17})/);
	if (replay && isSteamId64(replay[1])) return replay[1];
	const profile = s.match(/steamcommunity\.com\/profiles\/(\d{17})/);
	if (profile && isSteamId64(profile[1])) return profile[1];
	const vanity = s.match(/steamcommunity\.com\/id\/([\w-]+)/)?.[1] ?? (/^[\w-]{2,32}$/.test(s) ? s : null);
	if (!vanity) throw new Error('Could not understand that Steam profile');
	const r = await fetch(
		`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${key()}&vanityurl=${encodeURIComponent(vanity)}`,
		{ headers: { 'User-Agent': UA } }
	);
	const j = (await r.json()) as { response: { success: number; steamid?: string } };
	if (j.response.success !== 1 || !j.response.steamid) throw new Error('Steam profile not found');
	return j.response.steamid;
}

export interface SteamProfile {
	steamId: string;
	name: string;
	avatar: string;
}

export async function getProfiles(ids: string[]): Promise<Map<string, SteamProfile>> {
	const out = new Map<string, SteamProfile>();
	for (let i = 0; i < ids.length; i += 100) {
		const chunk = ids.slice(i, i + 100).filter(isSteamId64);
		if (!chunk.length) continue;
		const r = await fetch(
			`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key()}&steamids=${chunk.join(',')}`,
			{ headers: { 'User-Agent': UA } }
		);
		if (!r.ok) throw new Error(`Steam profile lookup failed (${r.status})`);
		const j = (await r.json()) as {
			response: { players: { steamid: string; personaname: string; avatarmedium: string }[] };
		};
		for (const p of j.response.players)
			out.set(p.steamid, { steamId: p.steamid, name: p.personaname, avatar: p.avatarmedium });
	}
	return out;
}

export type ReplayResult =
	| { status: 'ok'; axes: AxisValue[]; name: string | null }
	| { status: 'none' }
	| { status: 'error' };

/** Fetch + parse one replay page, cached in SQLite. Never throws. */
export async function getReplay(
	db: Db,
	steamId: string,
	year: number,
	opts: { force?: boolean } = {}
): Promise<ReplayResult> {
	const { force = false } = opts;
	if (!isSteamId64(steamId)) return { status: 'none' };
	const row = db.prepare('SELECT * FROM replay_cache WHERE steam_id=? AND year=?').get(steamId, year) as
		| { status: 'ok' | 'none' | 'error'; axes_json: string | null; name: string | null; fetched_at: number }
		| undefined;
	if (row && !force) {
		const age = Date.now() - row.fetched_at;
		if (row.status === 'ok' && age < CACHE_OK_MS)
			return { status: 'ok', axes: JSON.parse(row.axes_json!), name: row.name };
		if (row.status === 'none' && age < CACHE_NONE_MS) return { status: 'none' };
	}
	let result: ReplayResult;
	try {
		const r = await throttled(() =>
			fetch(`https://store.steampowered.com/replay/${steamId}/${year}`, {
				headers: { 'User-Agent': UA, 'Accept-Language': 'en' },
				redirect: 'manual', // Steam redirects to login when a replay is private/unavailable
				signal: AbortSignal.timeout(15_000)
			})
		);
		if (!r || r.status === 429 || r.status === 403) {
			// null = we are cooling down and didn't even ask Steam
			if (r) coolUntil = Date.now() + COOLDOWN_MS; // back off for everyone; this one is retryable
			result = { status: 'error' };
		} else if (r.status >= 300 && r.status < 400) {
			result = { status: 'none' };
		} else if (!r.ok) {
			result = r.status === 404 ? { status: 'none' } : { status: 'error' };
		} else {
			const html = await r.text();
			try {
				const axes = parseReplayHtml(html);
				const values = normalizeAxes(axes);
				result = {
					status: 'ok',
					axes: axes.map((a, i) => ({ label: a.label, value: Math.round(values[i] * 1000) / 1000 })),
					name: null
				};
			} catch {
				result = { status: 'none' }; // private replay or no data
			}
		}
	} catch {
		result = { status: 'error' };
	}
	if (result.status === 'error') return staleOr(row, result);
	db.prepare(
			`INSERT INTO replay_cache (steam_id,year,status,axes_json,name,fetched_at) VALUES (?,?,?,?,?,?)
			 ON CONFLICT(steam_id,year) DO UPDATE SET status=excluded.status,axes_json=excluded.axes_json,name=excluded.name,fetched_at=excluded.fetched_at`
		).run(steamId, year, result.status, result.status === 'ok' ? JSON.stringify(result.axes) : null, null, Date.now());
	return result;
}

/** When Steam can't be reached, a previously good (even if old) copy beats an error. */
function staleOr(
	row: { status: string; axes_json: string | null; name: string | null } | undefined,
	fallback: ReplayResult
): ReplayResult {
	return row?.status === 'ok' && row.axes_json
		? { status: 'ok', axes: JSON.parse(row.axes_json), name: row.name }
		: fallback;
}
