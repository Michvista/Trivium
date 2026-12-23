<script lang="ts">
  import { onMount } from 'svelte';
  import { download, explain, send } from '#lib/api.ts';
  import { money } from '#lib/format.ts';
  import type { Order } from '#lib/types.ts';

  let { data } = $props();
  // svelte-ignore state_referenced_locally
  let order = $state(data.order);
  let slow = $state(false);
  let offline = $state(false);
  let problem = $state('');
  const waiting = $derived(order.state === 'PAID' || (order.state === 'PENDING' && data.returned));

  onMount(() => {
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    // Asks the server until it knows. Every second at first, then every five.
    async function check() {
      if (['PENDING', 'PAID'].includes(order.state)) {
        try {
          order = await send<Order>('GET', `/orders/${order.id}`);
          offline = false;
        } catch {
          offline = true;
        }
        slow = Date.now() - started > 25_000;
        timer = setTimeout(check, slow ? 5_000 : 1_000);
      }
    }
    timer = setTimeout(check, 1_000);
    return () => clearTimeout(timer);
  });
  const getFile = () => download(order.productId).catch((error) => (problem = explain(error)));
</script>

<svelte:head><title>Your order | Trivium</title></svelte:head>

<div class="wrap page">
  <div class="stack" aria-live="polite">
    {#if order.state === 'FULFILLED'}
      <h1>It's yours</h1>
      <p>{order.title} is in your library.</p>
      <p class="row"><button class="button" onclick={getFile}>Download</button><a class="button plain" href="/library">Open my library</a></p>
    {:else if waiting}
      <h1>{order.state === 'PAID' ? 'Paid. Adding it to your library' : 'Checking your payment'}</h1>
      <div class="wave" aria-hidden="true"></div>
      {#if slow}
        <p>This is taking longer than usual. You can close this page: we keep checking, and {order.title} will show up in <a href="/library">your library</a> as soon as the payment is confirmed. We'll email you too.</p>
        {#if order.payUrl}<p>Didn't pay yet? <a href={order.payUrl}>Go back to the payment page</a>.</p>{/if}
      {:else}
        <p>We're waiting for the bank to confirm {money(order.price)} for {order.title}. It usually takes a few seconds.</p>
      {/if}
      {#if offline}<p class="bad">You're offline. We'll carry on when you're back.</p>{/if}
    {:else if order.state === 'PENDING'}
      <h1>Not paid yet</h1>
      <p>{order.title}, {money(order.price)}</p>
      {#if order.payUrl}<p><a class="button" href={order.payUrl}>Go to the payment page</a></p>{:else}<p>We're opening the payment page.</p>{/if}
    {:else if order.state === 'EXPIRED'}
      <h1>This checkout ran out of time</h1>
      <p>No payment reached us, so nothing was bought. If you did send a bank transfer, leave it: when it arrives, {order.title} goes into your library by itself.</p>
      <p><a class="button" href="/products/{order.productId}">Try again</a></p>
    {:else}
      <h1>Refunded</h1>
      <p>{money(order.price)} for {order.title} went back to you, and it's no longer in your library.</p>
      <p><a href="/marketplace">Browse the marketplace</a></p>
    {/if}
    {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
  </div>
</div>

<style>
  .row { display: flex; flex-wrap: wrap; gap: 0.75rem; }
  .wave {
    height: 20px; width: 180px; animation: flow 1.6s linear infinite;
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='20'%3E%3Cpath d='M0 10q15-12 30 0t30 0' fill='none' stroke='%2325226b' stroke-width='3'/%3E%3C/svg%3E");
  }
  @keyframes flow { to { background-position-x: 60px; } }
</style>
