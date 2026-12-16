import { describe, expect, it } from 'vitest';
import { asReplayYear, isReplayYear, latestReplayYear, replayYears } from './replay-years';

describe('replay years', () => {
	it('includes the current year only from December', () => {
		expect(replayYears(new Date(2026, 11, 16))).toEqual([2026, 2025, 2024]);
		expect(replayYears(new Date(2027, 1, 3))).toEqual([2026, 2025, 2024]); // Feb 2027: 2027 doesn't exist yet
		expect(replayYears(new Date(2027, 11, 2))).toEqual([2027, 2026, 2025, 2024]);
	});
	it('defaults to the newest and rejects years that have no readable replay', () => {
		const now = new Date(2026, 11, 16);
		expect(latestReplayYear(now)).toBe(2026);
		expect(isReplayYear(2023, now)).toBe(false);
		expect(asReplayYear(2021, now)).toBe(2026);
		expect(asReplayYear('2025' as unknown, now)).toBe(2026); // not a number -> default
		expect(asReplayYear(2025, now)).toBe(2025);
	});
});
