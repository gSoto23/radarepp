import {
  type AccountActivity,
  bill,
  type Billing,
  type Company,
  type Device,
  isCharged,
  money,
} from '@radarepp/schema';
import type { ReactNode } from 'react';
import { isOwed, left, sums } from './Billing.js';
import { today } from './dates.js';
import { isStation } from './Devices.js';
import { idleDays, pendingSteps } from './Follow.js';
import { Sign } from './signs.js';

type Standing = 'stop' | 'do' | 'go' | 'off';
const ORDER: Standing[] = ['stop', 'do', 'go', 'off'];

interface Account extends Company {
  users: number | undefined;
  /** What this month adds up to today. */
  month: string;
  owed: string;
  stations: number;
  standing: Standing;
  /** What someone has to do about it. The most urgent goes first. */
  reasons: string[];
}

/** Puts together what each part knows about an account. */
export function accountsOf(
  companies: Company[],
  billing?: Billing,
  devices: Device[] = [],
  activity: AccountActivity[] = [],
): Account[] {
  const month = today().slice(0, 7);
  return companies
    .map((company): Account => {
      const { id, active } = company;
      const account = billing?.accounts.find((one) => one.id === id);
      const charges = billing?.charges.filter(({ companyId }) => companyId === id) ?? [];
      const own = devices.filter(({ companyId }) => companyId === id);
      const agreement = account?.agreement;
      const use = activity.find(({ companyId }) => companyId === id);
      const idle = use && idleDays(use);
      const urgent = [
        charges.some(({ status }) => status === 'overdue') && 'Tiene un cobro vencido',
        own.some(({ status }) => status === 'stopped') && 'Una estación no responde',
      ].filter((text) => text !== false);
      const later = [
        own.some(({ status }) => status === 'failing') && 'Una estación necesita atención',
        account && !agreement && 'Sin precio',
        use && use.pending.length > 0 && pendingSteps(use.pending.length),
        idle && `Sin uso hace ${idle} días`,
      ].filter((text) => typeof text === 'string');
      const reasons = active ? [...urgent, ...later] : [];
      return {
        ...company,
        users: account && account.users.plant + account.users.contractors,
        month:
          account && agreement && isCharged(agreement, month)
            ? money(bill(agreement, account.users).total, agreement.prices.currency)
            : '–',
        owed: charges.some(isOwed) ? sums(left(charges.filter(isOwed))) : '–',
        stations: own.filter(isStation).length,
        standing: !active ? 'off' : urgent.length > 0 ? 'stop' : later.length > 0 ? 'do' : 'go',
        reasons,
      };
    })
    .sort(
      (a, b) =>
        ORDER.indexOf(a.standing) - ORDER.indexOf(b.standing) || a.name.localeCompare(b.name, 'es'),
    );
}

export const signOf: Record<Standing, ReactNode> = {
  stop: <Sign tone="stop" show="cross" size={36} />,
  do: <Sign tone="do" show="document" size={34} />,
  go: <Sign tone="go" show="check" size={32} label="Al día" />,
  off: <span className="quiet phone-only" />,
};
