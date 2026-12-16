/**
 * Years we can offer. Checked against a real public profile: 2024+ pages are readable without a login;
 * 2022/2023 redirect logged-out visitors to Steam's login (so we can't read them) and 2019-2021 don't exist.
 */
export const FIRST_REPLAY_YEAR = 2024;

/** The current year's Replay appears in December; before that the newest one is last year's. Newest first. */
export function replayYears(now = new Date()): number[] {
	const last = now.getMonth() >= 11 ? now.getFullYear() : now.getFullYear() - 1;
	const years: number[] = [];
	for (let y = last; y >= FIRST_REPLAY_YEAR; y--) years.push(y);
	return years;
}

export const latestReplayYear = (now = new Date()) => replayYears(now)[0];
export const isReplayYear = (y: unknown, now = new Date()): y is number => typeof y === 'number' && replayYears(now).includes(y);
/** A valid year, falling back to the newest one. */
export const asReplayYear = (y: unknown, now = new Date()) => (isReplayYear(y, now) ? y : latestReplayYear(now));
