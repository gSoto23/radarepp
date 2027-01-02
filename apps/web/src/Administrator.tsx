import {
  type AccountActivity,
  type Billing,
  bill,
  type Company,
  companiesSchema,
  createdSchema,
  type Device,
  isCharged,
  money,
  trainingQueueSchema,
} from '@radarepp/schema';
import { type CSSProperties, type ReactNode, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useNavigate,
  useParams,
} from 'react-router';
import { explainError, send, useData } from './api.js';
import { Banner } from './Banner.js';
import {
  AccountBilling,
  AgreementPage,
  ChargePage,
  Charges,
  isOwed,
  left,
  PlatformSettings,
  PlatformSummary,
  sums,
  useBilling,
} from './Billing.js';
import { ManagersEditor } from './Managers.js';
import { Confirm } from './Confirm.js';
import { Devices, DeviceTable, isStation, isWrong, useDevices } from './Devices.js';
import { Marks } from './Marks.js';
import { today, written } from './dates.js';
import { Search } from './filters.js';
import { AccountNotes, AccountUse, idleDays, pendingSteps, useActivity } from './Follow.js';
import { field, Form } from './Form.js';
import { Footer } from './Footer.js';
import { Logo } from './Logo.js';
import { Back, Waiting } from './Shell.js';
import { Icon, Sign } from './signs.js';
import { useSystemErrors } from './System.js';
import { Task } from './Today.js';

const path = '/administration/companies';

const places = [
  { to: '/cuentas', icon: 'home', name: 'Cuentas' },
  { to: '/estaciones', icon: 'barrier', name: 'Estaciones' },
  { to: '/cobros', icon: 'document', name: 'Cobros' },
  { to: '/fotos', icon: 'person', name: 'Fotos' },
  { to: '/configuracion', icon: 'settings', name: 'Configuración' },
] as const;

/** For who runs the platform. What is inside of an account is seen at its address. */
export function Administrator({ onSignOut }: { onSignOut: () => void }) {
  const frame = (children: ReactNode) => (
    <div className="shell">
      <nav className="menu" aria-label="Principal">
        <span className="brand">
          <Link to="/cuentas">
            <Logo />
          </Link>
          <b>Admin</b>
        </span>
        {places.map(({ to, icon, name }) => (
          <NavLink key={to} to={to}>
            <Icon name={icon} /> {name}
          </NavLink>
        ))}
      </nav>
      <main className="page wide">{children}</main>
      <Footer />
    </div>
  );
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/cuentas" element={frame(<Companies />)} />
        <Route path="/cuentas/nueva" element={frame(<NewCompany />)} />
        <Route path="/cuentas/:id" element={frame(<CompanyPage />)} />
        <Route path="/cuentas/:id/precio" element={frame(<AgreementPage />)} />
        <Route path="/cobros" element={frame(<Charges />)} />
        <Route path="/cobros/:id" element={frame(<ChargePage />)} />
        <Route path="/estaciones" element={frame(<Devices />)} />
        <Route path="/fotos" element={frame(<Marks />)} />
        <Route
          path="/configuracion/:section?"
          element={frame(<PlatformSettings onSignOut={onSignOut} />)}
        />
        <Route path="*" element={<Navigate to="/cuentas" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

type Standing = 'stop' | 'do' | 'go' | 'off';
const ORDER: Standing[] = ['stop', 'do', 'go', 'off'];

interface Account extends Company {
  users: number | undefined;
  /** What this month adds up to today. */
  month: string;
  owed: string;
  stations: number;
  standing: Standing;
  /** The most urgent thing about it. */
  text: string;
}

/** Puts together what each part knows about an account. */
function accountsOf(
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
      const [standing, text]: [Standing, string] = !active
        ? ['off', 'Apagada']
        : charges.some(({ status }) => status === 'overdue')
          ? ['stop', 'Tiene un cobro vencido']
          : own.some(({ status }) => status === 'stopped')
            ? ['stop', 'Una estación no responde']
            : own.some(isWrong)
              ? ['do', 'Una estación necesita atención']
              : account && !agreement
                ? ['do', 'Sin precio']
                : use && use.pending.length > 0
                  ? ['do', pendingSteps(use.pending.length)]
                  : idle
                    ? ['do', `Sin uso hace ${idle} días`]
                    : ['go', 'Al día'];
      return {
        ...company,
        users: account && account.users.plant + account.users.contractors,
        month:
          account && agreement && isCharged(agreement, month)
            ? money(bill(agreement, account.users).total, agreement.prices.currency)
            : '–',
        owed: charges.some(isOwed) ? sums(left(charges.filter(isOwed))) : '–',
        stations: own.filter(isStation).length,
        standing,
        text,
      };
    })
    .sort(
      (a, b) =>
        ORDER.indexOf(a.standing) - ORDER.indexOf(b.standing) || a.name.localeCompare(b.name, 'es'),
    );
}

