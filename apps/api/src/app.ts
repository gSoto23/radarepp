import 'reflect-metadata';
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import type { NextFunction, Request, Response } from 'express';
import { AccessController } from './access/access.controller.js';
import { AccessGuard } from './access/access.guard.js';
import { AccessService } from './access/access.service.js';
import { readAccount } from './access/accounts.js';
import { AdministrationController } from './administration/administration.controller.js';
import { ManagersController } from './administration/managers.controller.js';
import { AdministrationService } from './administration/administration.service.js';
import { TeamController } from './administration/team.controller.js';
import { TeamService } from './administration/team.service.js';
import { BillingController } from './billing/billing.controller.js';
import { BillingService } from './billing/billing.service.js';
import { ContractorAccessController } from './contractors/contractor-access.controller.js';
import { ContractorsController } from './contractors/contractors.controller.js';
import { ContractorsService } from './contractors/contractors.service.js';
import { LinkGuard } from './contractors/link.guard.js';
import { CopiesController } from './copies/copies.controller.js';
import { CopiesService } from './copies/copies.service.js';
import { Database } from './db/database.js';
import { ENV, type Env } from './env.js';
import { ErrorsFilter } from './errors.filter.js';
import { EquipmentController } from './equipment/equipment.controller.js';
import { EquipmentService } from './equipment/equipment.service.js';
import { FilesService } from './files/files.service.js';
import {
  EntriesController,
  GatePhonesController,
  StationReviewsController,
  StationSettingsController,
  TrainingPermissionsController,
} from './gate/gate.controller.js';
import { DevicesController } from './gate/devices.controller.js';
import { DevicesService } from './gate/devices.service.js';
import { FacesService } from './gate/faces.service.js';
import { GateAccessController, GateConnectController } from './gate/gate-access.controller.js';
import { GateGuard } from './gate/gate.guard.js';
import { GateService } from './gate/gate.service.js';
import { NoticesService } from './gate/notices.service.js';
import { PhonesService } from './gate/phones.service.js';
import { MarksController } from './gate/marks.controller.js';
import { MarksService } from './gate/marks.service.js';
import { ReviewsService } from './gate/reviews.service.js';
import { StationService } from './gate/station.service.js';
import { TrainingService } from './gate/training.service.js';
import { HealthController } from './health.controller.js';
import { CoursesService } from './induction/courses.service.js';
import { InductionController } from './induction/induction.controller.js';
import { MediaController } from './induction/media.controller.js';
import { MediaService } from './induction/media.service.js';
import { SpeechService } from './induction/speech.service.js';
import { InductionService } from './induction/induction.service.js';
import { WorkerGuard } from './induction/worker.guard.js';
import { WorkerService } from './induction/worker.service.js';
import { MailService } from './mail.service.js';
import { OrdersController } from './orders/orders.controller.js';
import { OrdersService } from './orders/orders.service.js';
import { PeopleController } from './people/people.controller.js';
import { PeopleService } from './people/people.service.js';
import { RosterService } from './people/roster.service.js';
import { CopyService } from './privacy/copy.service.js';
import { OwnRequestsController, RequestsController } from './privacy/privacy.controller.js';
import { RequestsService } from './privacy/requests.service.js';
import { WorkerPhoneGuard } from './profile/phone.guard.js';
import { PinsService } from './profile/pins.service.js';
import { AccidentReportsService } from './accidents/accident-reports.service.js';
import { AccidentsController } from './accidents/accidents.controller.js';
import { AccidentsService } from './accidents/accidents.service.js';
import { BrandController } from './brand/brand.controller.js';
import { BrandService } from './brand/brand.service.js';
import {
  ProfileController,
  EntranceController,
  ProfileSignInController,
  WorkerAccessController,
} from './profile/profile.controller.js';
import { JoinController, JoinsController } from './profile/join.controller.js';
import { JoinService } from './profile/join.service.js';
import { ProfileService } from './profile/profile.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { ErrorLog } from './system/error-log.js';
import { SystemController } from './system/system.controller.js';
import { SystemService } from './system/system.service.js';

@Module({})
class AppModule {
  static with(env: Env, log: ErrorLog): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        HealthController,
        AccessController,
        PeopleController,
        EquipmentController,
        ContractorsController,
        ContractorAccessController,
        InductionController,
        MediaController,
        WorkerAccessController,
        EntranceController,
        ProfileSignInController,
        JoinController,
        JoinsController,
        ProfileController,
        GatePhonesController,
        EntriesController,
        StationReviewsController,
        StationSettingsController,
        TrainingPermissionsController,
        GateConnectController,
        GateAccessController,
        OrdersController,
        ReportsController,
        RequestsController,
        OwnRequestsController,
        AdministrationController,
        MarksController,
        DevicesController,
        BillingController,
        ManagersController,
        TeamController,
        CopiesController,
        AccidentsController,
        BrandController,
        SystemController,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: ErrorLog, useValue: log },
        Database,
        FilesService,
        MailService,
        AccessService,
        EquipmentService,
        InductionService,
        MediaService,
        SpeechService,
        CoursesService,
        PinsService,
        PeopleService,
        ContractorsService,
        RosterService,
        LinkGuard,
        WorkerService,
        WorkerGuard,
        ProfileService,
        WorkerPhoneGuard,
        PhonesService,
        StationService,
        FacesService,
        TrainingService,
        MarksService,
        DevicesService,
        ReviewsService,
        NoticesService,
        GateService,
        GateGuard,
        OrdersService,
        ReportsService,
        RequestsService,
        JoinService,
        CopyService,
        AdministrationService,
        TeamService,
        BillingService,
        CopiesService,
        AccidentsService,
        BrandService,
        AccidentReportsService,
        SystemService,
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ErrorsFilter },
      ],
    };
  }
}

/** An email, a password or a code. */
const MAX_ACCESS_BYTES = 16 * 1024;

/** Better Auth reads whatever arrives, from anyone. Without this, one request fills the memory. */
function onlySmall(request: Request, response: Response, next: NextFunction): void {
  const { 'content-length': length = '0', 'transfer-encoding': unknownLength } = request.headers;
  if (unknownLength === undefined && Number(length) <= MAX_ACCESS_BYTES) next();
  else response.status(413).set('Connection', 'close').end();
}

/** PostgreSQL cannot keep this character in a text. */
function withoutNull(_: string, value: unknown): unknown {
  if (typeof value === 'string' && value.includes('\0')) throw new Error('Unexpected character');
  return value;
}

export async function createApp(env: Env): Promise<NestExpressApplication> {
  const log = new ErrorLog();
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(env, log), {
    logger: log,
    // Better Auth reads the raw request, so nothing may parse the body before it.
    bodyParser: false,
  });
  app.disable('x-powered-by');
  app.setGlobalPrefix('api');
  app.use(readAccount);
  app.use('/api/auth', onlySmall, toNodeHandler(app.get(AccessService).auth));
  // Room for a spreadsheet of 2000 people. A route that takes a file reads it itself.
  app.useBodyParser('json', { limit: '1mb', reviver: withoutNull });
  // A video sent from a plant with a weak signal takes longer than the five minutes of Node.
  app.getHttpServer().requestTimeout = 15 * 60_000;
  app.enableShutdownHooks();
  return app;
}
