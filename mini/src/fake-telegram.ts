import type { WebApp } from './telegram.ts';

/** Stands in for the Telegram app during development. Only loaded when VITE_FAKES_URL is set. */
export async function pretend(fakes: string): Promise<void> {
  const id = Number(new URLSearchParams(location.search).get('as') ?? 900001);
  const { initData } = await (await fetch(`${fakes}/init-data?id=${id}`)).json();
  const back = document.createElement('button');
  back.textContent = 'Back';
  back.style.cssText = 'position:fixed;top:0;left:0;right:0;height:40px;border:0;background:#e6e6e6;color:#111;text-align:left;padding:0 16px;font:15px system-ui;z-index:9';
  back.hidden = true;
  document.body.append(back);
  const showBack = (on: boolean) => {
    back.hidden = !on;
    document.body.style.paddingTop = on ? '40px' : '';
  };

  const app: WebApp = {
    initData,
    ready() {},
    expand() {},
    openLink: (url) => void window.open(url, '_blank'),
    BackButton: {
      show: () => showBack(true),
      hide: () => showBack(false),
      onClick: (run) => back.addEventListener('click', run),
      offClick: (run) => back.removeEventListener('click', run),
    },
    async openInvoice(url, done) {
      const { title, amount } = await (await fetch(url)).json();
      const sheet = document.createElement('dialog');
      sheet.style.cssText = 'border:0;padding:24px;font:16px system-ui;text-align:center;width:min(320px,90vw)';
      const text = document.createElement('p');
      text.textContent = `Fake Telegram: ${title}`;
      sheet.append(text);
      const option = (label: string, run: () => Promise<void> | void) => {
        const button = document.createElement('button');
        button.textContent = label;
        button.style.cssText = 'display:block;width:100%;padding:12px;margin-top:8px;font:inherit';
        button.onclick = async () => {
          sheet.remove();
          await run();
        };
        sheet.append(button);
      };
      option(`Pay ${amount} Stars`, async () => {
        const response = await fetch(`${url}/pay`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ telegramId: id }),
        });
        const { status, error } = await response.json();
        if (error) alert(error);
        done(status);
      });
      option('Fail', () => done('failed'));
      option('Close', () => done('cancelled'));
      document.body.append(sheet);
      sheet.showModal();
    },
  };
  window.Telegram = { WebApp: app };
}
