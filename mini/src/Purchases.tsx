import { type FormEvent, useState } from 'react';
import { call, link, me, type Purchase } from './api.ts';
import type { Go } from './App.tsx';
import { Waiting } from './Browse.tsx';
import { telegram } from './telegram.ts';
import { useLoad } from './useLoad.ts';

export function Download({ productId }: { productId: string }) {
  const [problem, setProblem] = useState('');
  async function open() {
    setProblem('');
    try {
      const { url } = await call<{ url: string }>('POST', `/library/${productId}/download`);
      telegram().openLink(url);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }
  return (
    <>
      <button className="main small" onClick={open}>Download</button>
      {problem && <p className="note" role="alert">{problem}</p>}
    </>
  );
}

export function Purchases({ go }: { go: Go }) {
  const { data, ...rest } = useLoad('purchases', () => call<Purchase[]>('GET', '/library'));
  return (
    <>
      <h1>Purchases</h1>
      {!data ? (
        <Waiting {...rest} />
      ) : data.length === 0 ? (
        <p>What you buy is kept here, ready to download again whenever you need it.</p>
      ) : (
        <ul className="rows">
          {data.map((item) => (
            <li key={item.productId} className="owned">
              <img src={item.coverUrl} alt="" width="56" height="70" />
              <span><b>{item.title}</b><small>{item.creator}</small></span>
              <Download productId={item.productId} />
            </li>
          ))}
        </ul>
      )}
      {!me.email && <p><button className="quiet" onClick={() => go({ name: 'link' })}>I have a web account</button></p>}
    </>
  );
}

export function LinkAccount({ done }: { done: () => void }) {
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await link(String(new FormData(event.currentTarget).get('code')).replace(/\s/g, ''));
      done();
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <h1>Link your web account</h1>
      <p>Log in to Trivium on the web, open your account page and tap “Get a code”. Then type the code here.</p>
      <label>
        Code
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={9} required />
      </label>
      <button className="main" disabled={busy}>Link accounts</button>
      {problem && <p className="note" role="alert">{problem}</p>}
    </form>
  );
}