const columns = ['Usuarios activos', 'Este mes, hasta hoy', 'Por cobrar', 'Estaciones'];
const usersOf = (count: number) =>
  `${count} ${count === 1 ? 'usuario activo' : 'usuarios activos'}`;

function Companies() {
  const { data, error, reload } = useData(companiesSchema, path);
  const { data: billing } = useBilling();
  const { data: devices } = useDevices();
  const { data: training } = useData(trainingQueueSchema, '/administration/training');
  const { data: system } = useSystemErrors();
  const { data: activity } = useActivity();
  const [search, setSearch] = useState('');
  const accounts =
    data && accountsOf(data.companies, billing, devices?.devices, activity?.accounts);
  const active = accounts?.filter((one) => one.active) ?? [];
  const wanted = search.trim().toLocaleLowerCase('es');
  const shown = accounts?.filter(({ name, slug }) =>
    `${name} ${slug}`.toLocaleLowerCase('es').includes(wanted),
  );
  const late = billing?.charges.filter(({ status }) => status === 'overdue').length ?? 0;
  const wrong = devices?.devices.filter(isWrong).length ?? 0;
  const free = billing?.accounts.filter((one) => one.active && !one.agreement).length ?? 0;
  const waiting = training?.waiting ?? 0;
  const failures = system?.errors.length ?? 0;
  return (
    <>
      <Banner
        title="Cuentas"
        drawing="contractors"
        action={
          <Link className="pill small" to="/cuentas/nueva">
            Agregar
          </Link>
        }
      >
        {accounts && `${active.length} ${active.length === 1 ? 'activa' : 'activas'}`}
      </Banner>
      {failures + late + wrong + free + waiting > 0 && (
        <section className="tasks" aria-label="Por hacer">
          <h2>Por hacer</h2>
          <div>
            <Task tone="stop" count={failures} to="/configuracion/sistema">
              Errores del sistema
            </Task>
            <Task tone="stop" count={late} to="/cobros">
              Cobros vencidos
            </Task>
            <Task tone="warn" count={wrong} to="/estaciones?ver=problemas">
              Estaciones con problemas
            </Task>
            <Task tone="do" count={free} to="/cobros">
              Cuentas sin precio
            </Task>
            <Task tone="do" count={waiting} to="/fotos">
              Fotos por marcar
            </Task>
          </div>
        </section>
      )}
      {billing && <PlatformSummary billing={billing} />}
      {!shown ? (
        <Waiting error={error} onRetry={reload} />
      ) : accounts?.length === 0 ? (
        <p className="part">Todavía no hay cuentas. Agregá la primera.</p>
      ) : (
        <>
          <Search value={search} onChange={setSearch} placeholder="Nombre o dirección" />
          <div className="table">
            <ul style={{ '--columns': columns.length } as CSSProperties}>
              <li className="line heads" aria-hidden="true">
                <span />
                {columns.map((name) => (
                  <small key={name}>{name}</small>
                ))}
                <span />
              </li>
              {shown.map(({ id, name, slug, users, month, owed, stations, standing, text }) => (
                <li key={id} className="line">
                  <span className="grow">
                    <Link className="cover" to={`/cuentas/${id}`}>
                      {name}
                    </Link>
                    <small className="computer-only">/{slug}</small>
                    <small className="phone-only">{users !== undefined && usersOf(users)}</small>
                    {standing !== 'go' && (
                      <small className={`phone-only ${standing === 'stop' ? 'bad' : ''}`}>
                        {text}
                      </small>
                    )}
                  </span>
                  <span className="cell">{users}</span>
                  <span className="cell">{month}</span>
                  <span className="cell">{owed}</span>
                  <span className="cell">{stations || '–'}</span>
                  {signOf[standing]}
                  <b
                    className={`summary ${{ stop: 'bad', do: '', go: 'good', off: '' }[standing]}`}
                  >
                    {text}
                  </b>
                </li>
              ))}
              {shown.length === 0 && <li className="nobody">Ninguna se llama así.</li>}
            </ul>
          </div>
        </>
      )}
    </>
  );
}

