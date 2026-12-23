import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiError } from '../common/api-error.js';
import type { Role, User } from '../generated/client.js';
import { Sessions } from './sessions.js';

const ROLES = 'auth:roles';
type WithUser = Request & { user?: User };

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [key, value] = part.trim().split('=');
    if (key === name && value) return decodeURIComponent(value);
  }
  return undefined;
}

/** The web sends a cookie. The mini app sends a bearer token. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly sessions: Sessions,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WithUser>();
    const [scheme, bearer] = (request.headers.authorization ?? '').split(' ');
    const token = scheme === 'Bearer' ? bearer : readCookie(request, 'access');
    const user = token ? await this.sessions.userFrom(token) : null;
    if (!user) throw new ApiError(401, 'LOGIN_REQUIRED', 'Log in first.');

    const roles = this.reflector.get<Role[]>(ROLES, context.getHandler());
    if (roles.length > 0 && !roles.includes(user.role)) {
      throw new ApiError(403, 'NOT_ALLOWED', `This needs a ${roles.join(' or ').toLowerCase()} account.`);
    }
    request.user = user;
    return true;
  }
}

/** `@Auth()` needs any login. `@Auth('CREATOR')` needs that role. */
export const Auth = (...roles: Role[]) => applyDecorators(SetMetadata(ROLES, roles), UseGuards(AuthGuard));

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): User => context.switchToHttp().getRequest<WithUser>().user!,
);
