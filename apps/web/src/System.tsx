import {
  accountErrorsSchema,
  companiesSchema,
  type SystemCheck,
  type SystemError,
  systemErrorsSchema,
  systemSchema,
} from '@radarepp/schema';
import { type ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router';
import { explainError, send, useData, useRepeated } from './api.js';
import { Banner } from './Banner.js';
import { moment } from './dates.js';
import { usePlatformAccess } from './platform.js';
import { Waiting } from './Shell.js';
import { Sign } from './signs.js';

const path = '/administration/system';
const REFRESH = 60_000;

/** Billing never asks for it: the server says no. */
export const useSystemErrors = () =>
  useData(systemErrorsSchema, usePlatformAccess() === 'billing' ? undefined : `${path}/errors`);
export const useSystem = () => useData(systemSchema, path);
export const unsolved = (count: number) =>
  `${count} ${count === 1 ? 'error por resolver' : 'errores por resolver'}`;

const names: Record<SystemCheck['name'], string> = {
  database: 'Base de datos',
  files: 'Archivos',
  mail: 'Correo',
  disk: 'Disco del servidor',
  copy: 'Copia externa',
};
const signs = {
  working: { tone: 'go', show: 'check', label: 'Funciona' },
  warning: { tone: 'warn', show: 'exclamation', label: 'Necesita atención' },
  failing: { tone: 'stop', show: 'cross', label: 'Falla' },
} as const;

function textOf({ name, state, percent, at }: SystemCheck): string {
  if (name === 'disk') return `${percent ?? 0} % lleno`;
  if (name !== 'copy') return state === 'working' ? 'Responde' : 'No responde';
  if (state === 'off') return 'Apagada. Hay que encenderla antes del primer dato real.';
  const last = at ? `La última buena salió el ${moment(at)}` : 'Todavía no ha salido ninguna.';
  return state === 'working' ? last : `Falló. ${last}`;
}

/** The part of the server that tells it, as the portal calls it. */
const sources: Record<string, string> = {
  Errors: 'Un pedido de una pantalla',
  Access: 'La entrada al sistema',
  Database: 'Base de datos',
  Mail: 'Correo',
  AdministrationService: 'Cuentas',
  BillingService: 'Cobros',
  CopiesService: 'Copia de una cuenta',
  DevicesService: 'Estaciones y celulares',
  MarksService: 'Fotos',
  MediaService: 'Videos y audios',
  NoticesService: 'Avisos de la portería',
  ReportsService: 'Reportes',
  RequestsService: 'Solicitudes de datos',
  TrainingService: 'Fotos',
};

/** What the server writes in its records. The rest is shown as it came. */
const titles: Record<string, string> = {
  'A copy did not finish': 'Una copia no terminó',
  'A file of a copy could not be read': 'No se pudo leer un archivo de una copia',
  'A notice of a charge was not sent': 'No salió el aviso de un cobro',
  'A request to enter failed': 'Alguien no pudo entrar por una falla',
  'A training picture could not be read': 'No se pudo leer una foto de la estación',
  'Old training pictures were not erased': 'No se borraron las fotos viejas',
  'The charges were not reviewed': 'No se revisaron los cobros',
  'The invitation was not sent': 'No salió una invitación',
  'The notice of a request was not sent': 'No salió el aviso de una solicitud de datos',
  'The notice of a station was not sent': 'No salió el aviso de una estación detenida',
  'The notice of the gate was not sent': 'No salió un aviso de la portería',
  'The signature of [id] could not be read': 'No se pudo leer una firma',
  'The stations were not reviewed': 'No se revisaron las estaciones',
  'The training pictures did not finish': 'No terminó la descarga de las fotos',
  'Too many requests at once: one was asked to come back later':
    'Llegaron demasiados pedidos a la vez y uno tuvo que esperar',
};

/** One failure, with what there is to do about it. */
function Failure({ failure: one, children }: { failure: SystemError; children: ReactNode }) {
  return (
    <li>
      <span>
        <b>{sources[one.source] ?? 'Sistema'}</b>
        <small>{titles[one.title] ?? one.title}</small>
        <small>
          {one.times === 1
            ? `Una vez, el ${moment(one.lastAt)}`
            : `${one.times} veces, la última el ${moment(one.lastAt)}`}
        </small>
      </span>
      <details>
        <summary>Ver el detalle</summary>
        <small>
          {one.version && `Versión ${one.version.slice(0, 7)}. `}Empezó el {moment(one.firstAt)}
        </small>
        <pre>{one.detail}</pre>
      </details>
      {children}
    </li>
  );
}

/** What failed to one account. It is solved in the state of the system, for all of them. */
export function AccountLogs() {
  const { id = '' } = useParams();
  const companies = useData(companiesSchema, '/administration/companies');
  const { data, error, reload } = useData(accountErrorsSchema, `${path}/accounts/${id}/errors`);
  useRepeated(reload, REFRESH);
  const company = companies.data?.companies.find((one) => one.id === id);
  return (
    <>
      <Banner title="Logs" back={`/cuentas/${id}`} drawing="controls">
        {company?.name}
      </Banner>
      <section className="stack">
        <h2>Errores de esta cuenta</h2>
        {!data ? (
          <Waiting error={error} onRetry={reload} />
        ) : data.errors.length === 0 ? (
          <p className="muted">No hay errores registrados de esta cuenta.</p>
        ) : (
          <>
            <p className="muted">
              Lo que le falló en los últimos 90 días, sin datos de las personas.
            </p>
            <Link className="link" to="/configuracion/sistema">
              Marcar los resueltos en Estado del sistema
            </Link>
            <ul className="list failures" aria-label="Errores">
              {data.errors.map((one) => (
                <Failure key={one.id} failure={one}>
                  <span className="row">
                    {one.resolved ? (
                      <Sign tone="go" show="check" size={28} label="" />
                    ) : (
                      <Sign tone="stop" show="cross" size={28} label="" />
                    )}
                    <b>{one.resolved ? 'Resuelto' : 'Por resolver'}</b>
                  </span>
                </Failure>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}

interface StatusProps {
  errors: ReturnType<typeof useSystemErrors>;
}

/** Whether everything the platform needs answers, and what failed. */
export function SystemStatus({ errors }: StatusProps) {
  const { data, error, reload } = useSystem();
  const [message, setMessage] = useState('');
  useRepeated(reload, REFRESH);
  useRepeated(errors.reload, REFRESH);

  async function resolve({ id }: SystemError) {
    setMessage('');
    try {
      await send(`${path}/errors/${id}/resolved`, undefined, 'PUT');
      setMessage('Resuelto. Si vuelve a pasar, sale otra vez.');
    } catch (problem) {
      setMessage(explainError(problem));
    }
    await errors.reload();
  }

  return (
    <>
      <section>
        <h2>Estado del sistema</h2>
        {data ? (
          <>
            <p className="muted">
              {data.version && `Versión ${data.version.slice(0, 7)}. `}Encendido desde el{' '}
              {moment(data.startedAt)}
            </p>
            <ul className="list" aria-label="Lo que necesita para trabajar">
              {data.checks.map((check) => (
                <li className="line" key={check.name}>
                  {check.state === 'off' ? (
                    <span className="quiet" />
                  ) : (
                    <Sign size={34} {...signs[check.state]} />
                  )}
                  <span className="grow">
                    <b>{names[check.name]}</b>
                    <small>{textOf(check)}</small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Waiting error={error} onRetry={reload} />
        )}
      </section>
      <section className="second">
        <h2>Errores</h2>
        <p role="status">{message}</p>
        {!errors.data ? (
          <Waiting error={errors.error} onRetry={errors.reload} />
        ) : errors.data.errors.length === 0 ? (
          <p className="muted">No hay errores por resolver.</p>
        ) : (
          <>
            <p className="muted">
              Lo que falló en el servidor, sin datos de las personas. El mismo error muchas veces
              sale una sola vez.
            </p>
            <ul className="list failures">
              {errors.data.errors.map((one) => (
                <Failure key={one.id} failure={one}>
                  <button
                    className="link"
                    aria-label={`Ya está resuelto: ${one.title}`}
                    onClick={() => void resolve(one)}
                  >
                    Ya está resuelto
                  </button>
                </Failure>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
