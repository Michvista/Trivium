<script lang="ts">
  import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} | Trivium</title></svelte:head>
<div class="wrap page stack">
  <h1>{page.status === 404 ? "This isn't here" : 'That went wrong'}</h1>
  <p>{page.status === 404 ? 'The product may have been taken down, or the link is wrong.' : page.error?.message}</p>
  <p><a class="button" href="/marketplace">Browse the marketplace</a></p>
</div>
