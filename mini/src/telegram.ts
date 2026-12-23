export type InvoiceStatus = 'paid' | 'cancelled' | 'failed' | 'pending';

/** The parts of Telegram's WebApp object we use. */
export interface WebApp {
  initData: string;
  ready(): void;
  expand(): void;
  openInvoice(url: string, done: (status: InvoiceStatus) => void): void;
  openLink(url: string): void;
  BackButton: { show(): void; hide(): void; onClick(run: () => void): void; offClick(run: () => void): void };
  HapticFeedback?: { notificationOccurred(kind: 'success' | 'error'): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp: WebApp };
  }
}
export const telegram = () => window.Telegram!.WebApp;
