<script lang="ts">
	import { radarPoint, radarPolygon, radarRing, type RadarAxis } from '#lib/radar.ts';

	let { axes, size = 320, showLabels = true }: { axes: RadarAxis[]; size?: number; showLabels?: boolean } = $props();

	// Extra horizontal room so long genre names ("Action Roguelike") are not clipped.
	const pad = $derived(showLabels ? size * 0.3 : 0);
	const cx = $derived(size / 2);
	const cy = $derived(size / 2);
	const r = $derived(size * (showLabels ? 0.3 : 0.42));
	const n = $derived(axes.length);
</script>

<svg viewBox="{-pad} 0 {size + 2 * pad} {size}" width={size + 2 * pad} height={size} role="img" aria-label="Spider graph" class="radar">
	{#each [1 / 3, 2 / 3, 1] as f}
		<polygon points={radarRing(n, f, r, cx, cy)} fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.5" />
	{/each}
	{#each axes as _, i}
		{@const p = radarPoint(i, n, 1, r, cx, cy)}
		<line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="rgba(255,255,255,.18)" />
	{/each}
	<polygon points={radarPolygon(axes.map((a) => a.value), r, cx, cy)} fill="rgba(215,185,240,.75)" stroke="#e6d3f5" stroke-width="1.5" />
	{#if showLabels}
		{#each axes as a, i}
			{@const p = radarPoint(i, n, 1.2, r, cx, cy)}
			<text x={p.x} y={p.y} fill="#e8efe5" font-size={size * 0.05} text-anchor={Math.abs(p.x - cx) < 4 ? 'middle' : p.x > cx ? 'start' : 'end'} dominant-baseline="middle">{a.label}</text>
		{/each}
	{/if}
</svg>

<style>
	.radar {
		max-width: 100%;
		height: auto;
	}
</style>
