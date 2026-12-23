import type { User } from '#lib/types.ts';

declare global {
  namespace App {
    interface Locals {
      /** The login cookies to send on to the API. */
      cookie: string;
      user: User | null;
    }
    interface Error {
      code?: string;
    }
  }
}
export {};
