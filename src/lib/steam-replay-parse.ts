/**
 * Pure parser for the HTML of https://store.steampowered.com/replay/<steamid64>/<year>.
 * The page embeds its data as escaped JSON (\" quotes) inside the SSR payload:
 *   "tag_stats":{"stats":[{"tag_id","tag_weight","tag_weight_pre_selection"}, ...]}  (top tags, ordered)
 *   a flat {"<tag_id>":"<name>", ...} object (react-query state) that maps ids to names.
 * Undocumented — keep this isolated and covered by the fixture test.
 */
export interface Axis {
	tagId: number;
	label: string;
	/** Raw `tag_weight` from Steam (used for ordering). */
	weight: number;
	/** Raw `tag_weight_pre_selection` (likely the fraction of playtime). */
	share: number;
}

export const AXIS_COUNT = 6;

export function parseReplayHtml(html: string, axisCount = AXIS_COUNT): Axis[] {
	const s = html.replaceAll('\\"', '"');

	const statsMatch = s.match(/"tag_stats":\{"stats":(\[.*?\])/s);
	if (!statsMatch) throw new Error('tag_stats not found (private replay, or page format changed)');
	const stats = JSON.parse(statsMatch[1]) as {
		tag_id: number;
		tag_weight: number;
		tag_weight_pre_selection: number;
	}[];

	const start = s.indexOf('{"9":"Strategy"');
	if (start < 0) throw new Error('tag name map not found (page format changed)');
	const names = JSON.parse(s.slice(start, s.indexOf('}', start) + 1)) as Record<string, string>;

	const axes = stats.slice(0, axisCount).map((t) => {
		const label = names[String(t.tag_id)];
		if (!label) throw new Error(`no name for tag ${t.tag_id}`);
		return {
			tagId: t.tag_id,
			label,
			weight: t.tag_weight,
			share: t.tag_weight_pre_selection
		};
	});
	if (axes.length < axisCount) throw new Error(`only ${axes.length} axes found`);
	return axes;
}

/** Display values in 0..1 (radius fraction). TODO: calibrate against Steam's own polygon. */
export function normalizeAxes(axes: Axis[]): number[] {
	const max = Math.max(...axes.map((a) => a.share));
	return axes.map((a) => (max > 0 ? a.share / max : 0));
}
