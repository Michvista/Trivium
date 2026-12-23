<script lang="ts">
  import { DIETS, MEALS } from '#lib/format.ts';
  import { PACKS } from '#lib/queries.ts';
  import Shelf from '#lib/Shelf.svelte';

  let { data } = $props();
  let filters = $state<HTMLFormElement>();
  const { chosen } = $derived(data);
  const heading = $derived(chosen.cuisine ? (chosen.cuisine === 'Other' ? 'More kitchens' : `${chosen.cuisine} cooking`) : 'Every pack');

  function to(cuisine: string) {
    const params = new URLSearchParams(Object.entries({ cuisine, meal: chosen.meal, diet: chosen.diet }).filter(([, value]) => value));
    return `/recipes${params.size ? `?${params}` : ''}`;
  }
</script>

<svelte:head>
  <title>{chosen.cuisine ? `${heading} | ` : ''}Recipes | Trivium</title>
  <meta name="description" content="Recipe packs from African home cooks. Every pack has one full recipe you can cook for free." />
</svelte:head>

<section class="table-top">
  <div class="wrap">
    <h1>Whose kitchen are you eating in tonight?</h1>
    <p>Recipe packs from people who cook this food at home. Every pack has one full recipe you can cook for free.</p>
    <nav aria-label="Cuisines">
      {#each data.cuisines as cuisine (cuisine.name)}
        <a href={to(chosen.cuisine === cuisine.name ? '' : cuisine.name)} aria-current={chosen.cuisine === cuisine.name ? 'true' : undefined} data-sveltekit-noscroll>
          {cuisine.name}<small>{cuisine.packs}</small>
        </a>
      {/each}
    </nav>
  </div>
</section>

<div class="wrap page">
  <div class="head">
    <h2>{heading}</h2>
    <form bind:this={filters} onchange={() => filters?.requestSubmit()} data-sveltekit-keepfocus data-sveltekit-noscroll>
      {#if chosen.cuisine}<input type="hidden" name="cuisine" value={chosen.cuisine} />{/if}
      <select name="meal" value={chosen.meal} aria-label="Meal"><option value="">Any meal</option>{#each MEALS as meal (meal)}<option>{meal}</option>{/each}</select>
      <select name="diet" value={chosen.diet} aria-label="Diet"><option value="">Any diet</option>{#each DIETS as diet (diet)}<option>{diet}</option>{/each}</select>
      <noscript><button class="button">Apply</button></noscript>
    </form>
  </div>
  {#key data.variables}
    {#if data.page.items.length}
      <Shelf page={data.page} query={PACKS} field="recipePacks" variables={data.variables} />
    {:else}
      <div class="stack"><p>No pack fits all of that yet.</p><p><a href="/recipes">Start again</a></p></div>
    {/if}
  {/key}
</div>

<style>
  .table-top { background: #f6b02e; padding-block: clamp(2rem, 5vw, 4rem) 0; }
  .table-top p { margin-block: 1rem 2rem; font-size: 1.1rem; }
  h1 { max-width: 16ch; }
  .table-top nav { display: grid; grid-template-columns: repeat(5, 1fr); border-top: 2px solid #2b1509; margin-inline: 0; }
  .table-top nav a {
    display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; padding: 0.9rem 0.75rem; text-decoration: none;
    font-family: var(--display); font-weight: 650; font-size: 1.25rem; border-bottom: 2px solid #2b1509;
  }
  .table-top small { font: 600 0.85rem 'Bricolage Grotesque Variable', sans-serif; }
  .table-top nav a:hover { background: #fbc65b; }
  .table-top [aria-current] { background: #a92a12 !important; color: #fff; }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: end; gap: 1rem; margin-bottom: 1.75rem; }
  form { display: flex; gap: 0.6rem; }
  form select { width: auto; }
  @media (max-width: 860px) { .table-top nav { grid-template-columns: 1fr 1fr; } }
</style>
