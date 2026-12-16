<script lang="ts">
	import GraphEditor from './GraphEditor.svelte';
	import RadarChart from './RadarChart.svelte';
	import type { RadarAxis } from '#lib/radar.ts';

	interface Graph {
		axes: RadarAxis[];
		status: 'received' | 'mapped';
		source?: string;
	}
	let {
		year,
		steamId,
		graph,
		canUpload,
		auto = true,
		onchange
	}: {
		year: number;
		steamId: string | null;
		graph: Graph | null;
		canUpload: boolean;
		/** Look it up automatically when nothing is saved yet (off when you picked an older year yourself). */
		auto?: boolean;
		onchange: () => void | Promise<void>;
	} = $props();

	let busy = $state(false);
	let msg = $state('');
	let err = $state('');
	let notPublic = $state(false);
	let draft = $state<RadarAxis[] | null>(null);
	let autoTried = false;

	const replayUrl = $derived(steamId ? `https://store.steampowered.com/replay/${steamId}/${year}` : '');
	const mapped = $derived(graph?.status === 'mapped');
	const showPrompt = $derived(notPublic && !mapped);

	async function call(path: string, init: RequestInit) {
		err = '';
		const r = await fetch(path, init);
		const j = await r.json().catch(() => ({}));
		if (!r.ok) {
			if (j.code === 'replay_private') notPublic = true; // gets its own prompt below
			else err = j.error ?? 'Something went wrong';
			return null;
		}
		notPublic = false;
		await onchange();
		return j;
	}

	async function importFromSteam(refresh: boolean) {
		busy = true;
		msg = 'Checking Steam…';
		await call('/api/me/replay', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ year, refresh })
		});
		busy = false;
		msg = '';
	}

	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		if (!f) return;
		busy = true;
		msg = 'Reading your screenshot…';
		const fd = new FormData();
		fd.set('image', f);
		fd.set('year', String(year));
		await call('/api/me/replay/extract', { method: 'POST', body: fd });
		busy = false;
		msg = '';
		input.value = '';
	}

	async function confirm() {
		busy = true;
		await call('/api/me/replay/confirm', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ year, axes: draft })
		});
		busy = false;
	}

	// A screenshot reading needs a human check before it counts.
	$effect(() => {
		if (graph?.status === 'received') {
			if (!draft) draft = graph.axes.map((a) => ({ ...a }));
		} else draft = null;
	});

	// Linked but nothing saved yet: look it up automatically, once per visit (cache first, so it's cheap).
	$effect(() => {
		if (auto && steamId && !graph && !autoTried) {
			autoTried = true;
			void importFromSteam(false);
		}
	});
</script>

{#if !steamId}
	<p class="muted">Link your Steam profile first so we can look up your {year} Replay.</p>
{:else}
	{#if showPrompt}
		<div class="callout">
			<h3>Your {year} Steam Replay isn't shared publicly</h3>
			<p>
				We can only read Replays set to <b>Public</b> (a "Friends only" Replay needs a Steam login, which we don't have).
				Open <a href={replayUrl} target="_blank" rel="noreferrer">your {year} Replay</a>, use the visibility selector at the
				top of the page to set it to Public, then retry. Or upload a screenshot of your spider graph instead.
			</p>
		</div>
	{/if}

	{#if graph?.status === 'received' && draft}
		<p>We read your screenshot — check it, fix anything that's off, then confirm.</p>
		<GraphEditor bind:axes={draft} />
		<p><button type="button" disabled={busy} onclick={confirm}>Confirm my graph</button></p>
	{:else if graph && mapped}
		<div class="hero mine"><RadarChart axes={graph.axes} size={240} /></div>
		<p class="ok">
			✓ Your {year} graph is logged{graph.source === 'steam_import' ? ' (imported from Steam)' : graph.source === 'screenshot' ? ' (from your screenshot)' : ''}.
			Only you can see it until a game starts.
		</p>
	{/if}

	<div class="row">
		<button type="button" class={showPrompt ? '' : mapped ? 'ghost' : ''} disabled={busy} onclick={() => importFromSteam(true)}>
			{showPrompt ? 'I made it public — retry' : mapped ? 'Re-import from Steam' : 'Import from Steam'}
		</button>
		{#if canUpload}
			<label class="file">
				{mapped ? 'Replace with a screenshot' : 'Upload a screenshot'}
				<input type="file" accept="image/png,image/jpeg,image/webp" onchange={upload} disabled={busy} hidden />
			</label>
		{:else if showPrompt}
			<span class="muted">Screenshot upload isn't enabled on this server.</span>
		{/if}
	</div>
	{#if msg}<p class="muted">{msg}</p>{/if}
	{#if err}<p class="err">{err}</p>{/if}
{/if}

<style>
	.row {
		display: flex;
		gap: 0.6rem;
		flex-wrap: wrap;
		align-items: center;
		margin: 0.6rem 0;
	}
	.file {
		background: rgba(103, 193, 245, 0.1);
		color: var(--blue-11);
		padding: 0.45rem 1rem;
		border-radius: 2px;
		font-weight: 600;
		cursor: pointer;
	}
	.mine {
		display: block;
		text-align: center;
		padding: 0.6rem 0.4rem;
	}
	.callout {
		border-left: 3px solid #e0b43a;
		background: rgba(224, 180, 58, 0.1);
		padding: 0.7rem 1rem;
		margin-bottom: 0.8rem;
	}
	.callout h3 {
		color: #ffe28a;
	}
</style>
