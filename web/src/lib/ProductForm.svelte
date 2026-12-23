<script lang="ts">
  import { goto, invalidateAll } from '$app/navigation';
  import { explain, Problem, send } from './api.ts';
  import { CATEGORIES, CUISINES, DIETS, MEALS, REGIONS, size } from './format.ts';
  import type { MyProduct } from './types.ts';

  let { product = null }: { product?: MyProduct | null } = $props();
  // The form starts from the saved product and then belongs to the person typing.
  // svelte-ignore state_referenced_locally
  const saved = product;
  let category = $state(saved?.category ?? 'EBOOK');
  let form = $state({
    title: saved?.title ?? '',
    description: saved?.description ?? '',
    price: saved?.price.amount.replace(/\.00$/, '') ?? '',
    priceStars: saved?.priceStars ?? 100,
    region: saved?.region ?? '',
    tags: saved?.tags.join(', ') ?? '',
  });
  let recipe = $state({
    cuisine: saved?.recipe?.cuisine ?? 'Yoruba',
    mealTypes: saved?.recipe?.mealTypes ?? [],
    diets: saved?.recipe?.diets ?? [],
    recipeCount: saved?.recipe?.recipeCount ?? 10,
    title: saved?.recipe?.sample.title ?? '',
    serves: saved?.recipe?.sample.serves ?? 4,
    minutes: saved?.recipe?.sample.minutes ?? 45,
    ingredients: saved?.recipe?.sample.ingredients.join('\n') ?? '',
    steps: saved?.recipe?.sample.steps.join('\n') ?? '',
  });
  let busy = $state(false);
  let problem = $state('');
  let done = $state('');
  let progress = $state<number | null>(null);
  const uploadFailed = new Problem(0, 'UPLOAD_FAILED', "The upload didn't finish. Check your connection and try again.");
  const isRecipe = $derived(category === 'RECIPE_PACK');
  const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

  async function attempt(work: () => Promise<string | void>) {
    busy = true;
    problem = done = '';
    try {
      done = (await work()) ?? '';
    } catch (error) {
      problem = explain(error);
    } finally {
      busy = false;
      progress = null;
    }
  }

  const save = (event: SubmitEvent) => {
    event.preventDefault();
    return attempt(async () => {
      const body = {
        ...form,
        region: form.region || null,
        tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        ...(isRecipe && {
          recipe: {
            cuisine: recipe.cuisine, mealTypes: recipe.mealTypes, diets: recipe.diets, recipeCount: recipe.recipeCount,
            sample: { title: recipe.title, serves: recipe.serves, minutes: recipe.minutes, ingredients: lines(recipe.ingredients), steps: lines(recipe.steps) },
          },
        }),
      };
      if (product) {
        await send('PATCH', `/products/${product.id}`, body);
        await invalidateAll();
        return 'Saved.';
      }
      const created = await send<MyProduct>('POST', '/products', { ...body, category });
      await goto(`/dashboard/products/${created.id}`);
    });
  };

  /** The file goes straight to storage. XMLHttpRequest because fetch can't report upload progress. */
  const upload = (kind: 'file' | 'cover', input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file || !product) return;
    const id = product.id;
    const guessed = file.name.toLowerCase().endsWith('.epub') ? 'application/epub+zip' : file.name.toLowerCase().endsWith('.zip') ? 'application/zip' : file.type;
    return attempt(async () => {
      const ticket = await send<{ id: string; url: string; headers: Record<string, string> }>('POST', `/products/${id}/uploads`, {
        kind, filename: file.name, contentType: guessed, sizeBytes: file.size,
      });
      progress = 0;
      await new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('PUT', ticket.url);
        for (const [name, value] of Object.entries(ticket.headers)) request.setRequestHeader(name, value);
        request.upload.onprogress = (event) => (progress = Math.round((event.loaded / event.total) * 100));
        request.onload = () => (request.status < 300 ? resolve() : reject(uploadFailed));
        request.onerror = () => reject(uploadFailed);
        request.send(file);
      });
      await send('POST', `/products/${id}/uploads/${ticket.id}/complete`);
      await invalidateAll();
      return kind === 'file' ? 'File uploaded.' : 'Cover uploaded.';
    }).then(() => {
      input.value = '';
    });
  };

  const setStatus = (action: 'publish' | 'archive') =>
    attempt(async () => {
      await send('POST', `/products/${product!.id}/${action}`);
      await invalidateAll();
      return action === 'publish' ? "It's on sale." : 'Taken off sale. People who bought it still have it.';
    });
</script>

