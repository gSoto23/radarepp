import { Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import type { AccountErrors, System, SystemErrors } from '@radarepp/schema';
import { AlsoForTeam, ForAdministrators } from '../access/access.guard.js';
import { SystemService } from './system.service.js';

/** How the platform is doing. No account can enter here. */
@ForAdministrators()
@Controller('administration/system')
export class SystemController {
  constructor(@Inject(SystemService) private readonly system: SystemService) {}

  @AlsoForTeam('support')
  @Get()
  status(): Promise<System> {
    return this.system.status();
  }

  @AlsoForTeam('support')
  @Get('errors')
  errors(): Promise<SystemErrors> {
    return this.system.errors();
  }

  @AlsoForTeam('support')
  @Get('accounts/:id/errors')
  accountErrors(@Param('id', ParseUUIDPipe) id: string): Promise<AccountErrors> {
    return this.system.accountErrors(id);
  }

  @AlsoForTeam('support')
  @Put('errors/:id/resolved')
  @HttpCode(204)
  resolve(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.system.resolve(id);
  }
}
