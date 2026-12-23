<script lang="ts">
  import { explain, send } from '#lib/api.ts';

  let { data } = $props();
  let code = $state('');
  let problem = $state('');
  async function link() {
    problem = '';
    try {
      ({ code } = await send<{ code: string }>('POST', '/auth/link-code'));
    } catch (error) {
      problem = explain(error);
    }
  }
</script>

<svelte:head><title>Account | Trivium</title></svelte:head>
<div class="wrap page parts">
  <div class="stack"><h1>{data.user.name}</h1><p class="soft">{data.user.email}</p></div>
  <section class="stack">
    <h2>Telegram</h2>
    {#if data.user.telegramLinked}
      <p>Linked. What you buy in Telegram and here is one library.</p>
    {:else if code}
      <p>Open Trivium in Telegram, go to Purchases, tap “I have a web account” and type this code. It works once, for 10 minutes.</p>
      <p class="code num">{code.slice(0, 4)} {code.slice(4)}</p>
    {:else}
      <p>Link your Telegram account to have one library for both.</p>
      <p><button class="button" onclick={link}>Get a code</button></p>
    {/if}
    {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
  </section>
  <section class="stack">
    <h2>Selling</h2>
    {#if data.user.role === 'CREATOR'}<p><a href="/dashboard">Go to your dashboard</a></p>{:else}<p>Made something people would pay for? <a href="/sell">Start selling</a>.</p>{/if}
  </section>
</div>

<style>
  .parts { display: grid; gap: 2.75rem; }
  .code { font-size: 2.2rem; font-weight: 700; letter-spacing: 0.06em; }
</style>
