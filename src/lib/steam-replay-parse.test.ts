import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeAxes, parseReplayHtml } from './steam-replay-parse';

const fx = readFileSync(new URL('../../tests/fixtures/replay-sample.txt', import.meta.url), 'utf8');

describe('parseReplayHtml', () => {
	it('extracts the six spider-graph axes in order', () => {
		const axes = parseReplayHtml(fx);
		expect(axes.map((a) => a.label)).toEqual([
			'Trains',
			'Bullet Heaven',
			'MMORPG',
			'CRPG',
			'Action Roguelike',
			'Destruction'
		]);
	});

	it('normalizes to 0..1 with the largest axis at 1', () => {
		const v = normalizeAxes(parseReplayHtml(fx));
		expect(Math.max(...v)).toBe(1);
		expect(Math.min(...v)).toBeGreaterThan(0);
	});

	it('throws a clear error on pages without data', () => {
		expect(() => parseReplayHtml('<html>private</html>')).toThrow(/tag_stats/);
	});
});
