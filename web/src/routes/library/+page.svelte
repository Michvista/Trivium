<script lang="ts">
  import { download, explain } from '#lib/api.ts';
  import { day, size } from '#lib/format.ts';

  let { data } = $props();
  let problem = $state<{ id: string; text: string } | null>(null);
  async function open(id: string) {
    problem = null;
    await download(id).catch((error) => (problem = { id, text: explain(error) }));
  }
</script>

<svelte:head><title>Library | Trivium</title></svelte:head>
<div class="wrap page">
  <h1>Library</h1>
  {#if data.items.length}
    <ul>
      {#each data.items as item (item.productId)}
        <li>
          <img src={item.coverUrl} alt="" width="400" height="500" loading="lazy" />
          <div>
            <h3>{item.title}</h3>
            <p class="soft small">By {item.creator}. Bought {day(item.boughtAt)}.</p>
            {#if item.file}<p class="soft small">{item.file.filename}, {size(item.file.sizeBytes)}</p>{/if}
            {#if problem?.id === item.productId}<p class="bad" role="alert">{problem.text}</p>{/if}
          </div>
          <button class="button" onclick={() => open(item.productId)} disabled={!item.file}>Download</button>
        </li>
      {/each}
    </ul>
  {:else}
    <div class="stack empty">
      <p>What you buy is kept here, ready to download again whenever you need it.</p>
      <p><a class="button" href="/marketplace">Find something</a></p>
      {#if !data.user?.telegramLinked}<p class="soft">Bought something in Telegram? <a href="/account">Link your Telegram account</a> and it moves here.</p>{/if}
    </div>
  {/if}
</div>

<style>
  ul { list-style: none; margin: 1.5rem 0 0; padding: 0; }
  li { display: grid; grid-template-columns: 72px 1fr auto; gap: 1.25rem; align-items: center; padding-block: 1.1rem; border-top: 1px solid var(--line); }
  img { width: 72px; height: 90px; object-fit: cover; }
  .empty { margin-top: 1.5rem; }
  @media (max-width: 560px) { li { grid-template-columns: 60px 1fr; } img { width: 60px; height: 75px; } li .button { grid-column: 1 / -1; } }
</style>
