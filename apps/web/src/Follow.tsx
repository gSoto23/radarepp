import {
  type AccountActivity,
  companyActivitySchema,
  daysUntil,
  type Notes,
  notesSchema,
  type SetupStep,
  setupSteps,
} from '@radarepp/schema';
import { dayOf } from '@radarepp/rules';
import { useState } from 'react';
import { explainError, send, useData } from './api.js';
import { Confirm } from './Confirm.js';
import { moment, today } from './dates.js';
import { field, Form } from './Form.js';
import { Waiting } from './Shell.js';
import { Sign } from './signs.js';

/** Days without anyone entering or passing the gate before it is worth a call. */
const IDLE = 14;

export const useActivity = () => useData(companyActivitySchema, '/administration/activity');

/** How long nobody has used it, when that is too long. */
export function idleDays({ lastEntryAt, lastScanAt }: AccountActivity): number | undefined {
  const last = [lastEntryAt, lastScanAt].filter((at) => at !== null).toSorted();
  const at = last.at(-1);
  if (at === undefined) return undefined;
  const days = daysUntil(today(), dayOf(new Date(at)));
  return days > IDLE ? days : undefined;
}

export const pendingSteps = (count: number) =>
  count === 1 ? 'Falta 1 paso' : `Faltan ${count} pasos`;

const steps: Record<SetupStep, string> = {
  entered: 'Que un administrador acepte la invitación',
  equipment: 'Escoger el equipo de cada puesto',
  people: 'Cargar la lista del personal',
  induction: 'Publicar la inducción de la planta',
  delivery: 'Firmar la primera entrega',
  device: 'Conectar una estación o un celular',
};

/** How much it is used, and what it needs to work on its own. */
export function AccountUse({ activity }: { activity: AccountActivity }) {
  const { lastEntryAt, lastScanAt, scans, pending } = activity;
  const entered = !pending.includes('entered');
  return (
    <>
      <section className="stack">
        <h2>Uso</h2>
        <dl className="totals use">
          <div>
            <dt>Entró un administrador</dt>
            <dd>{lastEntryAt ? moment(lastEntryAt) : entered ? 'Sin registro' : 'Todavía no'}</dd>
          </div>
          <div>
            <dt>Última revisión en portería</dt>
            <dd>{lastScanAt ? moment(lastScanAt) : 'Todavía no'}</dd>
          </div>
          <div>
            <dt>Revisiones en 7 días</dt>
            <dd>{scans.toLocaleString('es-CR')}</dd>
          </div>
        </dl>
      </section>
      {pending.length > 0 && (
        <section className="stack">
          <h2>Puesta en marcha</h2>
          <p className="muted">
            {pendingSteps(pending.length)} de {setupSteps.length} para que trabaje sola.
          </p>
          <ul className="list" aria-label="Puesta en marcha">
            {setupSteps.map((step) => (
              <li className="line" key={step}>
                {pending.includes(step) ? (
                  <Sign tone="do" show="document" size={32} label="Pendiente" />
                ) : (
                  <Sign tone="go" show="check" size={32} label="Listo" />
                )}
                <span className="grow">{steps[step]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** What the team wants to remember about an account. */
export function AccountNotes({ companyId }: { companyId: string }) {
  const path = `/administration/companies/${companyId}/notes`;
  const { data, error, reload } = useData(notesSchema, path);
  const [asking, setAsking] = useState<string>();
  const [message, setMessage] = useState('');
  /** Another one empties the form. */
  const [written, setWritten] = useState(0);

  async function remove({ id }: Notes['notes'][number]) {
    setAsking(undefined);
    try {
      await send(`/administration/notes/${id}`, undefined, 'DELETE');
      setMessage('Nota borrada.');
    } catch (problem) {
      setMessage(explainError(problem));
    }
    await reload();
  }

  return (
    <section className="stack">
      <h2>Notas</h2>
      <p className="muted">Solo las ve RadarEPP. No escribás cédulas ni datos de salud de nadie.</p>
      <Form
        key={written}
        action="Guardar la nota"
        onSubmit={async (data) => {
          try {
            await send(path, { text: field(data, 'text') });
          } catch (problem) {
            return explainError(problem);
          }
          setMessage('Nota guardada.');
          setWritten((count) => count + 1);
          await reload();
          return undefined;
        }}
      >
        <label>
          Nota nueva
          <textarea name="text" rows={2} maxLength={1000} autoComplete="off" required />
        </label>
      </Form>
      <p role="status">{message}</p>
      {!data ? (
        <Waiting error={error} onRetry={reload} />
      ) : (
        data.notes.length > 0 && (
          <ul className="list notes" aria-label="Notas">
            {data.notes.map((note) => (
              <li key={note.id}>
                <p>{note.text}</p>
                <div className="row spread">
                  <small>
                    {note.writtenBy}, {moment(note.createdAt)}
                  </small>
                  <button
                    className="link"
                    aria-label={`Borrar la nota del ${moment(note.createdAt)}`}
                    onClick={() => {
                      setMessage('');
                      setAsking(note.id);
                    }}
                  >
                    Borrar
                  </button>
                </div>
                {asking === note.id && (
                  <Confirm
                    question="Esta nota se borra para siempre."
                    action="Borrar la nota"
                    onConfirm={() => remove(note)}
                    onCancel={() => {
                      setAsking(undefined);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}
