import {
  type Billing,
  billingSchema,
  type Charge,
  type Currency,
  currencySchema,
  money,
  paymentInputSchema,
  type PaymentInput,
  bill,
  isCharged,
  operator,
  periodName,
} from '@radarepp/schema';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { explainError, send, useData } from './api.js';
import { Banner } from './Banner.js';
import { Confirm } from './Confirm.js';
import { today, whenExpires, written } from './dates.js';
import { field, Form } from './Form.js';
import { initials } from './Photo.js';
import { SystemStatus, unsolved, useSystemErrors } from './System.js';
import { AgreementForm, billingPath, BillTable, PriceSettings } from './Prices.js';
import { Back, Waiting } from './Shell.js';
import { Icon, Sign, type Tone } from './signs.js';

export const useBilling = () => useData(billingSchema, billingPath);

const signs = {
  open: { tone: 'do', show: 'other', label: 'Por cobrar' },
  soon: { tone: 'warn', show: 'exclamation', label: 'Por vencer' },
  overdue: { tone: 'stop', show: 'cross', label: 'Vencido' },
  paid: { tone: 'go', show: 'check', label: 'Pagado' },
} as const satisfies Record<string, { tone: Tone; show: string; label: string }>;

const methodNames: Record<PaymentInput['method'], string> = {
  transfer: 'Transferencia',
  sinpe: 'SINPE Móvil',
  card: 'Tarjeta',
  cash: 'Efectivo',
  other: 'Otro',
};

export const isOwed = ({ status }: Charge) => status !== 'paid' && status !== 'void';
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function when({ status, dueOn }: Charge): string {
  if (status === 'void') return 'Anulado';
  if (status === 'paid') return 'Pagado';
  return status === 'overdue'
    ? `Venció el ${written(dueOn)}`
    : `Vence ${whenExpires(dueOn, today())}`;
}

export const left = (charges: Charge[]) =>
  charges.map(({ total, paid, currency }) => ({ amount: total - paid, currency }));

/** Colones and dollars are never added together. */
export function sums(amounts: { amount: number; currency: Currency }[]): string {
  const totals = currencySchema.options.flatMap((currency) => {
    const total = amounts
      .filter((one) => one.currency === currency)
      .reduce((sum, { amount }) => sum + amount, 0);
    return total > 0 ? [money(total, currency)] : [];
  });
  return totals.join(' y ') || 'Nada';
}

const columns = ['Mes', 'Estado', 'Factura'];

/** With the names of the accounts, or inside of one. */
export function ChargeList({ charges, names }: { charges: Charge[]; names?: Map<string, string> }) {
  const heads = names ? columns : columns.slice(1);
  return (
    <div className="table">
      <ul style={{ '--columns': heads.length } as CSSProperties}>
        {charges.length > 0 && (
          <li className="line heads" aria-hidden="true">
            <span />
            {heads.map((name) => (
              <small key={name}>{name}</small>
            ))}
            <span />
          </li>
        )}
        {charges.map((charge) => {
          const { id, companyId, status, total, paid, currency, invoice } = charge;
          const month = capital(periodName(charge));
          return (
            <li key={id} className="line">
              {status !== 'void' && <Sign size={34} {...signs[status]} />}
              <span className="grow">
                <Link className="cover" to={`/cobros/${id}`}>
                  {names ? names.get(companyId) : month}
                </Link>
                <small className="phone-only">
                  {[names && month, when(charge), !invoice && 'Sin factura']
                    .filter(Boolean)
                    .join('. ')}
                </small>
              </span>
              {names && <span className="cell">{month}</span>}
              <span className={`cell ${status === 'overdue' ? 'bad' : ''}`}>{when(charge)}</span>
              <span className="cell">{invoice || 'Sin factura'}</span>
              <span className="amount">
                {money(isOwed(charge) ? total - paid : total, currency)}
              </span>
            </li>
          );
        })}
        {charges.length === 0 && <li className="nobody muted">No hay cobros.</li>}
      </ul>
    </div>
  );
}

const views = {
  '': ['Por cobrar', isOwed],
  pagados: ['Pagados', ({ status }: Charge) => status === 'paid'],
  todos: ['Todos', () => true],
} as const satisfies Record<string, [string, (charge: Charge) => boolean]>;
const isView = (key: string): key is keyof typeof views => key in views;

