<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import ReplayCard from '#lib/components/ReplayCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let title = $state('');
	let chosenYear = $state<number | null>(null);
	let pickedYear = $state<number | null>(null); // the year shown in the Replay box (defaults to the newest)
	let userPicked = $state(false);
	const year = $derived(chosenYear ?? data.latestYear!); // new-game year: newest with a Replay by default
	const shownYear = $derived(pickedYear ?? data.latestYear!);
	const graphOf = (y: number) => data.graphs?.[y] ?? null;
	const yearState = (y: number) => (graphOf(y)?.status === 'mapped' ? 'on' : graphOf(y) ? 'draft' : 'off');
	let steamInput = $state('');
	let steamMsg = $state('');
	let busy = $state(false);

	async function create() {
		busy = true;
		const r = await fetch('/api/games', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ title, year })
		});
		const j = await r.json();
		busy = false;
		if (r.ok) await goto(`/g/${j.code}`);
	}

	async function saveSteam() {
		steamMsg = '';
		const r = await fetch('/api/me/steam', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ input: steamInput })
		});
		const j = await r.json();
		steamMsg = r.ok ? `Linked ✓` : j.error;
		if (r.ok) {
			steamInput = '';
			await invalidateAll();
		}
	}
</script>

{#if !data.user}
	<section class="card">
		<h1>Who's who?</h1>
		<p>Everyone's Steam Replay spider graph goes in a pot. Guess whose is whose.</p>
		{#if data.discord}
			<p><a href="/auth/discord/login"><button type="button">Log in with Discord</button></a></p>
		{:else}
			<p class="muted">Discord login is not configured on this server.</p>
		{/if}
		{#if data.devLogin}
			<p class="muted">Dev login: <a href="/auth/dev?name=Alice">Alice</a> · <a href="/auth/dev?name=Bob">Bob</a> · <a href="/auth/dev?name=Cara">Cara</a> · <a href="/auth/dev?name=Dan">Dan</a></p>
		{/if}
	</section>
{:else}
	<div class="split">
		<!-- left third: who you are on Steam + your Replay status/graph -->
		<aside>
			<section class="card">
				<h2>Your Steam profile</h2>
				{#if data.user.steamId}
					<p class="linked">
						{#if data.user.steamAvatar}<img src={data.user.steamAvatar} alt="" width="40" height="40" />{/if}
						<span>
							<b class="ok">{data.user.steamName ?? 'Steam profile'}</b><br />
							<a class="muted" href="https://steamcommunity.com/profiles/{data.user.steamId}" target="_blank" rel="noreferrer">View on Steam ↗</a>
						</span>
					</p>
				{:else}
					<p class="muted">Link it to import your own graph automatically. Your Replay needs to be public for that, or you can upload a screenshot.</p>
				{/if}
				<form class="link" onsubmit={(e) => { e.preventDefault(); void saveSteam(); }}>
					<input type="text" placeholder="steamcommunity.com/id/you, a replay link, or a SteamID64" bind:value={steamInput} />
					<button type="submit" disabled={!steamInput.trim()}>{data.user.steamId ? 'Change' : 'Link'}</button>
				</form>
				{#if steamMsg}<p class={steamMsg.startsWith('Linked') ? 'ok' : 'err'}>{steamMsg}</p>{/if}
			</section>

			{#if data.user.steamId}
				<section class="card">
					<h2>Your {shownYear} Replay</h2>
					{#key shownYear}
						<ReplayCard
							year={shownYear}
							steamId={data.steamId ?? null}
							graph={graphOf(shownYear)}
							canUpload={data.canUpload ?? false}
							auto={!userPicked}
							onchange={invalidateAll}
						/>
					{/key}
					<hr />
					<div class="years" role="group" aria-label="Replay year">
						{#each data.years! as y}
							<button
								type="button"
								class="yr {yearState(y)}"
								class:sel={y === shownYear}
								aria-pressed={y === shownYear}
								title={yearState(y) === 'on' ? `${y}: on file` : yearState(y) === 'draft' ? `${y}: uploaded, needs your confirmation` : `${y}: nothing on file yet`}
								onclick={() => { pickedYear = y; userPicked = true; }}
							>{y}</button>
						{/each}
					</div>
					<p class="muted legend"><span class="dot on"></span> on file <span class="dot off"></span> missing</p>
				</section>
			{/if}
		</aside>

		<!-- right two thirds: games -->
		<div class="games">
			<section class="card">
				<h2>New game</h2>
				<form class="row" onsubmit={(e) => { e.preventDefault(); void create(); }}>
					<input type="text" class="grow" placeholder="Name (e.g. Friday crew)" maxlength="80" bind:value={title} />
					<select value={year} onchange={(e) => (chosenYear = Number(e.currentTarget.value))} aria-label="Replay year">
						{#each data.years! as y}<option value={y}>{y} Replay</option>{/each}
					</select>
					<button type="submit" disabled={busy}>Create</button>
				</form>
			</section>

			<section class="card">
				<h2>Your games</h2>
				{#each data.games as g}
					<a class="game" href="/g/{g.code}">
						<span class="gtitle">{g.title} <span class="role" class:host={g.is_host}>{g.is_host ? "Host" : "Player"}</span></span>
						<span class="gmeta">
							{g.year} Replay · {g.phase === 'collecting' ? 'collecting graphs' : g.phase === 'guessing' ? 'guessing' : 'results'}
						</span>
						<span class="gcount">
							<b>{g.players}</b> {g.players === 1 ? 'player' : 'players'}
							{#if g.phase === 'collecting'}· <b>{g.graphs}</b> {g.graphs === 1 ? 'graph' : 'graphs'} in{/if}
						</span>
					</a>
				{:else}
					<p class="muted">Nothing yet — create one, or open a link a friend sent you.</p>
				{/each}
			</section>
		</div>
	</div>
{/if}

<style>
	.game {
		display: grid;
		grid-template-columns: 1fr auto;
		grid-template-areas: 'title count' 'meta count';
		gap: 0.15rem 1rem;
		align-items: center;
		padding: 0.9rem 1rem;
		margin: 0.5rem 0;
		background: var(--dull-9, rgba(255, 255, 255, 0.04));
		border-radius: 3px;
		border-left: 3px solid var(--blue-8, #1a9fff);
		text-decoration: none;
	}
	.game:hover {
		background: rgba(103, 193, 245, 0.12);
	}
	.gtitle {
		grid-area: title;
		font-size: 1.15rem;
		font-weight: 600;
		color: var(--text-title);
	}
	.role {
		font-size: 0.7rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		vertical-align: middle;
		margin-left: 0.4rem;
		padding: 0.1rem 0.5rem;
		border-radius: 2px;
		background: var(--dull-8, #3d4450);
		color: var(--text-body, #acb2b8);
	}
	.role.host {
		background: var(--green-ok-bg, #4c6b22);
		color: #d2e885;
	}
	.gmeta {
		grid-area: meta;
		color: var(--text-muted, #9a9fa5);
		font-size: 0.9rem;
	}
	.gcount {
		grid-area: count;
		text-align: right;
		color: var(--text-body, #acb2b8);
	}
	.gcount b {
		color: var(--text-title);
		font-size: 1.1rem;
	}
	.split {
		display: grid;
		grid-template-columns: 1fr 2fr;
		gap: 1.2rem;
		align-items: start;
	}
	.split > aside,
	.games {
		min-width: 0; /* let long names/URLs shrink instead of stretching the column */
	}
	@media (max-width: 800px) {
		.split {
			grid-template-columns: 1fr;
		}
	}
	hr {
		border: 0;
		border-top: 1px solid var(--line);
		margin: 1rem 0 0.8rem;
	}
	.years {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.yr {
		min-width: 4.2rem;
		border: 2px solid transparent;
	}
	.yr.on {
		background: var(--btn-green);
		color: #fff;
	}
	.yr.off {
		background: var(--dull-8);
		color: var(--dull-12);
	}
	.yr.draft {
		background: #8a6d1c;
		color: #fff;
	}
	.yr.sel {
		border-color: var(--blue-8);
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0.6rem 0 0;
		font-size: 0.8rem;
	}
	.dot {
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 2px;
		display: inline-block;
	}
	.dot.on {
		background: #75b022;
	}
	.dot.off {
		background: var(--dull-8);
		margin-left: 0.6rem;
	}
	.linked {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		margin: 0.2rem 0 0.8rem;
	}
	.linked img {
		border-radius: 2px;
	}
	.link {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.link input {
		flex: 1 1 12rem;
		min-width: 0;
	}
	.row {
		display: flex;
		gap: 0.6rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.grow {
		flex: 1 1 14rem;
		min-width: 0;
	}
</style>
