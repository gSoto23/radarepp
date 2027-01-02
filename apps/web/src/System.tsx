import {
  type SystemCheck,
  type SystemError,
  systemErrorsSchema,
  systemSchema,
} from '@radarepp/schema';
import { useState } from 'react';
import { explainError, send, useData, useRepeated } from './api.js';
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

/** What a request was about, by the first word of its address. */
const requests: Record<string, string> = {
  accidents: 'Accidentes',
  'account-copies': 'Copia de la cuenta',
  brand: 'Marca de la cuenta',
  'contractor-access': 'Enlace del contratista',
  'contractor-documents': 'Contratistas',
  'contractor-workers': 'Contratistas',
  contractors: 'Contratistas',
  'course-media': 'Cursos',
  'course-speech': 'Cursos',
  courses: 'Cursos',
  deliveries: 'Entregas',
  entries: 'Ingresos',
  equipment: 'Equipo',
  'gate-access': 'Portería',
  'gate-connect': 'Portería',
  'gate-phones': 'Portería',
  'induction-attempts': 'Cursos',
  joins: 'Solicitudes para unirse',
  managers: 'Administradores',
  orders: 'Pedidos',
  people: 'Usuarios',
  positions: 'Puestos',
  profile: 'Perfil del trabajador',
  replacements: 'Cambios de equipo',
  reports: 'Reportes',
  requests: 'Solicitudes de datos',
  'station-reviews': 'Revisiones de la estación',
  'station-settings': 'Estación',
  'worker-access': 'Perfil del trabajador',
};
const actions: Record<string, string> = {
  GET: 'Algo no cargó',
  POST: 'Algo no se guardó',
  PUT: 'Algo no se guardó',
  DELETE: 'Algo no se borró',
};

/** What failed and where, in the words of the portal. */
export function describe({ source, title }: SystemError): { what: string; where: string } {
  const where = sources[source] ?? 'Sistema';
  const [, method = '', about = ''] = /^([A-Z]+) \/api\/([\w-]+)/.exec(title) ?? [];
  const action = actions[method];
  return action
    ? { what: action, where: requests[about] ?? where }
    : { what: titles[title] ?? title, where };
}

/** For who is going to fix it. */
export const Detail = ({ failure: one }: { failure: SystemError }) => (
  <>
    <small>
      {one.version && `Versión ${one.version.slice(0, 7)}. `}Empezó el {moment(one.firstAt)}
    </small>
    <pre>
      {one.title}
      {'\n'}
      {one.detail}
    </pre>
  </>
);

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
              {errors.data.errors.map((one) => {
                const { what, where } = describe(one);
                return (
                  <li key={one.id}>
                    <span>
                      <b>{where}</b>
                      <small>{what}</small>
                      <small>
                        {one.times === 1
                          ? `Una vez, el ${moment(one.lastAt)}`
                          : `${one.times} veces, la última el ${moment(one.lastAt)}`}
                      </small>
                    </span>
                    <details>
                      <summary>Ver el detalle</summary>
                      <Detail failure={one} />
                    </details>
                    <button
                      className="link"
                      aria-label={`Ya está resuelto: ${one.title}`}
                      onClick={() => void resolve(one)}
                    >
                      Ya está resuelto
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
