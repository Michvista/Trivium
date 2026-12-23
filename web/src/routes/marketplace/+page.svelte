<script lang="ts">
  import { CATEGORIES, REGIONS } from '#lib/format.ts';
  import ProductCard from '#lib/ProductCard.svelte';
  import { PRODUCTS } from '#lib/queries.ts';
  import Shelf from '#lib/Shelf.svelte';

  let { data } = $props();
  let filters = $state<HTMLFormElement>();
  const title = $derived(data.q ? `Results for “${data.q}”` : data.chosen.category ? CATEGORIES[data.chosen.category] : 'Marketplace');
</script>

<svelte:head><title>{title} | Trivium</title></svelte:head>

<div class="wrap page">
  <h1>{title}</h1>
  <form class="search" role="search">
    <input name="q" type="search" value={data.q} placeholder="Search titles, tags and descriptions" aria-label="Search" />
    <button class="button">Search</button>
  </form>

  {#if data.results}
    <p class="count"><a href="/marketplace">Clear search</a></p>
    {#if data.results.length}
      <ul class="shelf">{#each data.results as item (item.id)}<ProductCard {item} />{/each}</ul>
    {:else}
      <div class="stack"><h2>Nothing matches that</h2><p>Try one word, or a simpler one. Accents don't matter: “efo” finds “ẹ̀fọ́”.</p></div>
    {/if}
  {:else if data.page}
    <form class="filters" data-sveltekit-keepfocus data-sveltekit-noscroll bind:this={filters} onchange={() => filters?.requestSubmit()}>
      <label class="field"><span>Kind</span>
        <select name="category" value={data.chosen.category}><option value="">Everything</option>{#each Object.entries(CATEGORIES) as [key, name] (key)}<option value={key}>{name}</option>{/each}</select></label>
      <label class="field"><span>Region</span>
        <select name="region" value={data.chosen.region}><option value="">Anywhere</option>{#each REGIONS as region (region)}<option>{region}</option>{/each}</select></label>
      <label class="field"><span>Price</span>
        <select name="max" value={data.chosen.max}><option value="">Any price</option><option value="2500">Up to ₦2,500</option><option value="5000">Up to ₦5,000</option><option value="10000">Up to ₦10,000</option></select></label>
      <label class="field"><span>Sort</span>
        <select name="sort" value={data.chosen.sort}><option value="NEWEST">Newest</option><option value="PRICE_LOW">Cheapest first</option><option value="PRICE_HIGH">Dearest first</option></select></label>
      <noscript><button class="button">Apply</button></noscript>
    </form>
    {#key data.variables}
      {#if data.page.items.length}
        <Shelf page={data.page} query={PRODUCTS} field="products" variables={data.variables} />
      {:else}
        <div class="stack"><h2>Nothing here yet</h2><p><a href="/marketplace">Clear the filters</a> to see everything.</p></div>
      {/if}
    {/key}
  {/if}
</div>

<style>
  .search { display: flex; gap: 0.6rem; max-width: 34rem; margin-block: 1.25rem 1.5rem; }
  .filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; margin-bottom: 2.25rem; max-width: 52rem; }
  .count { margin-bottom: 1.5rem; }
  @media (max-width: 520px) { .filters { grid-template-columns: 1fr 1fr; } }
</style>
