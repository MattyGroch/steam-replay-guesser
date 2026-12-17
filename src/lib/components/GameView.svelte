<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import ReplayCard from '#lib/components/ReplayCard.svelte';
	import RadarChart from '#lib/components/RadarChart.svelte';
	import { funFacts } from '#lib/fun-facts.ts';
	import { discordMarkdown, resultsSvg, svgToPng, type ShareData } from '#lib/share.ts';
	import type { PageData } from '../../routes/g/[code]/$types';

	let { data }: { data: Extract<PageData, { view: unknown }> } = $props();
	const v = $derived(data.view);
	const code = $derived(v.game.code);

	let msg = $state('');
	let err = $state('');
	let picks = $state<Record<string, number | ''>>({});
	let copied = $state('');
	let steamInput = $state('');
	let linking = $state(false);

	let addInput = $state('');
	let addBusy = $state(false);
	let addPending = $state<{ name: string; avatar: string | null; warning: string } | null>(null);
	let addMsg = $state('');

	/** "Add user": look someone up on Steam; warns first when their Replay isn't public. */
	async function addUser(confirmed = false) {
		addBusy = true;
		addMsg = '';
		const j = await api('import', 'POST', { input: addInput, confirm: confirmed });
		addBusy = false;
		if (!j) return;
		if (j.needsConfirm) {
			addPending = { name: j.name, avatar: j.avatar, warning: j.warning };
			return;
		}
		addPending = null;
		addInput = '';
		addMsg = j.hasGraph ? `Added ${j.name}. Their graph is in, and hidden until the game starts.` : `Added ${j.name}. They still need to bring a graph.`;
	}

	async function api(path: string, method = 'POST', body?: unknown) {
		err = '';
		const r = await fetch(`/api/games/${code}/${path}`, {
			method,
			headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
			body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined
		});
		const j = await r.json().catch(() => ({}));
		if (!r.ok) {
			err = j.error ?? 'Something went wrong';
			return null;
		}
		await refresh();
		return j;
	}
	const refresh = () => invalidate('app:game');

	// Live updates: server pings on any change, we re-fetch our own tailored view.
	$effect(() => {
		const es = new EventSource(`/api/games/${code}/events`);
		es.onmessage = () => void refresh();
		return () => es.close();
	});

	async function linkSteam(thenJoin = false) {
		linking = true;
		err = '';
		const r = await fetch('/api/me/steam', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ input: steamInput })
		});
		const j = await r.json().catch(() => ({}));
		linking = false;
		if (!r.ok) {
			err = j.error ?? 'Could not link that profile';
			return;
		}
		steamInput = '';
		if (thenJoin) await api('join'); // joining brings along my saved graph, or the card imports it
		else await refresh();
	}

	// Seed guess selections from the server (once per phase change / reload).
	$effect(() => {
		if (v.phase === 'guessing') picks = { ...v.myGuesses };
	});

	const joined = $derived(!!v.me);
	const missing = $derived(v.roster.filter((r) => r.status !== 'mapped'));
	const canStart = $derived(v.mappedCount >= 3);
	const inviteUrl = $derived(typeof location === 'undefined' ? '' : `${location.origin}/g/${code}`);

	async function deleteGame() {
		if (!confirm(`Delete "${v.game.title}" for everyone? This removes all graphs and guesses and can't be undone.`)) return;
		err = '';
		const r = await fetch(`/api/games/${code}`, { method: 'DELETE' });
		if (r.ok) await goto('/'); // don't refresh first: the game no longer exists
		else err = (await r.json().catch(() => ({}))).error ?? 'Could not delete the game';
	}

	async function startGame() {
		const warn = missing.length ? `\n\nNot mapped yet (they will be left out): ${missing.map((m) => m.name).join(', ')}` : '';
		if (!confirm(`Start the game with ${v.mappedCount} graphs? Submissions lock after this.${warn}`)) return;
		await api('start');
	}

	async function pick(label: string, val: string) {
		picks[label] = val === '' ? '' : Number(val);
		const clean = Object.fromEntries(Object.entries(picks).filter(([, x]) => x !== '')) as Record<string, number>;
		const j = await api('guesses', 'POST', { guesses: clean });
		if (j) msg = 'Saved ✓';
	}

	const taken = (label: string) => new Set(Object.entries(picks).filter(([l, x]) => l !== label && x !== '').map(([, x]) => x));

	const facts = $derived(v.phase === 'revealed' ? funFacts(v.graphs) : []);
	const share = $derived<ShareData | null>(
		v.phase === 'revealed'
			? {
					title: v.game.title,
					year: v.game.year,
					scores: v.scores,
					graphs: v.graphs.map((g) => ({ label: g.label, owner: g.owner, axes: g.axes, guesses: g.guesses }))
				}
			: null
	);

	async function copyText(text: string, what: string) {
		await navigator.clipboard.writeText(text);
		copied = what;
		setTimeout(() => (copied = ''), 2000);
	}
	async function copyImage() {
		if (!share) return;
		const blob = await svgToPng(resultsSvg(share));
		try {
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
			copied = 'image';
			setTimeout(() => (copied = ''), 2000);
		} catch {
			downloadImage(blob);
		}
	}
	function downloadImage(blob: Blob) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = `steam-replay-${code}.png`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
	async function saveImage() {
		if (share) downloadImage(await svgToPng(resultsSvg(share)));
	}
	const statusLabel = { joined: 'joined', received: 'screenshot received', mapped: 'graph mapped' } as const;
