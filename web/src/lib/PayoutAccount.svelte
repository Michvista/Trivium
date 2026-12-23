<script lang="ts">
  import { explain, send } from './api.ts';
  import type { CreatorProfile } from './types.ts';

  let { current }: { current: string | null } = $props();
  // svelte-ignore state_referenced_locally
  let label = $state(current);
  let editing = $state(false);
  let banks = $state<{ name: string; code: string }[]>([]);
  let busy = $state(false);
  let problem = $state('');

  async function edit() {
    problem = '';
    try {
      banks = await send('GET', '/creators/banks');
      editing = true;
    } catch (error) {
      problem = explain(error);
    }
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    problem = '';
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement));
      ({ payoutAccount: label } = await send<CreatorProfile>('PUT', '/creators/me/payout-account', body));
      editing = false;
    } catch (error) {
      problem = explain(error);
    } finally {
      busy = false;
    }
  }
</script>

{#if editing}
  <form class="stack" onsubmit={save}>
    <label class="field"><span>Bank</span><select name="bankCode" required><option value="">Pick your bank</option>{#each banks as bank (bank.code)}<option value={bank.code}>{bank.name}</option>{/each}</select></label>
    <label class="field"><span>Account number</span><input name="accountNumber" inputmode="numeric" pattern={'\\d{10}'} maxlength="10" required /><small>10 digits. It goes to Bachs, and we keep only the last four.</small></label>
    <button class="button" disabled={busy}>Save account</button>
  </form>
{:else if label}
  <p>Paid to {label}. <button class="link" onclick={edit}>Change</button></p>
{:else}
  <p>Add a bank account to get paid. <button class="link" onclick={edit}>Add account</button></p>
{/if}
{#if problem}<p class="bad" role="alert">{problem}</p>{/if}

<style>
  form { max-width: 24rem; }
</style>
