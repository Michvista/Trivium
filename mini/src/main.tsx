import { createRoot } from 'react-dom/client';
import { login } from './api.ts';
import { App } from './App.tsx';
import './style.css';
import { telegram } from './telegram.ts';

const root = createRoot(document.getElementById('root')!);
const fakes = import.meta.env.VITE_FAKES_URL as string | undefined;

async function start() {
  if (fakes && !window.Telegram?.WebApp.initData) await (await import('./fake-telegram.ts')).pretend(fakes);
  if (!window.Telegram?.WebApp.initData) {
    return root.render(<p className="full">This page only works inside Telegram.</p>);
  }
  telegram().ready();
  telegram().expand();
  try {
    await login();
    const start = new URLSearchParams(location.search).get('page') === 'purchases' ? 'purchases' : 'shop';
    root.render(<App start={start} />);
  } catch (error) {
    root.render(
      <div className="full">
        <p>{(error as Error).message}</p>
        <button className="main" onClick={() => void start()}>Try again</button>
      </div>,
    );
  }
}
void start();