</script>

<div class="hero head">
	<div class="info">
		<h1>{v.game.title}</h1>
		<p class="muted">
			Steam Replay {v.game.year} · {v.game.phase === 'collecting' ? 'collecting graphs' : v.game.phase === 'guessing' ? 'guessing' : 'results'} · code <b>{v.game.code}</b>
		</p>
		<p><button class="ghost" type="button" onclick={() => copyText(inviteUrl, 'link')}>{copied === 'link' ? 'Copied ✓' : 'Copy invite link'}</button></p>
	</div>
	{#if v.isHost}
		<div class="host">
			{#if v.phase === 'collecting'}
				<button class="green" type="button" disabled={!canStart} onclick={startGame}>Start game ({v.mappedCount} graphs)</button>
			{/if}
			<button class="danger" type="button" onclick={deleteGame}>Delete game</button>
			{#if v.phase === 'collecting'}
				<p class="muted hint">
					{#if !canStart}Need at least 3 mapped graphs to start.{/if}
					{#if missing.length}{canStart ? '' : ' '}Not mapped yet: {missing.map((m) => m.name).join(', ')}{/if}
				</p>
			{/if}
		</div>
	{/if}
</div>

{#if err}<p class="err">{err}</p>{/if}

{#if v.phase === 'collecting'}
	<section class="card">
		<h2>Who's in ({v.roster.length}) · {v.mappedCount} graphs mapped</h2>
		<ul class="roster">
			{#each v.roster as m (m.id)}
				<li>
					{#if m.avatar}<img src={m.avatar} alt="" width="28" height="28" />{:else}<span class="ph"></span>{/if}
					<span class="name">{m.name}{m.isMe ? ' (you)' : ''}</span>
					<span class="chip {m.status}">{statusLabel[m.status]}</span>
					{#if m.canRemove}<button class="ghost" type="button" title="Remove" onclick={() => api(`members/${m.id}`, 'DELETE')}>✕</button>{/if}
				</li>
			{:else}
				<li class="muted">Nobody yet. Share the invite link!</li>
			{/each}
		</ul>
		<p class="muted">This updates live. Take as long as you need — nothing starts until the host presses Start.</p>
		<div class="add">
			<h3>Add user</h3>
			<form class="row" onsubmit={(e) => { e.preventDefault(); void addUser(); }}>
				<input type="text" class="grow" placeholder="Steam profile link, name or SteamID64" bind:value={addInput} oninput={() => (addPending = null)} />
				<button type="submit" disabled={addBusy || !addInput.trim()}>Look up</button>
			</form>
			{#if addPending}
				<div class="warn">
					<p>{#if addPending.avatar}<img src={addPending.avatar} alt="" width="28" height="28" />{/if} <b>{addPending.name}</b></p>
					<p>⚠ {addPending.warning}</p>
					<p class="row">
						<button type="button" onclick={() => addUser(true)} disabled={addBusy}>Add anyway</button>
						<button class="ghost" type="button" onclick={() => (addPending = null)}>Cancel</button>
					</p>
				</div>
			{/if}
			{#if addMsg}<p class="ok">{addMsg}</p>{/if}
		</div>
	</section>

	{#if !joined}
		<section class="card">
			<h2>Join this game</h2>
			{#if data.steamLinked}
				<button type="button" onclick={() => api('join')}>Join this game</button>
			{:else}
				<p>Link your Steam profile to join — we use it to pull in your graph.</p>
				<form class="row" onsubmit={(e) => { e.preventDefault(); void linkSteam(true); }}>
					<input type="text" size="42" placeholder="Your Steam profile link, name or SteamID64" bind:value={steamInput} />
					<button type="submit" disabled={linking || !steamInput.trim()}>{linking ? 'Linking…' : 'Link & join'}</button>
				</form>
				<p class="muted">Paste your profile URL (steamcommunity.com/id/…), your replay link, or your SteamID64.</p>
			{/if}
		</section>
	{:else}
		<section class="card">
			<h2>Your graph</h2>
			<ReplayCard
				year={v.game.year}
				steamId={data.steamId}
				graph={v.myEntry}
				canUpload={data.maxVision}
				onchange={refresh}
			/>
		</section>
	{/if}
{:else if v.phase === 'guessing'}
	<section class="card">
		<h2>Guess who's who</h2>
		<p class="muted">Match every graph to a player. Each player belongs to exactly one graph. Answers save automatically — come back any time.</p>
		{#if msg}<p class="ok">{msg}</p>{/if}
		{#if v.ownLabel}<p class="muted">Graph {v.ownLabel} is yours, so it's hidden from you — you only guess the others.</p>{/if}
		{#if !v.me}<p class="err">You're not in this game, so you can only watch.</p>{/if}
	</section>
	<div class="grid">
		{#each v.graphs as g (g.label)}
			<div class="hero">
				<h3>Graph {g.label}</h3>
				<RadarChart axes={g.axes} size={290} />
				{#if v.me}
					<select value={picks[g.label] ?? ''} onchange={(e) => pick(g.label, e.currentTarget.value)}>
						<option value="">Who is this?</option>
						{#each v.candidates.filter((c) => c.id !== v.me?.id) as c (c.id)}
							<option value={c.id} disabled={taken(g.label).has(c.id)}>{c.name}</option>
						{/each}
					</select>
				{/if}
			</div>
		{/each}
	</div>
	<section class="card">
		<h2>Who has finished</h2>
		<ul class="roster">
			{#each v.progress as p}<li><span class="name">{p.name}</span><span class="chip {p.done ? 'mapped' : 'joined'}">{p.done ? 'done' : 'guessing'}</span></li>{/each}
		</ul>
		{#if v.isHost}<p><button class="green" type="button" onclick={() => confirm('Reveal the results now?') && api('reveal')}>Reveal results</button></p>{/if}
	</section>
{:else}
	<section class="card">
		<h2>Scoreboard</h2>
		<ol class="scores">
			{#each v.scores as s}<li><span class="name">{s.name}</span><b>{s.correct}/{s.possible}</b></li>{/each}
		</ol>
		<div class="row">
			<button type="button" onclick={() => share && copyText(discordMarkdown(share), 'text')}>{copied === 'text' ? 'Copied ✓' : 'Copy for Discord'}</button>
			<button class="ghost" type="button" onclick={copyImage}>{copied === 'image' ? 'Copied ✓' : 'Copy results image'}</button>
			<button class="ghost" type="button" onclick={saveImage}>Download image</button>
		</div>
	</section>
	{#if facts.length}
		<section class="card">
			<h2>Fun facts</h2>
			<ul class="facts">
				{#each facts as f}<li><span class="ico">{f.icon}</span><span><b>{f.title}</b><br />{f.text}</span></li>{/each}
			</ul>
		</section>
	{/if}
	<div class="grid">
		{#each v.graphs as g (g.label)}
			<div class="hero">
				<h3>{g.label} = {g.owner}</h3>
				<RadarChart axes={g.axes} size={290} />
				<p class="muted">
					{g.guesses.filter((x) => x.correct).length}/{g.guesses.length} guessed it
					{#each g.guesses.filter((x) => !x.correct) as w}<br />{w.guesser} thought {w.guessed}{/each}
				</p>
			</div>
		{/each}
	</div>
{/if}

<style>
	.facts {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 0.8rem 1.2rem;
	}
	.facts li {
		display: flex;
		gap: 0.7rem;
	}
	.facts .ico {
		font-size: 1.6rem;
		line-height: 1.2;
	}
	.add {
		border-top: 1px solid var(--line);
		margin-top: 1rem;
		padding-top: 0.6rem;
	}
	.add h3 {
		margin: 0 0 0.5rem;
	}
	.warn {
		background: rgba(138, 109, 28, 0.25);
		border-left: 3px solid #e0b020;
		padding: 0.4rem 0.8rem;
		margin: 0.6rem 0;
		border-radius: 2px;
	}
	.warn p {
		margin: 0.3rem 0;
	}
	.grow {
		flex: 1 1 14rem;
		min-width: 0;
	}
	.head {
		display: flex;
		gap: 1rem;
		justify-content: space-between;
		align-items: flex-start;
		flex-wrap: wrap;
	}
	.head .info p {
		margin: 0.2rem 0;
	}
	.head .info p:last-child {
		margin-top: 0.8rem;
	}
	.host {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.5rem;
		max-width: 22rem;
	}
	.host button {
		min-width: 11rem;
	}
	.host .hint {
		margin: 0;
		text-align: right;
	}
	.roster {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
	}
	.roster li {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		padding: 0.3rem 0;
		border-bottom: 1px solid var(--line);
	}
	.name {
		flex: 1;
		color: var(--text-title);
	}
	img,
	.ph {
		width: 28px;
		height: 28px;
		border-radius: 2px;
		background: var(--dull-7);
	}
	.chip {
		font-size: 0.75rem;
		padding: 0.1rem 0.55rem;
		border-radius: 2px;
		background: var(--dull-8);
	}
	.chip.mapped {
		background: var(--green-ok-bg);
		color: #d2e885;
	}
	.chip.received {
		background: #6b5a1a;
		color: #ffe28a;
	}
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
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
		gap: 1rem;
	}
	.grid .hero {
		margin: 0;
		text-align: center;
	}
	.mine {
		display: inline-block;
	}
	.scores {
		padding-left: 1.4rem;
	}
	.scores li {
		padding: 0.2rem 0;
	}
	.scores li :global(.name) {
		margin-right: 1rem;
	}
</style>