const signOf: Record<Standing, ReactNode> = {
  stop: <Sign tone="stop" show="cross" size={36} />,
  do: <Sign tone="do" show="document" size={34} />,
  go: <Sign tone="go" show="check" size={32} label="Al día" />,
  off: <span className="quiet phone-only" />,
};

const State = ({ active }: { active: boolean }) =>
  active ? (
    <Sign tone="go" show="check" size={32} label="Activa" />
  ) : (
    <Sign tone="stop" show="cross" size={36} label="Apagada" />
  );

function NewCompany() {
  const navigate = useNavigate();
  return (
    <div className="split">
      <header className="stack">
        <Back to="/cuentas" />
        <h1>Agregar una cuenta</h1>
        <p className="muted">
          Después la podés cambiar, ponerle precio e invitar a quien la va a administrar.
        </p>
      </header>
      <div className="fields">
        <Form
          action="Activar la cuenta"
          onSubmit={async (data) => {
            try {
              const input = { ...companyFields(data), active: true };
              const { id } = createdSchema.parse(await (await send(path, input)).json());
              await navigate(`/cuentas/${id}`);
              return undefined;
            } catch (problem) {
              return explainError(problem);
            }
          }}
        >
          <CompanyFields />
        </Form>
      </div>
    </div>
  );
}

const companyFields = (data: FormData) => ({
  name: field(data, 'name'),
  slug: field(data, 'slug').toLowerCase(),
});

/** «Planta Ejemplo» becomes `planta-ejemplo`. */
const slugOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');

function CompanyFields({ company }: { company?: Company }) {
  const [slug, setSlug] = useState(company?.slug ?? '');
  // The address follows the name until someone writes another, or until it is in use.
  const [own, setOwn] = useState(Boolean(company));
  return (
    <>
      <label>
        Nombre de la cuenta
        <input
          name="name"
          defaultValue={company?.name}
          minLength={2}
          maxLength={120}
          autoComplete="off"
          onChange={(event) => {
            if (!own) setSlug(slugOf(event.target.value));
          }}
          required
        />
      </label>
      <label>
        Dirección de la cuenta
        <input
          name="slug"
          value={slug}
          onChange={(event) => {
            setSlug(event.target.value);
            setOwn(event.target.value !== '');
          }}
          minLength={3}
          maxLength={40}
          pattern="[A-Za-z0-9][A-Za-z0-9\-]*[A-Za-z0-9]"
          title="Letras sin tilde, números y guiones"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="slug-help"
          required
        />
        <small id="slug-help" className="address">
          {company
            ? 'Si la cambiás, dejan de servir los enlaces y los códigos que ya se entregaron.'
            : `Van a entrar por ${location.host}/${slug || 'nombre-de-la-cuenta'}`}
        </small>
      </label>
    </>
  );
}

