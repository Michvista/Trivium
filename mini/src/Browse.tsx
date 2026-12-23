import { type ReactNode, useState } from 'react';
import { CATEGORY, graph, HOME, type Item, RECIPES } from './api.ts';
import type { Go } from './App.tsx';
import { useLoad } from './useLoad.ts';

export const CATEGORIES: Record<string, string> = {
  EBOOK: 'Ebooks', TEMPLATE: 'Templates', COURSE: 'Courses', PRESET: 'Presets and samples', GUIDE: 'Guides', MEAL_PLAN: 'Meal plans',
};

export function Waiting({ problem, again }: { problem?: string; again: () => void }) {
  if (!problem) return <p className="hint" aria-live="polite">Loading</p>;
  return (
    <div role="alert">
      <p>{problem}</p>
      <button className="main" onClick={again}>Try again</button>
    </div>
  );
}

function Rows({ items, go }: { items: Item[]; go: Go }) {
  if (items.length === 0) return <p className="hint">Nothing here yet.</p>;
  return (
    <ul className="rows">
      {items.map((item) => (
        <li key={item.id}>
          <button onClick={() => go({ name: 'product', id: item.id })}>
            <img src={item.coverUrl} alt="" width="56" height="70" loading="lazy" />
            <span>
              <b>{item.title}</b>
              <small>{item.recipeCount ? `${item.recipeCount} recipes, by ` : ''}{item.creator.displayName}</small>
            </span>
            <span className="stars">{item.priceStars} ⭐</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const Chips = ({ children }: { children: ReactNode }) => <div className="chips">{children}</div>;

export function Shop({ go }: { go: Go }) {
  const { data, ...rest } = useLoad('home', () => graph<{ products: { items: Item[] } }>(HOME));
  return (
    <>
      <h1>Trivium</h1>
      <Chips>
        {Object.entries(CATEGORIES).map(([id, name]) => (
          <button key={id} onClick={() => go({ name: 'category', id })}>{name}</button>
        ))}
      </Chips>
      <h2>New</h2>
      {data ? <Rows items={data.products.items} go={go} /> : <Waiting {...rest} />}
    </>
  );
}

export function Category({ id, go }: { id: string; go: Go }) {
  const { data, ...rest } = useLoad(id, () => graph<{ products: { items: Item[] } }>(CATEGORY, { category: id }));
  return (
    <>
      <h1>{CATEGORIES[id]}</h1>
      {data ? <Rows items={data.products.items} go={go} /> : <Waiting {...rest} />}
    </>
  );
}

export function Recipes({ go }: { go: Go }) {
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const { data, ...rest } = useLoad(`recipes ${cuisine}`, async () => {
    const answer = await graph<{ cuisines: { name: string }[]; recipePacks: { items: Item[] } }>(RECIPES, { cuisine });
    setNames(answer.cuisines.map(({ name }) => name));
    return answer;
  });
  return (
    <>
      <h1>Recipes</h1>
      <Chips>
        {names.map((name) => (
          <button key={name} aria-pressed={cuisine === name} onClick={() => setCuisine(cuisine === name ? null : name)}>{name}</button>
        ))}
      </Chips>
      {data ? <Rows items={data.recipePacks.items} go={go} /> : <Waiting {...rest} />}
    </>
  );
}
