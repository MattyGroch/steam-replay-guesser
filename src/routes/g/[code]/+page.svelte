<script lang="ts">
	import GameView from '#lib/components/GameView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const phaseText = { collecting: 'Players are still adding their graphs.', guessing: 'The game is underway.', done: 'The results are in.' } as Record<string, string>;
</script>

{#if data.preview}
	{@const p = data.preview}
	<section class="card">
		<h1>{p.title}</h1>
		<p class="muted">Steam Replay {p.year} guessing game · {p.players} {p.players === 1 ? 'player' : 'players'} so far</p>
		<p>{phaseText[p.phase] ?? ''}</p>
		<p>Everyone's Steam Replay spider graph goes in a pot, then you guess whose is whose.</p>
		<hr />
		<p><strong>You need to be logged in to view this game.</strong></p>
		{#if p.loginUrl}
			<p><a href={p.loginUrl}><button type="button">Log in with Discord</button></a></p>
			<p class="muted">
				We only ask Discord for your username and avatar, so we can show who's who. We never post anything, and we never see your password.
			</p>
		{:else}
			<p class="muted">Discord login is not configured on this server.</p>
		{/if}
	</section>
{:else if data.view}
	<GameView {data} />
{/if}