function CompanyPage() {
  const { id } = useParams();
  const { data, error, reload } = useData(companiesSchema, path);
  const { data: billing } = useBilling();
  const devices = useDevices();
  const activity = useActivity();
  const use = activity.data?.accounts.find(({ companyId }) => companyId === id);
  const account = billing?.accounts.find((one) => one.id === id);
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(false);
  const company = data?.companies.find((one) => one.id === id);
  if (!company) {
    return (
      <>
        <Back to="/cuentas" />
        <Waiting error={data ? 'Esa cuenta ya no existe.' : error} onRetry={reload} />
      </>
    );
  }
  const { name, slug, active, createdOn } = company;

  async function save(change: Partial<Pick<Company, 'name' | 'slug' | 'active'>>, done: string) {
    await send(`${path}/${company?.id ?? ''}`, { name, slug, active, ...change }, 'PUT');
    await reload();
    setMessage(done);
  }

  return (
    <>
      <Banner
        title={name}
        back="/cuentas"
        drawing="contractors"
        action={
          <a className="pill small" href={`/${slug}/`}>
            Entrar a la cuenta
          </a>
        }
      >
        <span className="address">
          {location.host}/{slug}
        </span>
      </Banner>
      <p role="status">{message}</p>
      <div className="with-aside">
        <div className="stack">
          {use ? (
            <AccountUse activity={use} />
          ) : (
            activity.error && <Waiting error={activity.error} onRetry={activity.reload} />
          )}
          <AccountNotes key={company.id} companyId={company.id} />
          {billing && account && (
            <AccountBilling
              account={account}
              charges={billing.charges.filter(({ companyId }) => companyId === account.id)}
            />
          )}
          <section className="part stack">
            <h2>Estaciones y celulares</h2>
            {devices.data ? (
              <DeviceTable
                devices={devices.data.devices.filter(({ companyId }) => companyId === company.id)}
                empty="No tiene ninguno conectado."
                reload={devices.reload}
              />
            ) : (
              <Waiting error={devices.error} onRetry={devices.reload} />
            )}
          </section>
          <ManagersEditor
            managers={company.managers}
            add={`${path}/${company.id}/managers`}
            each="/administration/managers"
            reload={reload}
          />
        </div>
        <aside>
          <section className="part stack">
            <div className="line">
              <State active={active} />
              <span className="grow">
                <b>{active ? 'Activa' : 'Apagada'}</b>
                <small>
                  {active
                    ? `Desde el ${written(createdOn)}`
                    : 'Sus administradores no pueden entrar. No se borró nada.'}
                </small>
              </span>
              <button
                className="link"
                onClick={() => {
                  if (active) setAsking(true);
                  else {
                    save({ active: true }, 'Sus administradores ya pueden entrar.').catch(
                      (problem: unknown) => {
                        setMessage(explainError(problem));
                      },
                    );
                  }
                }}
              >
                {active ? 'Apagarla' : 'Encenderla'}
              </button>
            </div>
            {asking && (
              <Confirm
                question={`Los administradores de ${name} salen y no pueden entrar. No se borra nada, y la portería sigue trabajando con la última información.`}
                action="Apagar la cuenta"
                onCancel={() => {
                  setAsking(false);
                }}
                onConfirm={async () => {
                  setAsking(false);
                  try {
                    await save({ active: false }, '');
                  } catch (problem) {
                    setMessage(explainError(problem));
                  }
                }}
              />
            )}
          </section>
          <section className="part stack">
            <h2>Datos</h2>
            <Form
              action="Guardar"
              onSubmit={async (data) => {
                try {
                  await save(companyFields(data), 'Guardado.');
                  return undefined;
                } catch (problem) {
                  return explainError(problem);
                }
              }}
            >
              <CompanyFields company={company} />
            </Form>
          </section>
          <section className="part stack">
            <h2>Si el cliente se va</h2>
            <p className="muted">
              Primero descargá la copia de todos sus datos y entregásela. Después apagá la cuenta.
            </p>
            <a className="link" href={`/${slug}/ajustes/copia`}>
              Ir a la copia
            </a>
          </section>
        </aside>
      </div>
    </>
  );
}
