import { useCallback, useEffect, useState } from 'react';
import { Category, Recipes, Shop } from './Browse.tsx';
import { Product } from './Product.tsx';
import { LinkAccount, Purchases } from './Purchases.tsx';
import { telegram } from './telegram.ts';

export type Tab = 'shop' | 'recipes' | 'purchases';
export type Screen = { name: Tab } | { name: 'category'; id: string } | { name: 'product'; id: string } | { name: 'link' };
export type Go = (screen: Screen) => void;

const TABS: [Tab, string][] = [['shop', 'Shop'], ['recipes', 'Recipes'], ['purchases', 'Purchases']];

export function App({ start }: { start: Tab }) {
  // A stack, so Telegram's own back button has something to go back through.
  const [stack, setStack] = useState<Screen[]>([{ name: start }]);
  const screen = stack.at(-1)!;
  const go = useCallback<Go>((next) => setStack((now) => [...now, next]), []);
  const back = useCallback(() => setStack((now) => (now.length > 1 ? now.slice(0, -1) : now)), []);

  useEffect(() => {
    const { BackButton } = telegram();
    if (stack.length === 1) {
      BackButton.hide();
      return;
    }
    BackButton.show();
    BackButton.onClick(back);
    return () => void BackButton.offClick(back);
  }, [stack.length, back]);
  useEffect(() => void window.scrollTo(0, 0), [screen]);

  return (
    <>
      <main>
        {screen.name === 'shop' && <Shop go={go} />}
        {screen.name === 'recipes' && <Recipes go={go} />}
        {screen.name === 'category' && <Category id={screen.id} go={go} />}
        {screen.name === 'product' && <Product key={screen.id} id={screen.id} />}
        {screen.name === 'purchases' && <Purchases go={go} />}
        {screen.name === 'link' && <LinkAccount done={() => setStack([{ name: 'purchases' }])} />}
      </main>
      <nav>
        {TABS.map(([name, label]) => (
          <button key={name} aria-current={stack[0]!.name === name ? 'page' : undefined} onClick={() => setStack([{ name }])}>
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}