<form class="stack" onsubmit={save}>
  {#if !product}
    <label class="field"><span>What is it?</span><select bind:value={category}>{#each Object.entries(CATEGORIES) as [key, name] (key)}<option value={key}>{name}</option>{/each}</select></label>
  {/if}
  <label class="field"><span>Title</span><input bind:value={form.title} required minlength="3" maxlength="120" /></label>
  <label class="field"><span>Description</span><textarea bind:value={form.description} required minlength="20" maxlength="5000"></textarea><small>Say what's inside and who it's for.</small></label>
  <div class="pair">
    <label class="field"><span>Price in naira</span><input bind:value={form.price} inputmode="decimal" required placeholder="5000" /></label>
    <label class="field"><span>Price in Stars</span><input bind:value={form.priceStars} type="number" min="1" max="10000" required /><small>For buyers in Telegram.</small></label>
  </div>
  <div class="pair">
    <label class="field"><span>Region</span><select bind:value={form.region}><option value="">Not tied to one</option>{#each REGIONS as region (region)}<option>{region}</option>{/each}</select></label>
    <label class="field"><span>Tags</span><input bind:value={form.tags} placeholder="travel, lagos" /></label>
  </div>

  {#if isRecipe}
    <h2>The recipes</h2>
    <div class="pair">
      <label class="field"><span>Kitchen</span><select bind:value={recipe.cuisine}>{#each CUISINES as cuisine (cuisine)}<option>{cuisine}</option>{/each}</select></label>
      <label class="field"><span>How many recipes?</span><input type="number" min="1" max="1000" bind:value={recipe.recipeCount} required /></label>
    </div>
    <fieldset class="field"><legend>Good for</legend><div class="checks">{#each MEALS as meal (meal)}<label><input type="checkbox" value={meal} bind:group={recipe.mealTypes} />{meal}</label>{/each}</div></fieldset>
    <fieldset class="field"><legend>Diet</legend><div class="checks">{#each DIETS as diet (diet)}<label><input type="checkbox" value={diet} bind:group={recipe.diets} />{diet}</label>{/each}</div></fieldset>
    <h2>One recipe to give away</h2>
    <p class="soft">Everyone can read this one in full. Pick a good one, because it sells the rest.</p>
    <label class="field"><span>Dish</span><input bind:value={recipe.title} required /></label>
    <div class="pair">
      <label class="field"><span>Feeds</span><input type="number" min="1" max="100" bind:value={recipe.serves} required /></label>
      <label class="field"><span>Minutes</span><input type="number" min="1" max="2880" bind:value={recipe.minutes} required /></label>
    </div>
    <label class="field"><span>Ingredients, one per line</span><textarea bind:value={recipe.ingredients} required></textarea></label>
    <label class="field"><span>Steps, one per line</span><textarea bind:value={recipe.steps} required></textarea></label>
  {/if}
  <p><button class="button" disabled={busy}>{product ? 'Save changes' : 'Save and add the file'}</button></p>
</form>

{#if product}
  <section class="stack">
    <h2>Files</h2>
    <label class="field"><span>The file people pay for</span>
      <small>{product.file ? `${product.file.filename}, ${size(product.file.sizeBytes)}. Upload another to replace it.` : 'PDF, EPUB or ZIP, up to 100 MB.'}</small>
      <input type="file" accept=".pdf,.epub,.zip" disabled={busy} onchange={(event) => upload('file', event.currentTarget)} /></label>
    <label class="field"><span>Cover photo</span>
      <small>{product.hasCover ? 'You have one. Upload another to replace it.' : 'PNG, JPEG or WebP, up to 5 MB. Without one, we draw a cover for you.'}</small>
      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onchange={(event) => upload('cover', event.currentTarget)} /></label>
    {#if progress !== null}<label class="field"><span class="num">Uploading, {progress}%</span><progress max="100" value={progress}></progress></label>{/if}
  </section>
  <section class="stack">
    <h2>{product.status === 'PUBLISHED' ? 'On sale' : 'Not on sale'}</h2>
    {#if product.status === 'PUBLISHED'}
      <p><a href="/products/{product.id}">See it in the shop</a></p>
      <p><button class="button plain" onclick={() => setStatus('archive')} disabled={busy}>Take it off sale</button></p>
    {:else}
      <p><button class="button" onclick={() => setStatus('publish')} disabled={busy || !product.file}>Put it on sale</button></p>
      {#if !product.file}<p class="soft">Upload the file first.</p>{/if}
    {/if}
  </section>
{/if}
<div aria-live="polite">
  {#if problem}<p class="bad">{problem}</p>{/if}
  {#if done}<p class="good">{done}</p>{/if}
</div>

<style>
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; align-items: start; }
  .checks { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; }
  .checks label { display: flex; gap: 0.45rem; align-items: center; min-height: 2rem; }
  section { margin-top: 2.5rem; }
  h2 { margin-top: 1rem; }
  section h2 { margin-top: 0; }
  progress { width: 100%; accent-color: var(--brand); }
  div[aria-live] { margin-top: 1.25rem; min-height: 1.6em; }
  .good { color: var(--good); }
  @media (max-width: 480px) { .pair { grid-template-columns: 1fr; } }
</style>
