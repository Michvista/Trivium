<script lang="ts">
  import { money } from './format.ts';
  import type { Price } from './types.ts';

  let { title, days }: { title: string; days: { day: string; value: Price }[] } = $props();
  let active = $state<number | null>(null);

  // Heights only. The amounts people read stay exact strings.
  const values = $derived(days.map(({ value }) => Math.max(0, Number(value.amount))));
  const top = $derived(niceTop(Math.max(...values)));
  const currency = $derived(days[0]!.value.currency);
  const short = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  function niceTop(max: number): number {
    if (max === 0) return 1;
    const step = 10 ** Math.floor(Math.log10(max));
    return [1, 2, 4, 5, 10].map((n) => n * step).find((n) => n >= max)!;
  }
  const tick = (value: number) => money({ amount: String(Math.round(value)), currency });
</script>

<figure>
  <figcaption>{title}</figcaption>
  <p class="readout num" aria-live="polite">
    {#if active === null}<span class="soft">Point at a day to see it</span>{:else}<strong>{money(days[active]!.value)}</strong> on {short(days[active]!.day)}{/if}
  </p>
  <div class="chart">
    <div class="axis num small soft" aria-hidden="true"><span>{tick(top)}</span><span>{tick(top / 2)}</span><span>0</span></div>
    <div class="plot" role="img" aria-label="{title}. The table below has every day.">
      {#each values as value, i (days[i]!.day)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class={['day', { on: active === i }]} onpointerenter={() => (active = i)} onpointerleave={() => (active = null)}>
          {#if value > 0}<div class="bar" style:height="{(value / top) * 100}%"></div>{/if}
        </div>
      {/each}
    </div>
    <div class="ends num small soft" aria-hidden="true"><span>{short(days[0]!.day)}</span><span>{short(days.at(-1)!.day)}</span></div>
  </div>
  <details>
    <summary>Show as a table</summary>
    <div class="table"><table>
      <thead><tr><th>Day</th><th class="right">Earned</th></tr></thead>
      <tbody>{#each days.filter((_, i) => values[i]! > 0).reverse() as { day, value } (day)}<tr><td>{short(day)}</td><td class="right num">{money(value)}</td></tr>{:else}<tr><td colspan="2">No sales in these 30 days.</td></tr>{/each}</tbody>
    </table></div>
  </details>
</figure>

<style>
  figure { margin: 0; display: grid; gap: 0.4rem; }
  figcaption { font-weight: 650; }
  .readout { min-height: 1.6em; }
  .chart { display: grid; grid-template-columns: auto 1fr; gap: 0.35rem 0.75rem; }
  .axis { display: flex; flex-direction: column; justify-content: space-between; text-align: right; margin-block: -0.7em; }
  .plot {
    height: 190px; display: flex; border-bottom: 1px solid #8b8a9c;
    background: linear-gradient(var(--line) 0 0) 0 0 / 100% 1px no-repeat, linear-gradient(var(--line) 0 0) 0 50% / 100% 1px no-repeat;
  }
  .day { flex: 1; display: flex; align-items: flex-end; justify-content: center; }
  .day.on { background: var(--tint); }
  .bar { width: calc(100% - 2px); max-width: 24px; background: #4b46b8; border-radius: 4px 4px 0 0; min-height: 2px; }
  .on .bar { background: var(--brand); }
  .ends { grid-column: 2; display: flex; justify-content: space-between; }
  details { margin-top: 0.5rem; }
  summary { cursor: pointer; color: var(--soft); }
  table { max-width: 22rem; }
</style>
