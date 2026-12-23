import { createHash } from 'node:crypto';
import type { Product, RecipeDetails } from '../generated/client.js';

/** Stew, garnish and table colours for each kitchen. */
const PLATES: Record<string, [table: string, food: string, light: string, garnish: string]> = {
  Yoruba: ['#f2b134', '#b3261a', '#d9482b', '#3f7d3a'],
  Igbo: ['#e9dcc3', '#46682b', '#6b8f3c', '#c8452a'],
  Hausa: ['#c9642f', '#d99a4e', '#efc27f', '#7a2e1d'],
  Ghanaian: ['#2f6b4f', '#c4401f', '#e56a35', '#f4d35e'],
  Senegalese: ['#205072', '#d9822b', '#efa94a', '#5a8f3e'],
  Ethiopian: ['#8c2f2b', '#cfa77a', '#e6c79f', '#d8791f'],
  Somali: ['#3d7ea6', '#e0b04c', '#f1cf7f', '#a63d2f'],
  'East African': ['#d9552b', '#e8d8b5', '#f7ecd4', '#4d7c3a'],
  'North African': ['#176d74', '#c9772c', '#e59c4d', '#a8323a'],
  Other: ['#b8472f', '#e2a03f', '#f0be6d', '#4f7a3b'],
};
const JACKETS: [ground: string, shape: string, ink: string][] = [
  ['#25226b', '#f2b134', '#ffffff'],
  ['#f7d6c4', '#d9482b', '#23211f'],
  ['#2f6b4f', '#f4d35e', '#ffffff'],
  ['#6a2c4f', '#f08a5d', '#ffffff'],
  ['#f4d35e', '#205072', '#23211f'],
  ['#c8431f', '#f7ecd4', '#ffffff'],
  ['#cfe0dc', '#176d74', '#23211f'],
];

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The same product always gets the same drawing. */
function dice(id: string): () => number {
  const bytes = createHash('sha256').update(id).digest();
  let i = 0;
  return () => bytes[i++ % bytes.length]! / 255;
}

export function drawCover(product: Product & { recipe: RecipeDetails | null }): string {
  const next = dice(product.id);
  const art = product.recipe ? plate(product.recipe.cuisine, next) : jacket(product, next);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" width="800" height="1000" role="img" aria-label="${escape(product.title)}">${art}</svg>`;
}

/** A bowl seen from above. */
function plate(cuisine: string, next: () => number): string {
  const [table, food, light, garnish] = PLATES[cuisine] ?? PLATES.Other!;
  const [x, y] = [180 + next() * 40, 230 + next() * 40];
  const around = (radius: number) => {
    const [angle, distance] = [next() * Math.PI * 2, Math.sqrt(next()) * radius];
    return `${(x + Math.cos(angle) * distance).toFixed(1)} ${(y + Math.sin(angle) * distance).toFixed(1)}`;
  };
  const pieces = Array.from({ length: 9 }, () => {
    const size = 11 + next() * 13;
    return `<g transform="translate(${around(68)}) rotate(${(next() * 180).toFixed()})"><ellipse rx="${size.toFixed(1)}" ry="${(size * 0.68).toFixed(1)}" fill="${light}"/><ellipse cy="${(-size * 0.18).toFixed(1)}" rx="${(size * 0.6).toFixed(1)}" ry="${(size * 0.26).toFixed(1)}" fill="#fff" opacity=".22"/></g>`;
  });
  const leaves = Array.from(
    { length: 12 },
    () => `<path transform="translate(${around(78)}) rotate(${(next() * 360).toFixed()})" d="M0-9C6-4 6 4 0 9-6 4-6-4 0-9Z" fill="${garnish}"/>`,
  );
  const stripes = Array.from({ length: 5 }, (_, i) => `<path d="M${i * 110 - 100} 500 ${i * 110 + 90} 0" stroke="#000" stroke-width="26" opacity=".06"/>`);
  return `<rect width="400" height="500" fill="${table}"/>${stripes.join('')}<g transform="translate(200 250) scale(1.32) translate(-200 -250)"><ellipse cx="${x + 10}" cy="${y + 14}" rx="122" ry="120" opacity=".22"/><circle cx="${x}" cy="${y}" r="118" fill="#fbf6ea"/><circle cx="${x}" cy="${y}" r="98" fill="#e6dcc6"/><circle cx="${x}" cy="${y}" r="92" fill="${food}"/><path d="M${x - 84} ${y - 14}A86 86 0 0 1 ${x + 20} ${y - 83}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".3"/>${pieces.join('')}${leaves.join('')}</g>`;
}

/** A book jacket with the title on it. */
function jacket(product: Product, next: () => number): string {
  const [ground, shape, ink] = JACKETS[Math.floor(next() * 6.99)]!;
  const angle = Math.floor(next() * 4) * 90;
  const motif = [
    '<path d="M0 0h200v200A200 200 0 0 1 0 0Z"/>',
    '<path d="M100 0 200 100 100 200 0 100Z"/><circle cx="100" cy="100" r="42" fill="#000" opacity=".18"/>',
    '<path d="M0 0h200v50H0zM0 75h200v50H0zM0 150h200v50H0z"/>',
    '<path d="M0 200A100 100 0 0 1 200 200ZM0 100A100 100 0 0 1 200 100Z"/>',
  ][Math.floor(next() * 3.99)]!;
  const lines = wrap(product.title, 15).slice(0, 5);
  const text = lines.map((words, i) => `<tspan x="28" y="${466 - (lines.length - 1 - i) * 42}">${escape(words)}</tspan>`);
  return `<rect width="400" height="500" fill="${ground}"/><g fill="${shape}" transform="translate(120 0) scale(1.4) rotate(${angle} 100 100)">${motif}</g><text fill="${ink}" font-family="Georgia, serif" font-weight="700" font-size="38" stroke="${ground}" stroke-width="8" stroke-linejoin="round" paint-order="stroke">${text.join('')}</text>`;
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
