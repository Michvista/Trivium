<script lang="ts">
  import { goto } from '$app/navigation';
  import { explain, send } from './api.ts';

  let { mode, next }: { mode: 'login' | 'register'; next: string } = $props();
  const isNew = $derived(mode === 'register');
  let busy = $state(false);
  let problem = $state('');

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    problem = '';
    try {
      await send('POST', `/auth/${mode}`, Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)));
      await goto(next, { invalidateAll: true });
    } catch (error) {
      problem = explain(error);
      busy = false;
    }
  }
</script>

<div class="wrap page">
  <form class="stack" method="post" onsubmit={submit}>
    <h1>{isNew ? 'Make an account' : 'Log in'}</h1>
    {#if isNew}<label class="field"><span>Name</span><input name="name" autocomplete="name" required maxlength="80" /></label>{/if}
    <label class="field"><span>Email</span><input name="email" type="email" autocomplete="email" required /></label>
    <label class="field"><span>Password</span><input name="password" type="password" autocomplete={isNew ? 'new-password' : 'current-password'} required minlength={isNew ? 10 : undefined} />
      {#if isNew}<small>At least 10 characters.</small>{/if}</label>
    {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
    <button class="button" disabled={busy}>{isNew ? 'Make my account' : 'Log in'}</button>
    {#if isNew}
      <p>Already have one? <a href="/login?next={encodeURIComponent(next)}">Log in</a></p>
    {:else}
      <p>New here? <a href="/register?next={encodeURIComponent(next)}">Make an account</a></p>
    {/if}
  </form>
</div>

<style>
  form { max-width: 24rem; }
</style>
