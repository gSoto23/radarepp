import { ConsoleLogger } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { describeError } from '../db/errors.js';

export interface Times {
  times: number;
  firstAt: Date;
  lastAt: Date;
}

export interface Failure extends Times {
  source: string;
  title: string;
  detail: string;
  /** By the address of each one. What is of the platform has none. */
  accounts: Map<string, Times>;
}

/** Different ones that wait to be saved. With more, the records of the server still have them. */
const MOST = 200;
/** Anyone can write an address that does not exist, so they have a limit too. */
const MOST_ACCOUNTS = 500;
const MAX_ADDRESS = 40;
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

const working = new AsyncLocalStorage<string | undefined>();

/** What fails inside of `work`, also later, is of the account of this address. */
export const inAccount = <T>(slug: string | undefined, work: () => T): T => working.run(slug, work);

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
    const slug = working.getStore();
    const once = { times: 1, firstAt: now, lastAt: now };
    const fingerprint = createHash('sha256')
      .update([source, firstLine(text), firstLine(more)].join('\n'))
      .digest('hex');
    this.add(fingerprint, {
      source,
      title: firstLine(text).slice(0, MAX_TITLE),
      detail: (more || text).slice(0, MAX_DETAIL),
      ...once,
      accounts: new Map(slug && slug.length <= MAX_ADDRESS ? [[slug, { ...once }]] : []),
    });
  }

  private add(fingerprint: string, failure: Failure): void {
    const known = this.waiting.get(fingerprint);
    if (known) {
      join(known, failure);
      for (const [slug, times] of failure.accounts) {
        const same = known.accounts.get(slug);
        if (same) join(same, times);
        else if (known.accounts.size < MOST_ACCOUNTS) known.accounts.set(slug, times);
      }
    } else if (this.waiting.size < MOST) this.waiting.set(fingerprint, failure);
  }
}

function join(known: Times, more: Times): void {
  known.times += more.times;
  if (more.firstAt < known.firstAt) known.firstAt = more.firstAt;
  if (more.lastAt > known.lastAt) known.lastAt = more.lastAt;
}
