import { type AccountErrors, accountErrorsSchema, companiesSchema } from '@radarepp/schema';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useData, useRepeated } from './api.js';
import { Banner } from './Banner.js';
import { moment } from './dates.js';
import { Search } from './filters.js';
import { Waiting } from './Shell.js';
import { Icon, Sign } from './signs.js';
import { describe, Detail } from './System.js';

const REFRESH = 60_000;

type AccountError = AccountErrors['errors'][number];
const views = {
  all: ['Todos', () => true],
  pending: ['Por resolver', ({ resolved }: AccountError) => !resolved],
  resolved: ['Resueltos', ({ resolved }: AccountError) => resolved],
} as const satisfies Record<string, [string, (one: AccountError) => boolean]>;
const keys = ['all', 'pending', 'resolved'] as const;

const signs = {
  pending: { tone: 'stop', show: 'cross', label: 'Por resolver' },
  resolved: { tone: 'go', show: 'check', label: 'Resuelto' },
} as const;

/** What failed to one account. It is solved in the state of the system, for all of them. */
export function AccountLogs() {
  const { id = '' } = useParams();
  const companies = useData(companiesSchema, '/administration/companies');
  const { data, error, reload } = useData(
    accountErrorsSchema,
    `/administration/system/accounts/${id}/errors`,
  );
  const [view, setView] = useState<keyof typeof views>('all');
  const [search, setSearch] = useState('');
  useRepeated(reload, REFRESH);

  const company = companies.data?.companies.find((one) => one.id === id);
  const wanted = search.trim().toLocaleLowerCase('es');
  const shown = data?.errors
    .filter(views[view][1])
    .map((one) => ({ ...one, ...describe(one) }))
    .filter(({ what, where, title }) =>
      `${what} ${where} ${title}`.toLocaleLowerCase('es').includes(wanted),
    );
  return (
    <>
      <Banner title="Logs" back={`/cuentas/${id}`} drawing="controls">
        {company?.name}
      </Banner>
      {!data ? (
        <Waiting error={error} onRetry={reload} />
      ) : data.errors.length === 0 ? (
        <p className="part">No hay errores registrados de esta cuenta.</p>
      ) : (
        <>
          <div className="chips slide" role="group" aria-label="Cuáles">
            {keys.map((key) => (
              <button
                key={key}
                aria-pressed={key === view}
                onClick={() => {
                  setView(key);
                }}
              >
                {views[key][0]} {data.errors.filter(views[key][1]).length}
              </button>
            ))}
          </div>
          <Search value={search} onChange={setSearch} placeholder="Qué falló o dónde" />
          <div className="logs">
            <div className="columns" aria-hidden="true">
              <span />
              <small>Qué falló</small>
              <small>Dónde</small>
              <small>Veces</small>
              <small>Última vez</small>
            </div>
            <ul aria-label="Errores">
              {shown?.map((one) => (
                <li key={one.id}>
                  <details>
                    <summary>
                      <Sign size={24} {...signs[one.resolved ? 'resolved' : 'pending']} />
                      <b>{one.what}</b>
                      <span>{one.where}</span>
                      <span className="times">
                        {one.times} <span>{one.times === 1 ? 'vez' : 'veces'}</span>
                      </span>
                      <span>{moment(one.lastAt)}</span>
                      <Icon name="back" size={18} />
                    </summary>
                    <Detail failure={one} />
                  </details>
                </li>
              ))}
              {shown?.length === 0 && <li className="nobody">No hay ninguno así.</li>}
            </ul>
          </div>
          <p className="muted">
            Son los de los últimos 90 días, sin datos de las personas. Tocá uno para ver el detalle.
          </p>
          <Link className="link" to="/configuracion/sistema">
            Marcar los resueltos en Estado del sistema
          </Link>
        </>
      )}
    </>
  );
}
