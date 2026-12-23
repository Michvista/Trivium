import { HttpException } from '@nestjs/common';

/** Every error the API returns has this shape: `{ code, message }`. */
export class ApiError extends HttpException {
  constructor(status: number, code: string, message: string) {
    super({ code, message }, status);
  }
}
