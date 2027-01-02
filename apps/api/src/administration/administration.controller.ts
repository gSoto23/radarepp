import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  type CompanyActivity,
  type Companies,
  type CompanyInput,
  companyInputSchema,
  type ManagerInput,
  managerInputSchema,
  managerRoleSchema,
  type NoteInput,
  noteInputSchema,
  type Notes,
  type Role,
} from '@radarepp/schema';
import { AlsoForTeam, CurrentPlatformUser, ForAdministrators } from '../access/access.guard.js';
import type { PlatformUser } from '../access/access.service.js';
import { Validate } from '../validate.js';
import { AdministrationService } from './administration.service.js';

@ForAdministrators()
@Controller('administration')
export class AdministrationController {
  constructor(
    @Inject(AdministrationService) private readonly administration: AdministrationService,
  ) {}

  @AlsoForTeam('support')
  @Get('companies')
  list(): Promise<Companies> {
    return this.administration.list();
  }

  @AlsoForTeam('support')
  @Get('activity')
  activity(): Promise<CompanyActivity> {
    return this.administration.activity();
  }

  @AlsoForTeam('support')
  @Get('companies/:id/notes')
  notes(@Param('id', ParseUUIDPipe) id: string): Promise<Notes> {
    return this.administration.notes(id);
  }

  @AlsoForTeam('support')
  @Post('companies/:id/notes')
  @HttpCode(204)
  addNote(
    @CurrentPlatformUser() { name }: PlatformUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(noteInputSchema)) { text }: NoteInput,
  ): Promise<void> {
    return this.administration.addNote(id, text, name);
  }

  @AlsoForTeam('support')
  @Delete('notes/:id')
  @HttpCode(204)
  removeNote(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.administration.removeNote(id);
  }

  @Post('companies')
  async add(@Body(new Validate(companyInputSchema)) input: CompanyInput) {
    return { id: await this.administration.save(input) };
  }

  @Put('companies/:id')
  async change(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(companyInputSchema)) input: CompanyInput,
  ) {
    return { id: await this.administration.save(input, id) };
  }

  @Post('companies/:id/managers')
  @HttpCode(204)
  addManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(managerInputSchema)) input: ManagerInput,
  ): Promise<void> {
    return this.administration.addManager(id, input);
  }

  @AlsoForTeam('support')
  @Post('managers/:id/invitation')
  @HttpCode(204)
  invite(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.administration.invite(id);
  }

  @Put('managers/:id')
  @HttpCode(204)
  setRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(managerRoleSchema)) { role }: { role: Role },
  ): Promise<void> {
    return this.administration.setRole(id, role);
  }

  @Delete('managers/:id')
  @HttpCode(204)
  removeManager(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.administration.removeManager(id);
  }
}
