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
import { LINK_HEADER } from '@radarepp/schema';
import type { Request } from 'express';
import { AccessService, type Administrator, type Manager } from './access.service.js';

type ManagerRequest = Request & { manager: Manager; administrator: Administrator };

const PUBLIC = Symbol('PUBLIC');

const ADMINISTRATORS = Symbol('ADMINISTRATORS');

const WAREHOUSE = Symbol('WAREHOUSE');

/** Opens a route, or all of a controller, to anyone. Without it, a route needs a session and a company. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Only for who runs the platform, with the second step. A manager cannot enter. */
export const ForAdministrators = () => SetMetadata(ADMINISTRATORS, true);

/** Also for a manager of the warehouse. Without it, a route is only for the ones of safety. */
export const AlsoForWarehouse = () => SetMetadata(WAREHOUSE, true);

export const CurrentManager = createParamDecorator(
  (_: unknown, context): Manager => context.switchToHttp().getRequest<ManagerRequest>().manager,
);

/** Only in a route for administrators. */
export const CurrentAdministrator = createParamDecorator(
  (_: unknown, context): Administrator =>
    context.switchToHttp().getRequest<ManagerRequest>().administrator,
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
      request.administrator = await this.access.requireAdministrator(request.headers);
      return true;
    }
    request.manager = await this.access.identify(request.headers);
    if (request.manager.role !== 'safety' && !marked(WAREHOUSE)) throw new ForbiddenException();
    return true;
  }
}
