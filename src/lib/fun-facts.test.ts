import { describe, expect, it } from 'vitest';
import { funFacts, similarity, type FactGraph } from './fun-facts';

const g = (owner: string, axes: [string, number][], ok = 0, of = 3): FactGraph => ({
	owner,
	axes: axes.map(([label, value]) => ({ label, value })),
	guesses: Array.from({ length: of }, (_, i) => ({ correct: i < ok }))
});
const A = g('Ann', [['FPS', 1], ['Survival', 0.5], ['Cozy', 0.2]], 3);
const B = g('Ben', [['fps', 0.9], ['Survival', 0.6], ['Puzzle', 0.1]], 2);
const C = g('Cy', [['Trains', 1], ['Automation', 0.7], ['Sandbox', 0.3]], 0);

describe('fun facts', () => {
	it('scores similarity by shared genres, ignoring case', () => {
		expect(similarity(A, A)).toBeCloseTo(1);
		expect(similarity(A, C)).toBe(0);
		expect(similarity(A, B)).toBeGreaterThan(0.8);
	});
	it('names the most alike pair, the opposites and the loner', () => {
		const text = funFacts([A, B, C]).map((f) => `${f.title}: ${f.text}`).join('\n');
		expect(text).toMatch(/Most alike: Ann and Ben/);
		expect(text).toMatch(/both play FPS and Survival/);
		expect(text).toMatch(/Total opposites: (Ann and Cy|Ben and Cy)/);
		expect(text).toMatch(/One of a kind: Cy — the only one into Trains, Automation and Sandbox/);
		expect(text).toMatch(/Most popular genre: FPS: Ann and Ben/);
	});
	it('says who was easiest and hardest to guess, and copes with tiny games', () => {
		const t = funFacts([A, B, C]).map((f) => `${f.title}: ${f.text}`).join('\n');
		expect(t).toMatch(/Easiest to spot: Ann — 3\/3/);
		expect(t).toMatch(/Hardest to spot: Cy — only 0\/3/);
		expect(funFacts([A])).toEqual([]);
		expect(() => funFacts([A, B])).not.toThrow();
	});
});
