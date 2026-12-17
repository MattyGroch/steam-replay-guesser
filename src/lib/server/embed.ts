/** Link-preview ("unfurl") pages for chat apps. Crawlers don't log in, so they get this instead of the login redirect. */

const BOTS = /discordbot|twitterbot|slackbot|telegrambot|whatsapp|facebookexternalhit|linkedinbot|mastodon|skypeuripreview|embedly|redditbot|googlebot|bingbot|applebot/i;
export const isLinkPreviewBot = (ua: string | null | undefined) => !!ua && BOTS.test(ua);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface Embed {
	title: string;
	description: string;
	url: string;
	image: string;
}

/** Only counts and the game name: never any graph or who owns what. */
export function gameEmbed(origin: string, g: { code: string; title: string; year: number; phase: string }, players: number): Embed {
	const who = `${players} ${players === 1 ? 'player is' : 'players are'} in so far`;
	const what =
		g.phase === 'collecting'
			? 'Log in with Discord, add your Steam Replay graph, then guess whose is whose.'
			: g.phase === 'guessing'
				? 'The game is on: guess whose spider graph is whose.'
				: 'The results are in.';
	return { title: `${g.title}: Steam Replay ${g.year} guessing game`, description: `${who}. ${what}`, url: `${origin}/g/${g.code}`, image: `${origin}/og.png` };
}

export const homeEmbed = (origin: string): Embed => ({
	title: "Steam Replay Guesser: who's who?",
	description: 'Everyone puts their Steam Replay spider graph in a pot. Guess whose is whose.',
	url: origin,
	image: `${origin}/og.png`
});

export function embedHtml(e: Embed): string {
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(e.title)}</title>
<meta name="description" content="${esc(e.description)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Steam Replay Guesser">
<meta property="og:title" content="${esc(e.title)}"><meta property="og:description" content="${esc(e.description)}">
<meta property="og:url" content="${esc(e.url)}"><meta property="og:image" content="${esc(e.image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#3f7a24">
</head><body><a href="${esc(e.url)}">${esc(e.title)}</a></body></html>`;
}
