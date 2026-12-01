import { createParamDecorator, ExecutionContext, NotFoundException, SetMetadata } from '@nestjs/common';
import { Types } from 'mongoose';
import { Role } from './constants';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export const IS_PUBLIC = 'isPublic';
/** Route without login (only /auth/login). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
/** Route only for these roles, e.g. @Roles('admin'). Checked by the JwtAuthGuard. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/** Management and admin see all customers; a salesperson only their own. */
export const seesAll = (user: AuthUser) => user.role === 'management' || user.role === 'admin';

/**
 * Mongo filter on owner: a salesperson only sees their own records, management and admin see everything.
 * Every service uses this, so the check happens in the backend and not only in the frontend.
 */
export function ownerFilter(user: AuthUser, field = 'owner'): Record<string, unknown> {
  return seesAll(user) ? {} : { [field]: new Types.ObjectId(user.id) };
}

/** Throws 404 when a salesperson requests someone else's record (we do not reveal that it exists). */
export function assertOwner(user: AuthUser, ownerId: unknown, label = 'Record'): void {
  if (seesAll(user)) return;
  const id = ownerId && typeof ownerId === 'object' && '_id' in ownerId ? (ownerId as { _id: unknown })._id : ownerId;
  if (!id || String(id) !== user.id) throw new NotFoundException(`${label} niet gevonden`);
}
