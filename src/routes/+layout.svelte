<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Steam Replay Guesser</title>
</svelte:head>

<header>
	<a href="/" class="brand">Replay Guesser</a>
	<span class="sp"></span>
	{#if data.user}
		<span class="who">{data.user.name}</span>
		<form method="POST" action="/auth/logout"><button class="ghost" type="submit">Log out</button></form>
	{/if}
</header>
<main>{@render children()}</main>

<style>
	header {
		display: flex;
		gap: 0.8rem;
		align-items: center;
		padding: 0.7rem 1.2rem;
		background: var(--header-bg);
		box-shadow: 0 0 12px rgba(0, 0, 0, 0.6);
	}
	.brand {
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-title);
	}
	.sp {
		flex: 1;
	}
	.who {
		color: var(--dull-12);
	}
	main {
		max-width: 1100px;
		margin: 0 auto;
		padding: 1rem 1.2rem 4rem;
	}
</style>
