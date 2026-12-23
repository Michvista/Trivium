import { randomUUID } from 'node:crypto';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

declare module 'express-serve-static-core' {
  interface Request {
    id: string;
  }
}

const log = new Logger('Http');

/** Gives every request an ID and logs one line when it finishes. */
export function requestLog(req: Request, res: Response, next: NextFunction): void {
  req.id = randomUUID().slice(0, 8);
  res.setHeader('X-Request-Id', req.id);
  const started = performance.now();
  res.on('finish', () => {
    // The path only. Query strings can carry signed download tokens.
    log.log(`${req.id} ${req.method} ${req.path} ${res.statusCode} ${Math.round(performance.now() - started)}ms`);
  });
  next();
}

/** Every REST error looks like `{ code, message, requestId }`. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    // GraphQL formats its own errors.
    if (host.getType<string>() !== 'http') throw error;
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    if (status >= 500) log.error(`${request.id} ${error instanceof Error ? error.stack : error}`);

    const body = error instanceof HttpException ? error.getResponse() : null;
    const given = typeof body === 'object' && body !== null ? (body as { code?: string; message?: string }) : {};
    if (response.headersSent) return void response.end();
    response.status(status).json({
      code: given.code ?? (status >= 500 ? 'INTERNAL' : 'REQUEST_FAILED'),
      message: status >= 500 && !given.code ? 'Something went wrong on our side.' : String(given.message ?? 'Request failed.'),
      requestId: request.id,
    });
  }
}
