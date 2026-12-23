<script lang="ts">
  import ProductForm from '#lib/ProductForm.svelte';
  let { data } = $props();
</script>

<svelte:head><title>{data.product.title} | Trivium</title></svelte:head>
<div class="wrap page narrow">
  <p><a href="/dashboard">Back to the dashboard</a></p>
  <h1>{data.product.title}</h1>
  {#key data.product.id}<ProductForm product={data.product} />{/key}
</div>

<style>
  .narrow { max-width: 44rem; margin-inline: auto; }
  h1 { margin-block: 0.75rem 1.5rem; }
</style>
