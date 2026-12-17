import { describe, expect, it } from 'vitest';
import { embedHtml, gameEmbed, isLinkPreviewBot } from './embed';

describe('link previews', () => {
	it('recognises chat-app crawlers but not people', () => {
		expect(isLinkPreviewBot('Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')).toBe(true);
		expect(isLinkPreviewBot('Slackbot-LinkExpanding 1.0')).toBe(true);
		expect(isLinkPreviewBot('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36')).toBe(false);
		expect(isLinkPreviewBot(null)).toBe(false);
	});
	it('describes the game with counts only and escapes the name', () => {
		const e = gameEmbed('https://x.test', { code: 'ABC123', title: 'Fri <b>"crew"</b>', year: 2026, phase: 'collecting' }, 5);
		const html = embedHtml(e);
		expect(html).toContain('og:image" content="https://x.test/og.png"');
		expect(html).toContain('5 players are in so far');
		expect(html).toContain('Fri &lt;b&gt;&quot;crew&quot;&lt;/b&gt;');
		expect(html).not.toContain('<b>');
	});
});
