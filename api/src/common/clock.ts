import { Injectable } from '@nestjs/common';

/** The server's clock. Tests move it; the browser never gets a say. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
