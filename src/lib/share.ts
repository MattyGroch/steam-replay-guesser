import { funFacts } from './fun-facts.ts';
import { radarPoint, radarPolygon, radarRing, type RadarAxis } from './radar.ts';

export interface RevealedGraph {
	label: string;
	owner: string;
	axes: RadarAxis[];
	guesses: { guesser: string; guessed: string; correct: boolean }[];
}
export interface ShareData {
	title: string;
	year: number;
	scores: { name: string; correct: number; possible: number }[];
	graphs: RevealedGraph[];
}

const medal = ['🥇', '🥈', '🥉'];

/** Discord-flavoured markdown. Answers are spoiler-tagged so the paste doesn't ruin it. */
export function discordMarkdown(d: ShareData): string {
	const lines = [`**${d.title}** — Steam Replay ${d.year} guessing game`, '', '**Scoreboard**'];
	d.scores.forEach((s, i) => lines.push(`${medal[i] ?? `${i + 1}.`} ${s.name} — ${s.correct}/${s.possible}`));
	lines.push('', '**Who was who**');
	for (const g of d.graphs) {
		const top = g.axes
			.slice()
			.sort((a, b) => b.value - a.value)
			.slice(0, 3)
			.map((a) => a.label)
			.join(', ');
		const right = g.guesses.filter((x) => x.correct).length;
		lines.push(`${g.label}. ||${g.owner}|| (${top}) — ${right}/${g.guesses.length} guessed it`);
	}
	const facts = funFacts(d.graphs);
	if (facts.length) {
		lines.push('', '**Fun facts**');
		for (const f of facts) lines.push(`${f.icon} **${f.title}:** ||${f.text}||`);
	}
	return lines.join('\n');
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Self-contained SVG results card (scoreboard + each graph with its owner), used for PNG export. */
export function resultsSvg(d: ShareData): string {
	const W = 900;
	const cell = 280;
	const cols = 3;
	const rows = Math.ceil(d.graphs.length / cols);
	const headH = 90 + d.scores.length * 30 + 30;
	const H = headH + rows * (cell + 40) + 20;
	let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f5a1f"/><stop offset="0.6" stop-color="#0f1c0d"/><stop offset="1" stop-color="#060a05"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<text x="30" y="46" fill="#fff" font-size="28" font-weight="bold">${esc(d.title)}</text>
<text x="30" y="72" fill="#cfe3c8" font-size="16">Steam Replay ${d.year} — who is who?</text>`;
	d.scores.forEach((s, i) => {
		out += `<text x="30" y="${108 + i * 30}" fill="#fff" font-size="18">${esc(medal[i] ?? `${i + 1}.`)} ${esc(s.name)}</text><text x="${W - 30}" y="${108 + i * 30}" fill="#e6d3f5" font-size="18" text-anchor="end">${s.correct}/${s.possible}</text>`;
	});
	d.graphs.forEach((g, i) => {
		const ox = 30 + (i % cols) * (cell + 15);
		const oy = headH + Math.floor(i / cols) * (cell + 40);
		const cx = ox + cell / 2 - 15;
		const cy = oy + cell / 2 + 10;
		const r = cell * 0.27;
		const n = g.axes.length;
		for (const f of [1 / 3, 2 / 3, 1])
			out += `<polygon points="${radarRing(n, f, r, cx, cy)}" fill="none" stroke="rgba(255,255,255,.2)"/>`;
		out += `<polygon points="${radarPolygon(g.axes.map((a) => a.value), r, cx, cy)}" fill="rgba(215,185,240,.75)" stroke="#e6d3f5"/>`;
		g.axes.forEach((a, k) => {
			const p = radarPoint(k, n, 1.22, r, cx, cy);
			const anchor = Math.abs(p.x - cx) < 4 ? 'middle' : p.x > cx ? 'start' : 'end';
			out += `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" fill="#e8efe5" font-size="11" text-anchor="${anchor}" dominant-baseline="middle">${esc(a.label)}</text>`;
		});
		out += `<text x="${ox + cell / 2 - 15}" y="${oy + cell + 22}" fill="#fff" font-size="16" font-weight="bold" text-anchor="middle">${esc(g.label)} = ${esc(g.owner)}</text>`;
	});
	return out + '</svg>';
}

/** Browser only: SVG string -> PNG blob. */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
	const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
	try {
		const img = new Image();
		await new Promise<void>((res, rej) => {
			img.onload = () => res();
			img.onerror = () => rej(new Error('render failed'));
			img.src = url;
		});
		const c = document.createElement('canvas');
		c.width = img.width * scale;
		c.height = img.height * scale;
		const ctx = c.getContext('2d')!;
		ctx.scale(scale, scale);
		ctx.drawImage(img, 0, 0);
		return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/png'));
	} finally {
		URL.revokeObjectURL(url);
	}
}
