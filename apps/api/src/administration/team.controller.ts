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
  type Team,
  type TeamInput,
  teamInputSchema,
  type TeamRole,
  teamRoleInputSchema,
} from '@radarepp/schema';
import { ForAdministrators } from '../access/access.guard.js';
import { Validate } from '../validate.js';
import { TeamService } from './team.service.js';

/** Who helps to run the platform. Nobody of the team can open it, so nobody raises their access. */
@ForAdministrators()
@Controller('administration/team')
export class TeamController {
  constructor(@Inject(TeamService) private readonly team: TeamService) {}

  @Get()
  read(): Promise<Team> {
    return this.team.read();
  }

  @Post()
  @HttpCode(204)
  add(@Body(new Validate(teamInputSchema)) input: TeamInput): Promise<void> {
    return this.team.add(input);
  }

  @Post(':id/invitation')
  @HttpCode(204)
  invite(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.team.invite(id);
  }

  @Put(':id')
  @HttpCode(204)
  setRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(teamRoleInputSchema)) { role }: { role: TeamRole },
  ): Promise<void> {
    return this.team.setRole(id, role);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.team.remove(id);
  }
}
