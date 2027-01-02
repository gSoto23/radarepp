import { ConsoleLogger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { describeError } from '../db/errors.js';

export interface Failure {
  source: string;
  title: string;
  detail: string;
  times: number;
  firstAt: Date;
  lastAt: Date;
}

/** Different ones that wait to be saved. With more, the records of the server still have them. */
const MOST = 200;
const MAX_TITLE = 300;
const MAX_DETAIL = 6000;

/** A library may put in its message what it was working with. */
export const withoutData = (text: string): string =>
  text
    .replace(/[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/g, '[correo]')
    .replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi, '[id]')
    // A name of the database goes in quotes too, but never with a space.
    .replace(/"[^"\n]*"/g, (quoted) => (/^"[\w.$-]*"$/.test(quoted) ? quoted : '"[texto]"'))
    .replace(/(?<![\w.:])\+?\d[\d -]{5,}\d(?!\w|\.\d)/g, '[número]');

const firstLine = (text: string) => text.split('\n', 1)[0] ?? '';

/** The records of the server, as always, and a count of what failed for who runs the platform. */
export class ErrorLog extends ConsoleLogger {
  private waiting = new Map<string, Failure>();

  constructor() {
    super({ logLevels: ['error', 'warn'] });
  }

  override error(message: unknown, ...rest: unknown[]): void {
    super.error(message, ...(rest as [string?, string?]));
    this.count(message, rest);
  }

  override warn(message: unknown, ...rest: unknown[]): void {
    super.warn(message, ...(rest as [string?]));
    this.count(message, rest);
  }

  /** What is new since the last time. */
  take(): Map<string, Failure> {
    const taken = this.waiting;
    this.waiting = new Map();
    return taken;
  }

  /** Those that could not be saved wait for the next time. */
  giveBack(failures: Map<string, Failure>): void {
    for (const [fingerprint, failure] of failures) this.add(fingerprint, failure);
  }

  /** Who tells it always goes last, and what happened may go in between. */
  private count(message: unknown, rest: unknown[]): void {
    const told = rest.filter((one) => typeof one === 'string');
    const source = told.at(-1) ?? '';
    const text = withoutData(typeof message === 'string' ? message : describeError(message));
    const more = told.length > 1 ? withoutData(told[0] ?? '') : '';
    const now = new Date();
    const fingerprint = createHash('sha256')
      .update([source, firstLine(text), firstLine(more)].join('\n'))
      .digest('hex');
    this.add(fingerprint, {
      source,
      title: firstLine(text).slice(0, MAX_TITLE),
      detail: (more || text).slice(0, MAX_DETAIL),
      times: 1,
      firstAt: now,
      lastAt: now,
    });
  }

  private add(fingerprint: string, failure: Failure): void {
    const known = this.waiting.get(fingerprint);
    if (known) {
      known.times += failure.times;
      if (failure.firstAt < known.firstAt) known.firstAt = failure.firstAt;
      if (failure.lastAt > known.lastAt) known.lastAt = failure.lastAt;
    } else if (this.waiting.size < MOST) this.waiting.set(fingerprint, failure);
  }
}
