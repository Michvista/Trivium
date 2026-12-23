<script lang="ts">
  import DailyBars from '#lib/DailyBars.svelte';
  import { day, money } from '#lib/format.ts';
  import PayoutAccount from '#lib/PayoutAccount.svelte';

  let { data } = $props();
  const { stats } = $derived(data);
  const usesStars = $derived(stats.balances.some((b) => b.currency === 'XTR' && (b.payable.amount !== '0' || b.onHold.amount !== '0')));
  const PAYOUTS: Record<string, string> = { RESERVED: 'Starting', PROCESSING: 'On its way', UNKNOWN: 'Checking', PAID: 'Paid', FAILED: 'Failed, back in your balance' };
  const STATUS = { DRAFT: 'Draft', PUBLISHED: 'On sale', ARCHIVED: 'Not on sale' };
</script>

<svelte:head><title>Dashboard | Trivium</title></svelte:head>
<div class="wrap page">
  <div class="head"><h1>{data.me.displayName}</h1><a class="button" href="/dashboard/products/new">Add a product</a></div>

  <section class="money">
    {#each stats.balances as balance (balance.currency)}
      {#if balance.currency === 'NGN' || usesStars}
        <div>
          <p class="soft">Ready to pay out</p>
          <p class="big num">{money(balance.payable)}</p>
          <p class="soft num">{money(balance.onHold)} more is inside the 7-day hold</p>
        </div>
      {/if}
    {/each}
    <div class="stack account"><PayoutAccount current={data.me.payoutAccount} /></div>
  </section>

  <section>
    <h2>Last 30 days</h2>
    <div class="charts">
      <DailyBars title="Your share of naira sales" days={stats.days.map(({ day, naira }) => ({ day, value: naira }))} />
      {#if usesStars}<DailyBars title="Your share of Stars sales" days={stats.days.map(({ day, stars }) => ({ day, value: stars }))} />{/if}
    </div>
  </section>

  <section>
    <h2>Products</h2>
    {#if data.products.length}
      <div class="table"><table>
        <thead><tr><th>Title</th><th>Status</th><th class="right">Price</th><th class="right">In Stars</th></tr></thead>
        <tbody>{#each data.products as product (product.id)}
          <tr><td><a href="/dashboard/products/{product.id}">{product.title}</a></td><td>{STATUS[product.status]}</td><td class="right num">{money(product.price)}</td><td class="right num">{product.priceStars}</td></tr>
        {/each}</tbody>
      </table></div>
    {:else}<p>You haven't added anything yet. <a href="/dashboard/products/new">Add your first product</a>.</p>{/if}
  </section>

  {#if stats.topProducts.length}
    <section>
      <h2>Best sellers</h2>
      <div class="table"><table>
        <thead><tr><th>Title</th><th class="right">Sales</th><th class="right">You earned</th>{#if usesStars}<th class="right">In Stars</th>{/if}</tr></thead>
        <tbody>{#each stats.topProducts as top (top.productId)}<tr><td>{top.title}</td><td class="right num">{top.sales}</td><td class="right num">{money(top.naira)}</td>{#if usesStars}<td class="right num">{top.stars.amount}</td>{/if}</tr>{/each}</tbody>
      </table></div>
    </section>
  {/if}

  <section>
    <h2>Recent sales</h2>
    {#if stats.sales.length}
      <div class="table"><table>
        <thead><tr><th>Day</th><th>Title</th><th>Buyer</th><th class="right">Your share</th></tr></thead>
        <tbody>{#each stats.sales as sale (sale.id)}<tr><td class="num nowrap">{day(sale.at)}</td><td>{sale.title}</td><td>{sale.buyer}</td><td class="right num">{sale.refunded ? 'Refunded' : money(sale.earned)}</td></tr>{/each}</tbody>
      </table></div>
    {:else}<p>No sales yet. Share your product's link to get the first one.</p>{/if}
  </section>

  {#if stats.payouts.length}
    <section>
      <h2>Payouts</h2>
      <div class="table"><table>
        <thead><tr><th>Day</th><th>Status</th><th class="right">Amount</th></tr></thead>
        <tbody>{#each stats.payouts as payout (payout.id)}<tr><td class="num">{day(payout.at)}</td><td>{PAYOUTS[payout.state]}{payout.failureReason ? `: ${payout.failureReason}` : ''}</td><td class="right num">{money(payout.amount)}</td></tr>{/each}</tbody>
      </table></div>
    </section>
  {/if}
</div>

<style>
  section { margin-top: 3rem; }
  section h2 { margin-bottom: 1rem; }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; }
  .money { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 2rem; margin-top: 2rem; padding: 1.75rem; background: var(--tint); }
  .big { font-size: 2.4rem; font-weight: 700; line-height: 1.2; }
  .account { align-content: center; }
  .charts { display: grid; gap: 2.5rem; }
  .nowrap { white-space: nowrap; }
</style>
