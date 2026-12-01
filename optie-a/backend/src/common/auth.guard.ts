import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../schemas/user.schema';
import { IS_PUBLIC, ROLES_KEY } from './auth-user';
import { Role } from './constants';

/** Dutch wording for the error message ("Dit kan enkel ..."). */
const ROLE_TEXT: Record<Role, string> = { sales: 'verkopers', management: 'de directie', admin: 'de beheerder' };

/**
 * Global guard: every route needs a valid JWT, except routes marked @Public().
 * The user is read from the database on every request, so a deactivated account
 * or a changed role takes effect immediately, not only when the token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const [scheme, token] = String(req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Niet ingelogd');
    let payload: { sub: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Sessie verlopen, log opnieuw in');
    }
    const user = await this.users.findById(payload.sub).lean();
    if (!user || user.active === false) throw new UnauthorizedException('Je account is niet (meer) actief');
    req.user = { id: String(user._id), name: user.name, email: user.email, role: user.role };

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException(`Dit kan enkel ${roles.map((r) => ROLE_TEXT[r]).join(' of ')}.`);
    }
    return true;
  }
}
