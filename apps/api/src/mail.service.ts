import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV, type Env } from './env.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Plain text: it reads well anywhere and brings nothing from outside. */
@Injectable()
export class MailService implements OnApplicationShutdown {
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(@Inject(ENV) env: Pick<Env, 'SMTP_URL' | 'MAIL_FROM'>) {
    this.transport = createTransport(env.SMTP_URL);
    this.from = env.MAIL_FROM;
  }

  async send(mail: Mail): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...mail });
  }

  /** Enters the mail server and sends nothing. */
  async ping(): Promise<void> {
    await this.transport.verify();
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