/** The first thing in the screen of the accounts. */
export function PlatformSummary({ billing }: { billing: Billing }) {
  const active = billing.accounts.filter((account) => account.active);
  const month = today().slice(0, 7);
  const coming = active.flatMap(({ agreement, users }) =>
    agreement && isCharged(agreement, month)
      ? [{ amount: bill(agreement, users).total, currency: agreement.prices.currency }]
      : [],
  );
  return (
    <dl className="totals">
      <div>
        <dt>Este mes, hasta hoy</dt>
        <dd>{sums(coming)}</dd>
      </div>
      <div>
        <dt>Por cobrar</dt>
        <dd>{sums(left(billing.charges.filter(isOwed)))}</dd>
      </div>
    </dl>
  );
}

/** Who owes, how much, and who has no price yet. */
export function Charges() {
  const { data, error, reload } = useBilling();
  const [params, setParams] = useSearchParams();
  const asked = params.get('ver') ?? '';
  const view = isView(asked) ? asked : '';
  const owed = data?.charges.filter(isOwed) ?? [];
  const late = owed.filter(({ status }) => status === 'overdue');
  const without = data?.accounts.filter(({ active, agreement }) => active && !agreement) ?? [];
  return (
    <>
      <Banner title="Cobros" drawing="reports">
        {data &&
          (late.length > 0
            ? `${late.length} ${late.length === 1 ? 'vencido' : 'vencidos'}`
            : 'Nada vencido')}
      </Banner>
      {!data ? (
        <Waiting error={error} onRetry={reload} />
      ) : (
        <>
          <dl className="totals">
            <div>
              <dt>Por cobrar</dt>
              <dd>{sums(left(owed))}</dd>
            </div>
            <div>
              <dt>Vencido</dt>
              <dd className={late.length > 0 ? 'bad' : undefined}>{sums(left(late))}</dd>
            </div>
          </dl>
          <div className={without.length > 0 ? 'with-aside' : 'stack'}>
            <div className="stack charges">
              <div className="chips" role="group" aria-label="Qué cobros">
                {Object.entries(views).map(([key, [name, is]]) => (
                  <button
                    key={key}
                    aria-pressed={key === view}
                    onClick={() => {
                      setParams(key ? { ver: key } : {}, { replace: true });
                    }}
                  >
                    {name} {data.charges.filter(is).length}
                  </button>
                ))}
              </div>
              <ChargeList
                charges={data.charges.filter(views[view][1])}
                names={new Map(data.accounts.map(({ id, name }) => [id, name]))}
              />
              <p className="muted">
                El cobro de cada mes sale el primer día del siguiente. La factura se hace aparte, y
                acá se anota su número.
              </p>
            </div>
            {without.length > 0 && (
              <aside>
                <section className="part stack">
                  <h2>Cuentas sin precio</h2>
                  <p className="muted">No se les cobra nada hasta que les pongás uno.</p>
                  <ul className="list">
                    {without.map(({ id, name }) => (
                      <li key={id}>
                        <Link className="line" to={`/cuentas/${id}/precio`}>
                          <span className="grow">
                            <b>{name}</b>
                          </span>
                          <span className="act">Poner precio</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </aside>
            )}
          </div>
        </>
      )}
    </>
  );
}

export function ChargePage() {
  const { id } = useParams();
  const { data, error, reload } = useBilling();
  const [message, setMessage] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const charge = data?.charges.find((one) => one.id === id);
  if (!charge) {
    return (
      <>
        <Back to="/cobros" />
        <Waiting error={data ? 'Ese cobro ya no existe.' : error} onRetry={reload} />
      </>
    );
  }
  const { companyId, status, currency, invoice, payments, total, paid } = charge;
  const account = data?.accounts.find((one) => one.id === companyId);
  const at = `${billingPath}/charges/${charge.id}`;

  /** Tells what went wrong, for the form that shows it. */
  async function save(work: Promise<unknown>, done: string) {
    try {
      await work;
      setMessage(done);
      return undefined;
    } catch (problem) {
      return explainError(problem);
    } finally {
      await reload();
    }
  }

  return (
    <>
      <Banner title={account?.name ?? ''} back="/cobros" drawing="reports">
        {capital(periodName(charge))}
      </Banner>
      <p role="status">{message}</p>
      <div className="with-aside">
        <div className="stack">
          <section className="stack">
            <div className="line">
              {status !== 'void' && <Sign size={38} {...signs[status]} />}
              <b className="grow">{when(charge)}</b>
            </div>
            <BillTable {...charge} />
            {charge.users.contractors > 0 && (
              <p className="muted">
                De los usuarios, {charge.users.contractors} son de contratistas.
              </p>
            )}
          </section>
          <section className="part stack">
            <h2>Pagos</h2>
            <ul className="list">
              {payments.map((payment) => (
                <li className="line" key={payment.id}>
                  <span className="grow">
                    <b>{money(payment.amount, currency)}</b>
                    <small>
                      {written(payment.paidOn)}, {methodNames[payment.method].toLowerCase()}
                    </small>
                  </span>
                  <button
                    className="link"
                    aria-label={`Quitar el pago de ${money(payment.amount, currency)}`}
                    onClick={() =>
                      void save(
                        send(`${billingPath}/payments/${payment.id}`, undefined, 'DELETE'),
                        'Pago quitado.',
                      ).then((problem) => {
                        if (problem) setMessage(problem);
                      })
                    }
                  >
                    Quitar
                  </button>
                </li>
              ))}
              {payments.length === 0 && <li className="line muted">Todavía no hay pagos.</li>}
            </ul>
            {isOwed(charge) && (
              <PaymentForm
                key={paid}
                owed={total - paid}
                currency={currency}
                onSubmit={(input) => save(send(`${at}/payments`, input), 'Pago anotado.')}
              />
            )}
          </section>
        </div>
        <aside>
          <section className="part stack">
            <h2>Factura</h2>
            <Form
              key={invoice}
              action="Guardar el número"
              onSubmit={(data) =>
                save(send(at, { invoice: field(data, 'invoice') }, 'PUT'), 'Factura guardada.')
              }
            >
              <label>
                Número de factura
                <input name="invoice" defaultValue={invoice} maxLength={60} autoComplete="off" />
              </label>
            </Form>
          </section>
          {isOwed(charge) && paid === 0 && (
            <button
              className="link"
              onClick={() => {
                setCancelling(true);
              }}
            >
              Anular este cobro
            </button>
          )}
          {cancelling && (
            <Confirm
              question={`${account?.name ?? ''} deja de deber ${capital(periodName(charge))}. Queda en el historial como anulado, y no se puede volver a cobrar.`}
              action="Anular el cobro"
              onCancel={() => {
                setCancelling(false);
              }}
              onConfirm={async () => {
                setCancelling(false);
                const problem = await save(send(`${at}/cancel`, {}), 'Cobro anulado.');
                if (problem) setMessage(problem);
              }}
            />
          )}
        </aside>
      </div>
    </>
  );
}

interface PaymentProps {
  owed: number;
  currency: Currency;
  onSubmit: (input: PaymentInput) => Promise<string | undefined>;
}

function PaymentForm({ owed, currency, onSubmit }: PaymentProps) {
  return (
    <Form
      action="Anotar el pago"
      onSubmit={(data) =>
        onSubmit(
          paymentInputSchema.parse({
            amount: Math.round(Number(field(data, 'amount')) * 100),
            paidOn: field(data, 'paidOn'),
            method: field(data, 'method'),
          }),
        )
      }
    >
      <div className="pair">
        <label>
          Monto ({currency === 'CRC' ? '₡' : '$'})
          <input
            name="amount"
            type="number"
            inputMode="decimal"
            min={0.01}
            max={owed / 100}
            step={0.01}
            defaultValue={owed / 100}
            required
          />
        </label>
        <label>
          Día del pago
          <input name="paidOn" type="date" max={today()} defaultValue={today()} required />
        </label>
      </div>
      <label>
        Cómo pagó
        <select name="method">
          {paymentInputSchema.shape.method.options.map((method) => (
            <option key={method} value={method}>
              {methodNames[method]}
            </option>
          ))}
        </select>
      </label>
    </Form>
  );
}

/** The price and what is owed, in the page of one account. */
export function AccountBilling({
  account,
  charges,
}: {
  account: Billing['accounts'][number];
  charges: Charge[];
}) {
  const { id, users, agreement } = account;
  const count = users.plant + users.contractors;
  const largest = agreement?.prices.tiers.at(-1)?.upTo ?? 0;
  return (
    <section className="stack">
      <div className="row spread">
        <h2>Cobros</h2>
        <Link className="link" to={`/cuentas/${id}/precio`}>
          {agreement ? 'Cambiar el precio' : 'Poner precio'}
        </Link>
      </div>
      <p>
        {count} {count === 1 ? 'usuario activo' : 'usuarios activos'} este mes.
        {!agreement && ' Todavía no se le cobra.'}
      </p>
      {agreement && count > largest && (
        <p className="bad">
          Ya pasó los {largest} usuarios del último rango. Conviene negociar otro precio.
        </p>
      )}
      {charges.length > 0 && <ChargeList charges={charges.slice(0, 12)} />}
    </section>
  );
}

export function AgreementPage() {
  const { id } = useParams();
  const { data, error, reload } = useBilling();
  const account = data?.accounts.find((one) => one.id === id);
  return (
    <div className="split">
      <header className="stack">
        <Back to={`/cuentas/${id ?? ''}`} />
        {account && <h1>Precio de {account.name}</h1>}
        <p className="muted">
          Lo que negociaste con esta cuenta. Cuenta desde el próximo cobro; los que ya salieron no
          cambian.
        </p>
      </header>
      <div className="fields">
        {data && account ? (
          <AgreementForm account={account} suggested={data.settings.prices} />
        ) : (
          <Waiting error={data ? 'Esa cuenta ya no existe.' : error} onRetry={reload} />
        )}
      </div>
    </div>
  );
}

const topics = [
  { key: 'sistema', name: 'Estado del sistema', icon: 'settings' },
  { key: 'precios', name: 'Precios sugeridos', icon: 'document' },
  { key: 'empresa', name: 'Tu empresa', icon: 'home' },
  { key: 'administradores', name: 'Súper administradores', icon: 'person' },
] as const;
type Topic = (typeof topics)[number]['key'];

/** Like the settings of an account: a phone shows the list, and then one topic. */
export function PlatformSettings({ onSignOut }: { onSignOut: () => void }) {
  const { section } = useParams();
  const { data, error, reload } = useBilling();
  const errors = useSystemErrors();
  const shown = topics.find(({ key }) => key === (section ?? 'sistema'))?.key;
  if (!shown) return <Navigate to="/configuracion" replace />;
  const count = data?.administrators.length ?? 0;
  const failures = errors.data?.errors.length ?? 0;
  const summaries: Record<Topic, string> = {
    sistema: !errors.data ? '' : failures > 0 ? unsolved(failures) : 'Sin errores por resolver',
    precios: 'Con los que empieza cada cuenta',
    empresa: operator.name,
    administradores: data ? `${count} ${count === 1 ? 'persona' : 'personas'}` : '',
  };
  const contents: Record<Exclude<Topic, 'sistema'>, (data: Billing) => ReactNode> = {
    precios: ({ settings }) => (
      <section>
        <h2>Precios sugeridos</h2>
        <p className="muted">Cada cuenta nueva empieza con estos, y ahí se negocian.</p>
        <PriceSettings settings={settings} reload={reload} />
      </section>
    ),
    empresa: () => (
      <section>
        <h2>Tu empresa</h2>
        <p className="muted">
          Sale al pie de las páginas, en los términos y en los correos. Se cambia en el sistema,
          junto con los términos.
        </p>
        <dl className="bill">
          {[
            ['Nombre', operator.name],
            ['Cédula jurídica', operator.legalId],
            ['Correo', operator.email],
            ['WhatsApp', operator.whatsapp],
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    ),
    administradores: ({ administrators }) => (
      <section>
        <h2>Súper administradores</h2>
        <p className="muted">Entran a todas las cuentas. Se nombran solo desde el servidor.</p>
        <ul className="list">
          {administrators.map(({ name, email }) => (
            <li className="line" key={email}>
              <span className="photo" aria-hidden="true">
                {initials(name)}
              </span>
              <span className="grow">
                <b>{name}</b>
                <small className="address">{email}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>
    ),
  };
  return (
    <>
      <Banner title="Configuración" drawing="controls">
        De toda la plataforma
      </Banner>
      <div className={`settings ${section ? 'inside' : ''}`}>
        <div className="topics">
          <nav aria-label="Configuración">
            {topics.map(({ key, name, icon }) => (
              <Link
                key={key}
                className="line"
                to={`/configuracion/${key}`}
                aria-current={key === shown ? 'page' : undefined}
              >
                <Icon name={icon} />
                <span className="grow">
                  <b>{name}</b>
                  <small>{summaries[key]}</small>
                </span>
                <span className="next">
                  <Icon name="back" size={20} />
                </span>
              </Link>
            ))}
          </nav>
          <button className="pill gray" onClick={onSignOut}>
            Cerrar sesión
          </button>
        </div>
        <div className="topic">
          <div className="phone-only">
            <Back to="/configuracion" />
          </div>
          {shown === 'sistema' ? (
            <SystemStatus errors={errors} />
          ) : data ? (
            contents[shown](data)
          ) : (
            <Waiting error={error} onRetry={reload} />
          )}
        </div>
      </div>
    </>
  );
}
