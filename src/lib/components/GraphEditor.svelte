<script lang="ts">
	import RadarChart from './RadarChart.svelte';
	import type { RadarAxis } from '#lib/radar.ts';

	let { axes = $bindable() }: { axes: RadarAxis[] } = $props();
</script>

<div class="editor">
	<RadarChart {axes} size={300} />
	<div class="sliders">
		{#each axes as a, i}
			<label>
				<input class="lbl" type="text" maxlength="40" bind:value={axes[i].label} aria-label="Axis {i + 1} name" />
				<input type="range" min="0" max="1" step="0.01" bind:value={axes[i].value} aria-label="{a.label} value" />
			</label>
		{/each}
	</div>
</div>

<style>
	.editor {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}
	.sliders {
		display: grid;
		gap: 0.4rem;
		min-width: 220px;
		flex: 1;
	}
	label {
		display: grid;
		grid-template-columns: 9rem 1fr;
		gap: 0.6rem;
		align-items: center;
	}
	.lbl {
		width: 100%;
	}
</style>
