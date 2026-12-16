import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { AxisValue } from './games';

const Out = z.object({
	axes: z
		.array(z.object({ label: z.string().min(1).max(40), value: z.number().min(0).max(1) }))
		.length(6)
});

export const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type ImageType = (typeof ALLOWED_TYPES)[number];

const PROMPT = `This is the "You are what you Play" spider (radar) graph from a Steam Replay.
It has 6 axes with text labels, drawn as a hexagonal grid; the filled polygon shows how much time was spent on each genre.
Read the 6 labels exactly as written, starting from the top axis and going clockwise.
For each axis estimate how far the polygon vertex sits along that axis as a fraction of the outermost hexagon (outer ring = 1.0, center = 0.0).
Reply with ONLY JSON: {"axes":[{"label":"...","value":0.0}, ...]} with exactly 6 entries.`;

export async function extractFromScreenshot(bytes: Buffer, mediaType: ImageType): Promise<AxisValue[]> {
	if (!process.env.ANTHROPIC_API_KEY) throw new Error('Screenshot reading is not configured on this server');
	const client = new Anthropic();
	const res = await client.messages.create({
		model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
		// Reading six labels needs no reasoning; with thinking on, the model used up a small limit before answering.
		max_tokens: 1500,
		thinking: { type: 'disabled' },
		messages: [
			{
				role: 'user',
				content: [
					{ type: 'image', source: { type: 'base64', media_type: mediaType, data: bytes.toString('base64') } },
					{ type: 'text', text: PROMPT }
				]
			}
		]
	});
	const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
	const json = text.match(/\{[\s\S]*\}/)?.[0];
	if (!json) throw new Error('Could not read a graph from that image');
	const parsed = Out.safeParse(JSON.parse(json));
	if (!parsed.success) throw new Error('Could not read a graph from that image');
	return parsed.data.axes;
}
