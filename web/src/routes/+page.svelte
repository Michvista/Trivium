<script lang="ts">
  import { CATEGORIES } from '#lib/format.ts';
  import ProductCard from '#lib/ProductCard.svelte';

  let { data } = $props();
  const shelves = Object.entries(CATEGORIES).filter(([key]) => !['RECIPE_PACK', 'OTHER'].includes(key));
</script>

<svelte:head>
  <title>Trivium: digital things made by African creators</title>
  <meta name="description" content="Ebooks, templates, courses, presets and recipe packs made by African creators. Pay in naira and download straight away." />
</svelte:head>

<section class="hero">
  <div class="wrap">
    <h1>Books, templates, courses and recipes from African creators</h1>
    <p>Pay in naira on the web, or with Stars in Telegram. It's in your library a moment later.</p>
    <form action="/marketplace" role="search">
      <input name="q" type="search" placeholder="Try “lightroom” or “efo”" aria-label="Search Trivium" />
      <button class="button">Search</button>
    </form>
  </div>
</section>

<div class="wrap page">
  <nav class="kinds" aria-label="Categories">
    {#each shelves as [key, name] (key)}<a href="/marketplace?category={key}">{name}</a>{/each}
  </nav>
  <section>
    <div class="head"><h2>New this week</h2><a href="/marketplace">See everything</a></div>
    <ul class="shelf">{#each data.newest as item, i (item.id)}<ProductCard {item} eager={i < 5} />{/each}</ul>
  </section>
</div>

<section class="kitchen band">
  <div class="wrap">
    <div class="head"><h2>From the kitchen</h2><a href="/recipes">All recipes</a></div>
    <ul class="shelf">{#each data.packs as item (item.id)}<ProductCard {item} />{/each}</ul>
  </div>
</section>

<style>
  /* Wavy lines like the ones combed through cassava paste on adire cloth. */
  .hero {
    color: #fff;
    background: #25226b url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='40'%3E%3Cpath d='M0 10q30-16 60 0t60 0M0 30q30-16 60 0t60 0' fill='none' stroke='%23ffffff' stroke-opacity='.13' stroke-width='3'/%3E%3C/svg%3E");
    padding-block: clamp(2.5rem, 7vw, 5.5rem);
  }
  .hero .wrap { display: grid; gap: 1.25rem; }
  h1 { max-width: 19ch; }
  .hero p { font-size: 1.15rem; }
  form { display: flex; gap: 0.6rem; max-width: 34rem; margin-top: 0.5rem; }
  .hero input { color: #1b1a2e; border-color: #fff; }
  .hero .button { background: #f6b02e; border-color: #f6b02e; color: #1b1a2e; }
  .hero :focus-visible { outline-color: #f6b02e; }
  .page { padding-block: 0 4rem; }
  .kinds { display: flex; flex-wrap: wrap; gap: 0.25rem 1.75rem; padding-block: 1.1rem; border-bottom: 1px solid var(--line); margin-bottom: 2.75rem; }
  .kinds a { padding-block: 0.4rem; font-weight: 600; text-decoration: none; color: var(--brand); }
  .kinds a:hover { text-decoration: underline; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; }
  .band { background: var(--tint); color: var(--ink); padding-block: 3.5rem 4rem; }
  .band .shelf { grid-template-columns: repeat(4, 1fr); }
  @media (max-width: 760px) { .band .shelf { grid-template-columns: 1fr 1fr; } }
</style>
