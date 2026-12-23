<script lang="ts">
  import ProductForm from '#lib/ProductForm.svelte';
</script>

<svelte:head><title>Add a product | Trivium</title></svelte:head>
<div class="wrap page narrow"><h1>Add a product</h1><ProductForm /></div>

<style>
  .narrow { max-width: 44rem; margin-inline: auto; }
  h1 { margin-bottom: 1.5rem; }
</style>
