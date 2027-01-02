import {
  ForbiddenException,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { LINK_HEADER, type TeamRole } from '@radarepp/schema';
import type { Request } from 'express';
import { AccessService, type Manager, type PlatformUser } from './access.service.js';

type ManagerRequest = Request & { manager: Manager; platformUser: PlatformUser };

const PUBLIC = Symbol('PUBLIC');

const ADMINISTRATORS = Symbol('ADMINISTRATORS');

const TEAM = Symbol('TEAM');

const WAREHOUSE = Symbol('WAREHOUSE');

/** Opens a route, or all of a controller, to anyone. Without it, a route needs a session and a company. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Only for who runs the platform, with the second step. A manager cannot enter. */
export const ForAdministrators = () => SetMetadata(ADMINISTRATORS, true);

/** Also for those of the team. Without it, a route of the platform is only for an administrator. */
export const AlsoForTeam = (...roles: TeamRole[]) => SetMetadata(TEAM, roles);

/** Also for a manager of the warehouse. Without it, a route is only for the ones of safety. */
export const AlsoForWarehouse = () => SetMetadata(WAREHOUSE, true);

export const CurrentManager = createParamDecorator(
  (_: unknown, context): Manager => context.switchToHttp().getRequest<ManagerRequest>().manager,
);

/** Only in a route of the platform. */
export const CurrentPlatformUser = createParamDecorator(
  (_: unknown, context): PlatformUser =>
    context.switchToHttp().getRequest<ManagerRequest>().platformUser,
);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AccessService) private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const marked = (key: symbol) =>
      this.reflector.getAllAndOverride<boolean | undefined>(key, [
        context.getHandler(),
        context.getClass(),
      ]);
    const request = context.switchToHttp().getRequest<ManagerRequest>();
    if (marked(PUBLIC)) {
      // Whatever the link opens, it opens only at the address of its company.
      const link = request.get(LINK_HEADER);
      if (link && !(await this.access.opensHere(link, request.headers))) {
        throw new UnauthorizedException();
      }
      return true;
    }
    if (marked(ADMINISTRATORS)) {
      const user = await this.access.identifyInPlatform(request.headers);
      const team = this.reflector.get<TeamRole[] | undefined>(TEAM, context.getHandler()) ?? [];
      if (user.access !== 'administrator' && !team.includes(user.access)) {
        throw new ForbiddenException();
      }
      request.platformUser = user;
      return true;
    }
    request.manager = await this.access.identify(request.headers);
    if (request.manager.role !== 'safety' && !marked(WAREHOUSE)) throw new ForbiddenException();
    return true;
  }
}
