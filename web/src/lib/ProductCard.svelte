<script lang="ts">
  import { CATEGORIES, money } from './format.ts';
  import type { Card } from './types.ts';

  let { item, eager = false }: { item: Card; eager?: boolean } = $props();
</script>

<li>
  <a href="/products/{item.id}">
    <img src={item.coverUrl} alt="" width="400" height="500" loading={eager ? 'eager' : 'lazy'} />
    <span class="title">{item.title}</span>
    <span class="soft small">{item.cuisine ? `${item.recipeCount} ${item.cuisine === 'Other' ? '' : item.cuisine} recipes` : CATEGORIES[item.category ?? 'OTHER']}, by {item.creator.displayName}</span>
    <span class="price num">{money(item.price)}</span>
  </a>
</li>

<style>
  a { display: grid; gap: 0.15rem; text-decoration: none; }
  img { width: 100%; height: auto; aspect-ratio: 4 / 5; object-fit: cover; background: var(--tint); margin-bottom: 0.5rem; }
  a:hover .title { text-decoration: underline; text-underline-offset: 0.2em; }
  .title { font-weight: 650; line-height: 1.3; }
  .price { font-weight: 650; margin-top: 0.15rem; }
</style>
