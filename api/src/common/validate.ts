import type { z } from 'zod';
import { ApiError } from './api-error.js';

/** Reads a request body, or answers 400 naming the first thing that's wrong. */
export function read<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  // Our own messages are full sentences and already say which field they mean.
  const message = issue.message.endsWith('.') ? issue.message : [issue.path.join('.'), issue.message].filter(Boolean).join(': ');
  throw new ApiError(400, 'BAD_REQUEST', message);
}
