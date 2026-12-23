import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Creator, User } from '../src/generated/client.js';
import { DAY, Harness, MINUTE, PDF } from './harness.js';

let t: Harness;
let seller: { user: User; creator: Creator };

beforeAll(async () => void (t = await Harness.start()));
afterAll(() => t.stop());
beforeEach(async () => {
  await t.reset();
  seller = await t.creator();
});
const pathOf = (url: string) => url.replace('http://localhost:4000', '');

describe('downloads', () => {
  it('gives the owner the file and nobody else', async () => {
    const buyer = await t.user();
    const mine = await t.product(seller.creator.id, { title: 'Mine' });
    const other = await t.product(seller.creator.id, { title: 'Not mine' });
    await t.purchase(buyer, mine.id);

    const { body } = await t.as(buyer).post(`/api/library/${mine.id}/download`);
    const file = await t.http.get(pathOf(body.url)).buffer();
    expect(file.headers['content-disposition']).toContain('book.pdf');
    expect(Buffer.from(file.body).equals(PDF)).toBe(true);

    expect((await t.as(buyer).post(`/api/library/${other.id}/download`)).status).toBe(404);
    expect((await t.as(await t.user()).post(`/api/library/${mine.id}/download`)).status).toBe(404);
    expect((await t.http.get(`${pathOf(body.url)}x`)).status).toBe(404);
  });

  it('keeps working for buyers after the creator stops selling, up to 10 an hour', async () => {
    const buyer = await t.user();
    const product = await t.product(seller.creator.id);
    await t.purchase(buyer, product.id);
    await t.as(seller.user).post(`/api/products/${product.id}/archive`);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await t.as(buyer).post(`/api/library/${product.id}/download`)).status);
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
    t.travel(61 * MINUTE);
    expect((await t.as(buyer).post(`/api/library/${product.id}/download`)).status).toBe(200);
  });
});

describe('selling', () => {
  const draft = {
    category: 'GUIDE', title: 'Visas without tears', description: 'What to pack, print and say at the embassy.',
    price: '3500', priceStars: 180,
  };
  const upload = async (id: string, body: Buffer, contentType = 'application/pdf', sizeBytes = body.length) => {
    const me = t.as(seller.user);
    const started = await me.post(`/api/products/${id}/uploads`, { kind: 'file', filename: 'visas.pdf', contentType, sizeBytes });
    if (started.status !== 201) return started;
    await t.http.put(pathOf(started.body.url)).set('Content-Type', contentType).send(body);
    return me.post(`/api/products/${id}/uploads/${started.body.id}/complete`);
  };

  it('goes from buyer to published product', async () => {
    const person = await t.user();
    const me = t.as(person);
    expect((await me.post('/api/products', draft)).status).toBe(403);
    await me.post('/api/creators', { displayName: 'Visa Queen' });
    seller = { user: person, creator: await t.db.creator.findUniqueOrThrow({ where: { userId: person.id } }) };
    const { body } = await me.post('/api/products', draft);
    expect((await me.post(`/api/products/${body.id}/publish`)).body.code).toBe('NO_FILE');
    expect((await upload(body.id, PDF)).status).toBe(200);
    expect((await me.post(`/api/products/${body.id}/publish`)).body.status).toBe('PUBLISHED');
    expect((await t.graphql('{ products { items { title } } }')).data.products.items).toHaveLength(1);
  });

  it('refuses a file that lies about its type or size', async () => {
    const { body } = await t.as(seller.user).post('/api/products', draft);
    expect((await upload(body.id, Buffer.from('MZ an exe called visas.pdf'))).body.code).toBe('WRONG_FILE');
    expect((await upload(body.id, PDF, 'application/pdf', 5)).body.code).toBe('NOT_UPLOADED');
    expect((await upload(body.id, PDF, 'application/x-msdownload')).body.code).toBe('BAD_REQUEST');
  });

  it("can't touch somebody else's product", async () => {
    const { body } = await t.as(seller.user).post('/api/products', draft);
    const rival = t.as((await t.creator('Rival')).user);
    expect((await rival.patch(`/api/products/${body.id}`, { price: '1' })).status).toBeGreaterThanOrEqual(400);
    expect((await rival.patch(`/api/products/${body.id}`, { title: 'Stolen' })).status).toBe(404);
    expect((await rival.post(`/api/products/${body.id}/publish`)).status).toBe(404);
  });
});

describe('accounts', () => {
  const person = { email: 'Ada@Example.com', password: 'a long password', name: 'Ada' };
  const cookies = (response: { headers: Record<string, unknown> }) =>
    (response.headers['set-cookie'] as string[]).map((cookie) => cookie.split(';')[0]).join('; ');

  it('registers and logs in, and gives the same answer for a wrong email or password', async () => {
    expect((await t.http.post('/api/auth/register').send(person)).status).toBe(201);
    expect((await t.http.post('/api/auth/register').send(person)).body.code).toBe('EMAIL_TAKEN');
    const login = await t.http.post('/api/auth/login').send(person);
    expect((await t.http.get('/api/auth/me').set('Cookie', cookies(login))).body.email).toBe('ada@example.com');
    const wrong = await t.http.post('/api/auth/login').send({ ...person, password: 'nope' });
    const nobody = await t.http.post('/api/auth/login').send({ ...person, email: 'x@example.com' });
    expect([wrong.body.message, wrong.status]).toEqual([nobody.body.message, nobody.status]);
  });

  it('a stolen refresh token ends the whole login', async () => {
    const first = cookies(await t.http.post('/api/auth/register').send(person));
    const refresh = (cookie: string) => t.http.post('/api/auth/refresh').set('Cookie', cookie);
    const second = cookies(await refresh(first));
    t.travel(5 * MINUTE);
    expect((await refresh(first)).status).toBe(401); // the used one comes back
    expect((await refresh(second)).status).toBe(401); // so the good one dies too
  });

  it('logging out and time both end a session', async () => {
    const session = cookies(await t.http.post('/api/auth/register').send(person));
    t.travel(31 * DAY);
    expect((await t.http.post('/api/auth/refresh').set('Cookie', session)).status).toBe(401);
    t.travel(0);
    const again = cookies(await t.http.post('/api/auth/login').send(person));
    await t.http.post('/api/auth/logout').set('Cookie', again);
    expect((await t.http.post('/api/auth/refresh').set('Cookie', again)).status).toBe(401);
  });

  it('slows down password guessing', async () => {
    const tries = await Promise.all(Array.from({ length: 12 }, () => t.http.post('/api/auth/login').send(person)));
    expect(tries.filter(({ status }) => status === 429)).toHaveLength(2);
  });
});
