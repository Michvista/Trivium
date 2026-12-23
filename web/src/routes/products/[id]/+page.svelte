<script lang="ts">
  import { goto } from '$app/navigation';
  import { download, explain, Problem, send } from '#lib/api.ts';
  import { CATEGORIES, money } from '#lib/format.ts';
  import type { Order } from '#lib/types.ts';

  let { data } = $props();
  const { product, recipe } = $derived(data);
  let busy = $state(false);
  let problem = $state('');
  // One key per visit. A double click, or a retry after an error, is still the same order.
  let key = crypto.randomUUID();

  async function buy() {
    if (busy) return;
    if (!data.user) return goto(`/login?next=/products/${product.id}`);
    busy = true;
    problem = '';
    try {
      const order = await send<Order>('POST', '/orders', { productId: product.id, payWith: 'bachs' }, { 'Idempotency-Key': key });
      // No link yet means another click is still asking for it. The order page takes over.
      location.href = order.payUrl ?? `/orders/${order.id}`;
    } catch (error) {
      if (error instanceof Problem && error.status === 401) return goto(`/login?next=/products/${product.id}`);
      problem = explain(error);
      busy = false;
    }
  }
  const getFile = () => download(product.id).catch((error) => (problem = explain(error)));
  // Coming back with the browser's back button shows the page as it was left.
  const cameBack = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    busy = false;
    key = crypto.randomUUID();
  };
</script>

<svelte:window onpageshow={cameBack} />
<svelte:head>
  <title>{product.title} | Trivium</title>
  <meta name="description" content={product.description.slice(0, 160)} />
</svelte:head>

<div class="wrap page">
  <article class="product">
    <img src={product.coverUrl} alt="" width="400" height="500" />
    <div class="stack">
      <p class="soft"><a href={recipe ? '/recipes' : `/marketplace?category=${product.category}`}>{CATEGORIES[product.category ?? 'OTHER']}</a></p>
      <h1>{product.title}</h1>
      <p>By <a href="/creators/{product.creator.id}">{product.creator.displayName}</a></p>
      <p class="about">{product.description}</p>
      <dl>
        {#if recipe}
          <dt>Recipes</dt><dd>{recipe.recipeCount}</dd>
          <dt>Kitchen</dt><dd>{recipe.cuisine === 'Other' ? product.region : recipe.cuisine}</dd>
          <dt>Good for</dt><dd>{recipe.mealTypes.join(', ')}</dd>
          {#if recipe.diets.length}<dt>Diet</dt><dd>{recipe.diets.join(', ')}</dd>{/if}
        {:else}
          {#if product.region}<dt>Region</dt><dd>{product.region}</dd>{/if}
          {#if product.tags.length}<dt>Tags</dt><dd>{product.tags.join(', ')}</dd>{/if}
        {/if}
      </dl>
      <div class="buy">
        {#if data.owned}
          <button class="button" onclick={getFile}>Download</button>
          <p>This is in <a href="/library">your library</a>.</p>
        {:else}
          <p class="price num">{money(product.price)}</p>
          <button class="button" onclick={buy} disabled={busy}>{busy ? 'Opening the payment page' : `Buy for ${money(product.price)}`}</button>
          <p class="soft small">Pay by card or bank transfer. You keep the file for good.</p>
        {/if}
        {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
      </div>
    </div>
  </article>

  {#if recipe}
    <section class="sample">
      <div>
        <h2>Cook this one for free: {recipe.sample.title}</h2>
        <p class="soft">Feeds {recipe.sample.serves}. Takes {recipe.sample.minutes} minutes.</p>
      </div>
      <div class="columns">
        <div>
          <h3>You need</h3>
          <ul>{#each recipe.sample.ingredients as line (line)}<li>{line}</li>{/each}</ul>
        </div>
        <div>
          <h3>What to do</h3>
          <ol>{#each recipe.sample.steps as step (step)}<li>{step}</li>{/each}</ol>
        </div>
      </div>
    </section>
  {/if}
</div>

<style>
  .product { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: clamp(1.5rem, 5vw, 4.5rem); align-items: start; }
  .product img { width: 100%; height: auto; aspect-ratio: 4 / 5; object-fit: cover; }
  .about { font-size: 1.12rem; white-space: pre-line; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem 1.5rem; margin: 0.5rem 0; }
  dt { color: var(--soft); }
  dd { margin: 0; }
  .buy { display: grid; gap: 0.75rem; justify-items: start; border-top: 1px solid var(--line); padding-top: 1.5rem; margin-top: 0.5rem; }
  .price { font-size: 1.9rem; font-weight: 700; line-height: 1; }
  .sample { margin-top: 4rem; padding: clamp(1.25rem, 4vw, 3rem); background: var(--tint); display: grid; gap: 1.75rem; }
  .sample p { margin-top: 0.5rem; }
  .columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 2rem clamp(1.5rem, 5vw, 4rem); }
  .columns ul, .columns ol { margin: 0.75rem 0 0; padding-left: 1.2rem; display: grid; gap: 0.5rem; }
  .columns li { max-width: 60ch; }
  .columns ol li { padding-left: 0.35rem; }
  .columns ol li::marker { color: var(--brand); font-family: var(--display); }
  @media (max-width: 700px) {
    .product, .columns { grid-template-columns: 1fr; }
    .product img { max-width: 260px; }
  }
</style>
