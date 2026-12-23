<script lang="ts">
  import ProductCard from '#lib/ProductCard.svelte';
  let { data } = $props();
</script>

<svelte:head><title>{data.creator.displayName} | Trivium</title></svelte:head>
<div class="wrap page">
  <div class="stack intro"><h1>{data.creator.displayName}</h1><p class="soft">{data.creator.bio}</p></div>
  {#if data.items.length}
    <ul class="shelf">{#each data.items as item (item.id)}<ProductCard {item} />{/each}</ul>
  {:else}
    <p>Nothing on sale right now.</p>
  {/if}
</div>

<style>
  .intro { margin-bottom: 2.5rem; }
</style>
