import { useEffect, useRef, useState } from 'react';
import { call, type Full, graph, type Order, type Pack, PRODUCT, type Purchase } from './api.ts';
import { Waiting } from './Browse.tsx';
import { Download } from './Purchases.tsx';
import { type InvoiceStatus, telegram } from './telegram.ts';
import { useLoad } from './useLoad.ts';

type Stage = 'idle' | 'opening' | 'paying' | 'checking' | 'slow' | 'mine';
const NOT_PAID: Partial<Record<InvoiceStatus, string>> = {
  cancelled: "You closed the payment. You weren't charged.",
  failed: "The payment didn't go through. You weren't charged.",
};

export function Product({ id }: { id: string }) {
  const { data, ...rest } = useLoad(id, async () => {
    const [{ product, recipePack }, owned] = await Promise.all([
      graph<{ product: Full | null; recipePack: Pack | null }>(PRODUCT, { id }),
      call<Purchase[]>('GET', '/library'),
    ]);
    if (!product) throw new Error('This product was taken down.');
    return { product, pack: recipePack, owned: owned.some(({ productId }) => productId === id) };
  });
  if (!data) return <Waiting {...rest} />;
  const { product, pack } = data;
  return (
    <article>
      <img className="cover" src={product.coverUrl} alt="" width="400" height="500" />
      <h1>{product.title}</h1>
      <p className="hint">By {product.creator.displayName}</p>
      <p>{product.description}</p>
      <Buy product={product} owned={data.owned} />
      {pack && (
        <section>
          <p className="hint">{[`${pack.recipeCount} recipes`, ...pack.mealTypes, ...pack.diets].join(', ')}</p>
          <h2>Cook this one for free: {pack.sample.title}</h2>
          <p className="hint">Feeds {pack.sample.serves}. Takes {pack.sample.minutes} minutes.</p>
          <ul>{pack.sample.ingredients.map((line) => <li key={line}>{line}</li>)}</ul>
          <ol>{pack.sample.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </section>
      )}
    </article>
  );
}

function Buy({ product, owned }: { product: Full; owned: boolean }) {
  const [stage, setStage] = useState<Stage>(owned ? 'mine' : 'idle');
  const [note, setNote] = useState('');
  const [orderId, setOrderId] = useState('');
  // Tapping again before paying reopens the same order.
  const key = useRef(crypto.randomUUID());

  async function buy() {
    setStage('opening');
    setNote('');
    try {
      const order = await call<Order>('POST', '/orders', { productId: product.id, payWith: 'stars' }, { 'Idempotency-Key': key.current });
      if (order.state !== 'PENDING' || !order.payUrl) {
        key.current = crypto.randomUUID();
        throw new Error('That order ran out of time. Tap to start again.');
      }
      setOrderId(order.id);
      setStage('paying');
      telegram().openInvoice(order.payUrl, (status) => {
        const reason = NOT_PAID[status];
        if (reason) {
          setNote(reason);
          setStage('idle');
          return;
        }
        // "paid" comes from this phone, so it only means "go and ask the server".
        setStage('checking');
      });
    } catch (error) {
      setNote((error as Error).message);
      setStage('idle');
    }
  }

  const checking = stage === 'checking' || stage === 'slow';
  useEffect(() => {
    if (!checking) return;
    const started = Date.now();
    let timer: number;
    let stopped = false;
    async function check() {
      const order = await call<Order>('GET', `/orders/${orderId}`).catch(() => null);
      if (stopped) return;
      if (order?.state === 'FULFILLED') {
        telegram().HapticFeedback?.notificationOccurred('success');
        return setStage('mine');
      }
      const slow = Date.now() - started > 25_000;
      if (slow) setStage('slow');
      timer = window.setTimeout(check, slow ? 5_000 : 1_000);
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [checking, orderId]);

  return (
    <div className="buy" aria-live="polite">
      {stage === 'mine' ? (
        <>
          <p><b>It's yours.</b> You'll find it in Purchases too.</p>
          <Download productId={product.id} />
        </>
      ) : stage === 'checking' ? (
        <p>Checking your payment</p>
      ) : stage === 'slow' ? (
        <p>This is taking longer than usual. You can close the app. We'll message you here when it's ready. If something's wrong, send /paysupport to the bot.</p>
      ) : (
        <button className="main" onClick={buy} disabled={stage !== 'idle'}>
          {stage === 'idle' ? `Buy for ${product.priceStars} ⭐` : 'Opening the payment'}
        </button>
      )}
      {note && <p className="note">{note}</p>}
    </div>
  );
}
