<script lang="ts">
  import { explain, send } from './api.ts';
  import ProductCard from './ProductCard.svelte';
  import type { Page } from './types.ts';

  let { page, query, field, variables }: { page: Page; query: string; field: string; variables: object } = $props();

  // Starts from what the server sent. Changing a filter makes a new Shelf.
  // svelte-ignore state_referenced_locally
  let { items, pageInfo } = $state(page);
  let loading = $state(false);
  let problem = $state('');

  async function more() {
    loading = true;
    problem = '';
    try {
      const { data } = await send<{ data: Record<string, Page> }>('POST', '/graphql', {
        query,
        variables: { ...variables, after: pageInfo.endCursor },
      });
      items.push(...data[field]!.items);
      pageInfo = data[field]!.pageInfo;
    } catch (error) {
      problem = explain(error);
    } finally {
      loading = false;
    }
  }
</script>

<ul class="shelf">
  {#each items as item, i (item.id)}<ProductCard {item} eager={i < 5} />{/each}
</ul>
{#if pageInfo.hasNextPage}
  <div class="more">
    <button class="button plain" onclick={more} disabled={loading}>{loading ? 'Loading' : 'Show more'}</button>
    {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
  </div>
{/if}

<style>
  .more { margin-top: 2.5rem; display: grid; justify-items: center; gap: 0.75rem; }
</style>
