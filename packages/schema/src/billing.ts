import { z } from 'zod';
import { daySchema } from './equipment.js';

/** Céntimos or cents, so nothing is ever rounded. */
const amountSchema = z.int().min(0).max(1_000_000_000_000);

export const currencySchema = z.enum(['CRC', 'USD']);
export type Currency = z.infer<typeof currencySchema>;

/** The month after the largest tier costs the same as that one, until it is negotiated. */
export const pricesSchema = z.object({
  currency: currencySchema,
  /** What a month costs with up to that many active users. */
  tiers: z
    .array(z.object({ upTo: z.int().min(1).max(100_000), price: amountSchema }))
    .min(1)
    .max(12)
    .refine((tiers) => tiers.every(({ upTo }, i) => upTo > (tiers[i - 1]?.upTo ?? 0))),
  /** A month of review by a guard with a phone, whatever the number of phones. */
  guard: amountSchema,
  /** A month of each RADAR station. */
  station: amountSchema,
});
export type Prices = z.infer<typeof pricesSchema>;

/** The suggested prices, and when a charge is due. */
export const billingSettingsSchema = z.object({
  prices: pricesSchema,
  /** Days to pay, from the day the charge is made. */
  dueDays: z.int().min(1).max(60),
  /** Days before it is due to remind it. */
  noticeDays: z.int().min(1).max(30),
});
export type BillingSettings = z.infer<typeof billingSettingsSchema>;

/** What was negotiated with one account. */
export const agreementSchema = z.object({
  prices: pricesSchema,
  /** Pays for the review by a guard with a phone. */
  guard: z.boolean(),
  /** RADAR stations it pays for. */
  stations: z.int().min(0).max(200),
  /** A year is charged at once, by the users of its first month. */
  every: z.enum(['month', 'year']),
  /** The first month that is charged, as `2026-12`. */
  startsOn: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
  /** Who gets the notices. Empty: the managers of safety. */
  email: z.union([z.literal(''), z.string().trim().toLowerCase().pipe(z.email().max(200))]),
});
export type Agreement = z.infer<typeof agreementSchema>;

/** Active users of a month: whoever could enter on any of its days. */
const usersSchema = z.object({ plant: z.int(), contractors: z.int() });
export type Users = z.infer<typeof usersSchema>;

const linesSchema = z.array(
  z.object({
    concept: z.enum(['users', 'guard', 'station']),
    quantity: z.int(),
    amount: amountSchema,
  }),
);
export type BillLine = z.infer<typeof linesSchema>[number];

/** Whether a charge starts in that month. */
export const isCharged = ({ every, startsOn }: Agreement, month: string) =>
  month >= startsOn && (every === 'month' || month.slice(5) === startsOn.slice(5));

/** What each charge costs. The server makes it and the screen shows it before saving. */
export function bill({ prices, guard, stations, every }: Agreement, { plant, contractors }: Users) {
  const users = plant + contractors;
  const tier = prices.tiers.find(({ upTo }) => users <= upTo) ?? prices.tiers.at(-1);
  const months = every === 'year' ? 12 : 1;
  const lines: BillLine[] = [
    { concept: 'users', quantity: users, amount: months * (tier?.price ?? 0) },
  ];
  if (guard) lines.push({ concept: 'guard', quantity: 1, amount: months * prices.guard });
  if (stations > 0) {
    lines.push({
      concept: 'station',
      quantity: stations,
      amount: months * stations * prices.station,
    });
  }
  return { lines, total: lines.reduce((sum, { amount }) => sum + amount, 0) };
}

export const paymentInputSchema = z.object({
  amount: amountSchema.min(1),
  paidOn: daySchema,
  method: z.enum(['transfer', 'sinpe', 'card', 'cash', 'other']),
});
export type PaymentInput = z.infer<typeof paymentInputSchema>;

/** The number of the invoice, which is made in another system. */
export const invoiceSchema = z.object({ invoice: z.string().trim().max(60) });

const chargeSchema = z.object({
  id: z.uuid(),
  companyId: z.uuid(),
  /** The first one, when it is a year. */
  month: agreementSchema.shape.startsOn,
  every: agreementSchema.shape.every,
  users: usersSchema,
  currency: currencySchema,
  lines: linesSchema,
  total: amountSchema,
  paid: amountSchema,
  dueOn: daySchema,
  invoice: z.string(),
  status: z.enum(['open', 'soon', 'overdue', 'paid', 'void']),
  payments: z.array(paymentInputSchema.extend({ id: z.uuid() })),
});
export type Charge = z.infer<typeof chargeSchema>;

/** Everything about money, for who runs the platform. */
export const billingSchema = z.object({
  settings: billingSettingsSchema,
  accounts: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      active: z.boolean(),
      /** So far this month. */
      users: usersSchema,
      agreement: agreementSchema.nullable(),
    }),
  ),
  /** Those that are owed, and all of the last twelve months. The newest first. */
  charges: z.array(chargeSchema),
});
export type Billing = z.infer<typeof billingSchema>;

export const money = (amount: number, currency: Currency) =>
  new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);

/** `diciembre de 2026` */
export const monthName = (month: string) =>
  new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    Date.parse(`${month}-01T00:00:00Z`),
  );

/** What a charge covers: `diciembre de 2026`, or the year that starts then. */
export const periodName = ({ month, every }: Pick<Charge, 'month' | 'every'>) =>
  every === 'year' ? `un año desde ${monthName(month)}` : monthName(month);
