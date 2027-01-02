import {
  type AccountActivity,
  bill,
  type Billing,
  companiesSchema,
  isCharged,
  trainingQueueSchema,
} from '@radarepp/schema';
import { useState } from 'react';
import { Link } from 'react-router';
import { accountsOf, signOf } from './accounts.js';
import { useData, useRepeated } from './api.js';
import { Banner } from './Banner.js';
import { isOwed, left, sums, useBilling } from './Billing.js';
import { longDay, today } from './dates.js';
import { isWrong, useDevices } from './Devices.js';
import { useActivity } from './Follow.js';
import { Waiting } from './Shell.js';
import { useSystem, useSystemErrors } from './System.js';
import { Task } from './Today.js';

const REFRESH = 60_000;
/** The first ones fit in a screen. The rest shows when asked. */
const FIRST = 10;

/** What needs someone of the platform today. */
export function Home() {
  const companies = useData(companiesSchema, '/administration/companies');
  const billing = useBilling();
  const devices = useDevices();
  const activity = useActivity();
  const training = useData(trainingQueueSchema, '/administration/training');
  const errors = useSystemErrors();
  const system = useSystem();
  const [all, setAll] = useState(false);
  useRepeated(devices.reload, REFRESH);
  useRepeated(errors.reload, REFRESH);
  useRepeated(system.reload, REFRESH);

  const parts = [companies, billing, devices, activity, training, errors, system];
  if (
    !companies.data ||
    !billing.data ||
    !devices.data ||
    !activity.data ||
    !training.data ||
    !errors.data ||
    !system.data
  ) {
    const failed = parts.filter(({ error }) => error !== undefined);
    return (
      <>
        <Banner title="Inicio" drawing="controls">
          {longDay(today())}
        </Banner>
        <Waiting
          error={failed[0]?.error}
          onRetry={async () => {
            await Promise.all(failed.map(({ reload }) => reload()));
          }}
        />
      </>
    );
  }

  const accounts = accountsOf(
    companies.data.companies,
    billing.data,
    devices.data.devices,
    activity.data.accounts,
  );
  const pending = accounts.filter(({ reasons }) => reasons.length > 0);
  const shown = all ? pending : pending.slice(0, FIRST);
  const count = {
    checks: system.data.checks.filter(({ state }) => state === 'failing' || state === 'warning')
      .length,
    errors: errors.data.errors.length,
    late: billing.data.charges.filter(({ status }) => status === 'overdue').length,
    devices: devices.data.devices.filter(isWrong).length,
    free: billing.data.accounts.filter((one) => one.active && !one.agreement).length,
    photos: training.data.waiting,
  };
  const waiting = Object.values(count).some((one) => one > 0);

  return (
    <>
      <Banner title="Inicio" drawing="controls">
        {longDay(today())}
      </Banner>
      {waiting && (
        <section className="tasks" aria-label="Por hacer">
          <h2>Por hacer</h2>
          <div>
            <Task tone="stop" count={count.checks} to="/configuracion/sistema">
              Fallas del sistema
            </Task>
            <Task tone="stop" count={count.errors} to="/configuracion/sistema">
              Errores del sistema
            </Task>
            <Task tone="stop" count={count.late} to="/cobros">
              Cobros vencidos
            </Task>
            <Task tone="warn" count={count.devices} to="/estaciones?ver=problemas">
              Estaciones con problemas
            </Task>
            <Task tone="do" count={count.free} to="/cobros">
              Cuentas sin precio
            </Task>
            <Task tone="do" count={count.photos} to="/fotos">
              Fotos por marcar
            </Task>
          </div>
        </section>
      )}
      <Figures billing={billing.data} activity={activity.data.accounts} />
      <section className="stack">
        <h2>Cuentas por atender</h2>
        {pending.length === 0 ? (
          <p className="muted">
            {accounts.length === 0 ? 'Todavía no hay cuentas.' : 'Todas están al día.'}
          </p>
        ) : (
          <ul className="list" aria-label="Cuentas por atender">
            {shown.map(({ id, name, standing, reasons }) => (
              <li className="line" key={id}>
                {signOf[standing]}
                <span className="grow">
                  <Link className="cover" to={`/cuentas/${id}`}>
                    {name}
                  </Link>
                  <small>{reasons.join('. ')}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="links">
          {shown.length < pending.length && (
            <button
              className="link"
              onClick={() => {
                setAll(true);
              }}
            >
              Mostrar las {pending.length} cuentas
            </button>
          )}
          <Link to="/cuentas">Ver todas las cuentas</Link>
        </div>
      </section>
    </>
  );
}

interface FiguresProps {
  billing: Billing;
  activity: AccountActivity[];
}

/** How big the platform is, and what it brings. Only of the active accounts. */
function Figures({ billing, activity }: FiguresProps) {
  const active = billing.accounts.filter((account) => account.active);
  const ids = new Set(active.map(({ id }) => id));
  const month = today().slice(0, 7);
  const coming = active.flatMap(({ agreement, users }) =>
    agreement && isCharged(agreement, month)
      ? [{ amount: bill(agreement, users).total, currency: agreement.prices.currency }]
      : [],
  );
  const users = active.reduce((sum, one) => sum + one.users.plant + one.users.contractors, 0);
  const scans = activity
    .filter(({ companyId }) => ids.has(companyId))
    .reduce((sum, one) => sum + one.scans, 0);
  const figures = [
    ['Cuentas activas', active.length.toLocaleString('es-CR')],
    ['Usuarios activos', users.toLocaleString('es-CR')],
    ['Revisiones en 7 días', scans.toLocaleString('es-CR')],
    ['Este mes, hasta hoy', sums(coming)],
    ['Por cobrar', sums(left(billing.charges.filter(isOwed)))],
  ] as const;
  return (
    <dl className="totals use">
      {figures.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
