import { describe, expect, it } from 'vitest';
import { discordMarkdown, resultsSvg, type ShareData } from './share.ts';

const axes = ['A', 'B', 'C', 'D', 'E', 'F'].map((label, i) => ({ label, value: i / 5 }));
const data: ShareData = {
	title: 'Friday <crew>',
	year: 2026,
	scores: [
		{ name: 'Ann', correct: 3, possible: 3 },
		{ name: 'Bob', correct: 1, possible: 3 }
	],
	graphs: [{ label: 'A', owner: 'Bob', axes, guesses: [{ guesser: 'Ann', guessed: 'Bob', correct: true }] }]
};

describe('share', () => {
	it('spoiler-tags owners in the discord markdown', () => {
		const md = discordMarkdown(data);
		expect(md).toContain('🥇 Ann — 3/3');
		expect(md).toContain('||Bob||');
		expect(md).toContain('F, E, D'); // top 3 axes
	});
	it('escapes text in the svg card', () => {
		const svg = resultsSvg(data);
		expect(svg).toContain('Friday &lt;crew&gt;');
		expect(svg).not.toContain('<crew>');
	});
});
