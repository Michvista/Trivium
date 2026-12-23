<script lang="ts">
  import { goto } from '$app/navigation';
  import { explain, send } from '#lib/api.ts';

  let { data } = $props();
  let problem = $state('');
  async function start(event: SubmitEvent) {
    event.preventDefault();
    problem = '';
    try {
      await send('POST', '/creators', Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)));
      await goto('/dashboard', { invalidateAll: true });
    } catch (error) {
      problem = explain(error);
    }
  }
</script>

<svelte:head><title>Sell on Trivium</title></svelte:head>
<div class="wrap page sell">
  <div class="stack">
    <h1>Sell what you know</h1>
    <p>Upload a PDF, EPUB or ZIP, set a price, and publish. People pay by card, bank transfer or Telegram Stars.</p>
    <p>You keep 90% of every sale. We hold it for 7 days in case of a refund, then send it to your bank account. The smallest payout is ₦1,000.</p>
  </div>
  {#if data.user?.role === 'CREATOR'}
    <p><a class="button" href="/dashboard">Go to your dashboard</a></p>
  {:else if data.user}
    <form class="stack" onsubmit={start}>
      <label class="field"><span>Name on your shop</span><input name="displayName" required minlength="2" maxlength="60" value={data.user.name} /></label>
      <label class="field"><span>About you</span><textarea name="bio" maxlength="500"></textarea><small>One or two sentences. Buyers see this.</small></label>
      {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
      <button class="button">Open my shop</button>
    </form>
  {:else}
    <p><a class="button" href="/register?next=/sell">Make an account to start</a></p>
  {/if}
</div>

<style>
  .sell { display: grid; gap: 2.5rem; }
  form { max-width: 28rem; }
</style>
