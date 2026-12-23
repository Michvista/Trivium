<script lang="ts">
  import '../app.css';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { send } from '#lib/api.ts';

  let { children, data } = $props();
  const kitchen = $derived(page.url.pathname.startsWith('/recipes') || Boolean(page.data.kitchen));
  const here = (path: string) => (page.url.pathname.startsWith(path) ? 'page' : undefined);

  async function logout() {
    await send('POST', '/auth/logout');
    await invalidateAll();
  }
</script>

<svelte:head><meta name="theme-color" content={kitchen ? '#f6b02e' : '#25226b'} /></svelte:head>

<div class={['site', { kitchen }]}>
  <a class="skip" href="#main">Skip to content</a>
  <header>
    <div class="wrap bar">
      <a class="name" href="/">Trivium</a>
      <nav aria-label="Main">
        <a href="/marketplace" aria-current={here('/marketplace')}>Marketplace</a>
        <a href="/recipes" aria-current={here('/recipes')}>Recipes</a>
        {#if data.user}
          <a href="/library" aria-current={here('/library')}>Library</a>
          {#if data.user.role === 'CREATOR'}<a href="/dashboard" aria-current={here('/dashboard')}>Dashboard</a>{/if}
        {/if}
      </nav>
      <div class="who">
        {#if data.user}
          <a href="/account" aria-current={here('/account')}>{data.user.name.split(' ')[0]}</a>
          <button class="link" onclick={logout}>Log out</button>
        {:else}
          <a href="/login">Log in</a>
        {/if}
      </div>
    </div>
  </header>
  <main id="main">{@render children()}</main>
  <footer>
    <div class="wrap foot">
      <p>Trivium is a demo. Payments run in Bachs's sandbox, so no real money moves.</p>
      <a href="/sell">Sell on Trivium</a>
    </div>
  </footer>
</div>

<style>
  .site { min-height: 100dvh; display: grid; grid-template-rows: auto 1fr auto; color: var(--ink); background: var(--ground); }
  .skip { position: absolute; left: -999px; }
  .skip:focus { left: 1rem; top: 1rem; background: #fff; padding: 0.5rem 1rem; z-index: 2; }
  header { background: var(--brand); color: #fff; }
  .kitchen header { background: #f6b02e; color: #2b1509; }
  .bar { display: flex; align-items: center; gap: 0.25rem 2rem; min-height: 4rem; flex-wrap: wrap; padding-block: 0.6rem; }
  .name { font-family: var(--display); font-weight: 800; font-size: 1.5rem; letter-spacing: -0.03em; text-decoration: none; }
  nav, .who { display: flex; gap: 1.4rem; }
  .who { margin-left: auto; }
  header a:not(.name) { text-decoration: none; padding-block: 0.4rem; }
  header a:hover, header [aria-current] { text-decoration: underline !important; text-decoration-thickness: 2px !important; text-underline-offset: 0.35em !important; }
  header :focus-visible { outline-color: currentColor; }
  footer { border-top: 1px solid var(--line); padding-block: 1.75rem; color: var(--soft); font-size: 0.95rem; }
  .foot { display: flex; flex-wrap: wrap; gap: 0.75rem 2rem; justify-content: space-between; }
  @media (max-width: 640px) {
    nav { order: 3; width: 100%; justify-content: space-between; gap: 0.75rem; }
    .bar { gap: 0.1rem 1rem; }
  }
</style>
