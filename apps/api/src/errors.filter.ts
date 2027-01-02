import {
  type ArgumentsHost,
  Catch,
  HttpException,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';
import { describeError, isPoolFull } from './db/errors.js';

interface Route {
  path: string;
}

/** What nobody expected. The records say what failed, and never whose data it was. */
@Catch()
export class ErrorsFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('Errors');

  override catch(error: unknown, host: ArgumentsHost): void {
    // Those from Express, like a body that is too large, also bring their own answer.
    if (error instanceof HttpException || this.isHttpError(error)) {
      super.catch(error, host);
      return;
    }
    if (isPoolFull(error)) {
      this.logger.warn('Too many requests at once: one was asked to come back later');
      host.switchToHttp().getResponse<Response>().setHeader('Retry-After', '10');
      super.catch(new ServiceUnavailableException(), host);
      return;
    }
    // As the server knows it, like `/api/people/:id`: the real address says who it was about.
    const { method, route } = host.switchToHttp().getRequest<{ method: string; route?: Route }>();
    this.logger.error(`${method} ${route?.path ?? 'before any route'}`, describeError(error));
    super.catch(new InternalServerErrorException(), host);
  }
}
