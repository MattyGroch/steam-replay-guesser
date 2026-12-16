export interface FactGraph {
	owner: string;
	axes: { label: string; value: number }[];
	guesses: { correct: boolean }[];
}
export interface Fact {
	icon: string;
	title: string;
	text: string;
}

const norm = (s: string) => s.trim().toLowerCase();
const join = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Cosine similarity over genre labels (a genre one person doesn't have counts as 0). 1 = same shape, 0 = nothing in common. */
export function similarity(a: FactGraph, b: FactGraph): number {
	const va = new Map(a.axes.map((x) => [norm(x.label), x.value]));
	const vb = new Map(b.axes.map((x) => [norm(x.label), x.value]));
	let dot = 0,
		na = 0,
		nb = 0;
	for (const [k, v] of va) {
		na += v * v;
		dot += v * (vb.get(k) ?? 0);
	}
	for (const v of vb.values()) nb += v * v;
	return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const shared = (a: FactGraph, b: FactGraph) => {
	const inB = new Set(b.axes.map((x) => norm(x.label)));
	return a.axes.filter((x) => inB.has(norm(x.label))).map((x) => x.label);
};

/** Fun facts about a finished game. Needs at least 3 players to say much. */
export function funFacts(graphs: FactGraph[]): Fact[] {
	const facts: Fact[] = [];
	if (graphs.length < 2) return facts;

	const pairs: { a: FactGraph; b: FactGraph; s: number }[] = [];
	for (let i = 0; i < graphs.length; i++)
		for (let j = i + 1; j < graphs.length; j++) pairs.push({ a: graphs[i], b: graphs[j], s: similarity(graphs[i], graphs[j]) });
	const best = pairs.reduce((m, p) => (p.s > m.s ? p : m));
	const worst = pairs.reduce((m, p) => (p.s < m.s ? p : m));

	if (best.s > 0) {
		const both = shared(best.a, best.b);
		facts.push({
			icon: '👯',
			title: 'Most alike',
			text: `${best.a.owner} and ${best.b.owner} (${Math.round(best.s * 100)}% match)${both.length ? ` — both play ${join(both.slice(0, 3))}` : ''}.`
		});
	} else {
		facts.push({ icon: '🏝️', title: 'Nothing in common', text: 'Nobody shares a single genre with anyone else.' });
	}
	if (graphs.length >= 3 && worst !== best) {
		facts.push({
			icon: '🧲',
			title: 'Total opposites',
			text: `${worst.a.owner} and ${worst.b.owner} (${Math.round(worst.s * 100)}% match) — ${worst.s === 0 ? 'not one genre in common' : 'barely overlapping'}.`
		});
	}

	// genre played by the most people
	const byLabel = new Map<string, { label: string; owners: string[] }>();
	for (const g of graphs)
		for (const a of g.axes) {
			const e = byLabel.get(norm(a.label)) ?? { label: a.label, owners: [] };
			e.owners.push(g.owner);
			byLabel.set(norm(a.label), e);
		}
	const common = [...byLabel.values()].filter((e) => e.owners.length >= 2).sort((a, b) => b.owners.length - a.owners.length)[0];
	if (common) facts.push({ icon: '🎮', title: 'Most popular genre', text: `${common.label}: ${join(common.owners)}${common.owners.length > 2 ? ` (${common.owners.length} of ${graphs.length})` : ''}.` });

	// whose graph shares the least with everyone else
	if (graphs.length >= 3) {
		const loneliest = graphs
			.map((g) => ({ g, avg: graphs.filter((o) => o !== g).reduce((s, o) => s + similarity(g, o), 0) / (graphs.length - 1) }))
			.reduce((m, x) => (x.avg < m.avg ? x : m));
		const unique = loneliest.g.axes.filter((a) => (byLabel.get(norm(a.label))?.owners.length ?? 0) === 1).map((a) => a.label);
		facts.push({
			icon: '🦄',
			title: 'One of a kind',
			text: `${loneliest.g.owner}${unique.length ? ` — the only one into ${join(unique.slice(0, 3))}` : ' has the most unusual taste'}.`
		});
	}

	// how fooled people were
	const rated = graphs.filter((g) => g.guesses.length > 0).map((g) => ({ g, rate: g.guesses.filter((x) => x.correct).length / g.guesses.length, n: g.guesses.filter((x) => x.correct).length }));
	if (rated.length >= 2) {
		const easy = rated.reduce((m, x) => (x.rate > m.rate ? x : m));
		const hard = rated.reduce((m, x) => (x.rate < m.rate ? x : m));
		if (easy.rate !== hard.rate) {
			facts.push({ icon: '🔍', title: 'Easiest to spot', text: `${easy.g.owner} — ${easy.n}/${easy.g.guesses.length} guessed them.` });
			facts.push({ icon: '🥷', title: 'Hardest to spot', text: `${hard.g.owner} — only ${hard.n}/${hard.g.guesses.length} guessed them.` });
		}
	}
	return facts;
}
