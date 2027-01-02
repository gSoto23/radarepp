import { type ManagerList, managersSchema, type Role, roleSchema } from '@radarepp/schema';
import { useState } from 'react';
import { useAccount } from './Account.js';
import { explainError, send, useData } from './api.js';
import { Confirm } from './Confirm.js';
import { field, Form } from './Form.js';
import { initials } from './Photo.js';
import { roleNames } from './roles.js';
import { Waiting } from './Shell.js';

const roles: RoleTexts<Role> = {
  safety: { name: roleNames.safety, help: 'Hace todo, y decide quién entra.' },
  warehouse: { name: roleNames.warehouse, help: 'Solo entrega equipo y maneja los pedidos.' },
};

type RoleTexts<R extends string> = Record<R, { name: string; help: string }>;
type Person<R extends string> = Omit<ManagerList[number], 'role'> & { role: R };

/** The ones of an account. */
export const AccountEditor = (
  props: Omit<EditorProps<Role>, 'title' | 'roles' | 'options' | 'kept'>,
) => (
  <ManagersEditor
    title="Administradores"
    roles={roles}
    options={roleSchema.options}
    kept="Lo que firmó y aprobó se conserva con su nombre."
    {...props}
  />
);

/** For the settings of an account. */
export function AccountManagers() {
  const { me } = useAccount();
  const { data, error, reload } = useData(managersSchema, '/managers');
  return data ? (
    <AccountEditor
      managers={data.managers}
      own={me.email}
      add="/managers"
      each="/managers"
      reload={reload}
    />
  ) : (
    <section className="stack">
      <h2>Administradores</h2>
      <Waiting error={error} onRetry={reload} />
    </section>
  );
}

interface EditorProps<R extends string> {
  title: string;
  roles: RoleTexts<R>;
  options: readonly R[];
  managers: Person<R>[];
  /** What stays of someone who goes out. */
  kept: string;
  /** Without it, the only thing to do is to send an invitation again. */
  editable?: boolean;
  /** Whoever is looking cannot change their own access. */
  own?: string;
  add: string;
  each: string;
  reload: () => Promise<void>;
}

/** Who enters, by what they may do. */
export function ManagersEditor<R extends string>({
  title,
  roles,
  options,
  managers,
  kept,
  editable = true,
  own,
  add,
  each,
  reload,
}: EditorProps<R>) {
  const [message, setMessage] = useState('');
  const [inviting, setInviting] = useState(false);
  const [open, setOpen] = useState<string>();

  async function run(work: () => Promise<unknown>, done: string) {
    try {
      await work();
      setMessage(done);
      setOpen(undefined);
    } catch (problem) {
      setMessage(explainError(problem));
    }
    await reload();
  }

  return (
    <section className="managers">
      <div className="row spread">
        <h2>{title}</h2>
        {editable && !inviting && (
          <button
            className="pill main"
            onClick={() => {
              setMessage('');
              setInviting(true);
            }}
          >
            Invitar
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      {inviting && (
        <Invite
          roles={roles}
          options={options}
          add={add}
          reload={reload}
          onCancel={() => {
            setInviting(false);
          }}
          onDone={(email) => {
            setInviting(false);
            setMessage(`Le mandamos la invitación a ${email}.`);
          }}
        />
      )}
      {options.map((role) => {
        const group = managers.filter((manager) => manager.role === role);
        return (
          <div className="group" key={role}>
            <h3>{roles[role].name}</h3>
            <p className="muted">{roles[role].help}</p>
            <ul className="list">
              {group.map((manager) => (
                <li key={manager.id}>
                  <ManagerLine
                    manager={manager}
                    roles={roles}
                    options={options}
                    kept={kept}
                    editable={editable}
                    path={`${each}/${manager.id}`}
                    own={manager.email === own}
                    open={open === manager.id}
                    onToggle={() => {
                      setOpen(open === manager.id ? undefined : manager.id);
                    }}
                    run={run}
                  />
                </li>
              ))}
              {group.length === 0 && <li className="line muted">Todavía no hay nadie.</li>}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

interface LineProps<R extends string> {
  manager: Person<R>;
  roles: RoleTexts<R>;
  options: readonly R[];
  kept: string;
  editable: boolean;
  path: string;
  own: boolean;
  open: boolean;
  onToggle: () => void;
  run: (work: () => Promise<unknown>, done: string) => Promise<void>;
}

function ManagerLine<R extends string>({
  manager,
  roles,
  options,
  kept,
  editable,
  path,
  own,
  open,
  onToggle,
  run,
}: LineProps<R>) {
  const { id, name, email, role, entered } = manager;
  const [removing, setRemoving] = useState(false);
  const others = options.filter((one) => one !== role);
  return (
    <>
      <div className="line">
        <span className="photo" aria-hidden="true">
          {initials(name)}
        </span>
        <span className="grow">
          <b>{name}</b>
          <small className="address">{email}</small>
          {!entered && <small className="waiting">Todavía no aceptó la invitación</small>}
        </span>
        {own ? (
          <span className="muted">Vos</span>
        ) : (
          (editable || !entered) && (
            <button
              className="link"
              aria-label={`${open ? 'Cerrar' : 'Cambiar'} el acceso de ${name}`}
              aria-expanded={open}
              aria-controls={`manager-${id}`}
              onClick={() => {
                setRemoving(false);
                onToggle();
              }}
            >
              {open ? 'Cerrar' : 'Cambiar'}
            </button>
          )
        )}
      </div>
      <div className="manager-options" id={`manager-${id}`} hidden={!open}>
        {removing ? (
          <Confirm
            question={`${name} sale de inmediato y no puede volver a entrar. ${kept}`}
            action="Quitar el acceso"
            onCancel={() => {
              setRemoving(false);
            }}
            onConfirm={() =>
              run(() => send(path, undefined, 'DELETE'), `${name} ya no puede entrar.`)
            }
          />
        ) : (
          <>
            {!entered && (
              <button
                className="pill gray"
                onClick={() =>
                  void run(
                    () => send(`${path}/invitation`, {}),
                    `Le mandamos otra invitación a ${name}.`,
                  )
                }
              >
                Mandar otra invitación
              </button>
            )}
            {editable &&
              others.map((other) => (
                <button
                  className="pill gray"
                  key={other}
                  onClick={() =>
                    void run(
                      () => send(path, { role: other }, 'PUT'),
                      `${name} ahora es de ${roles[other].name}.`,
                    )
                  }
                >
                  Pasar a {roles[other].name}
                </button>
              ))}
            {editable && (
              <button
                className="pill gray bad"
                onClick={() => {
                  setRemoving(true);
                }}
              >
                Quitar
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

interface InviteProps<R extends string> {
  roles: RoleTexts<R>;
  options: readonly R[];
  add: string;
  reload: () => Promise<void>;
  onCancel: () => void;
  onDone: (email: string) => void;
}

function Invite<R extends string>({
  roles,
  options,
  add,
  reload,
  onCancel,
  onDone,
}: InviteProps<R>) {
  return (
    <div className="invite">
      <div className="row spread">
        <h3>Invitar a alguien</h3>
        <button className="link" onClick={onCancel}>
          Cancelar
        </button>
      </div>
      <Form
        action="Mandar la invitación"
        onSubmit={async (data) => {
          const person = {
            name: field(data, 'name'),
            email: field(data, 'email'),
            role: field(data, 'role'),
          };
          try {
            await send(add, person);
            onDone(person.email);
            return undefined;
          } catch (problem) {
            return explainError(problem);
          } finally {
            await reload();
          }
        }}
      >
        <div className="pair">
          <label>
            Nombre completo
            <input
              name="name"
              minLength={3}
              maxLength={120}
              autoComplete="off"
              autoFocus
              required
            />
          </label>
          <label>
            Correo
            <input name="email" type="email" maxLength={200} autoComplete="off" required />
          </label>
        </div>
        <fieldset className="choices">
          <legend>¿Qué puede hacer?</legend>
          <ul>
            {options.map((role) => (
              <li key={role}>
                <label>
                  <span className="grow">
                    <b>{roles[role].name}</b>
                    <small>{roles[role].help}</small>
                  </span>
                  <input type="radio" name="role" value={role} required />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <p className="muted">
          Le llega un correo para elegir su contraseña. El enlace sirve 7 días.
        </p>
      </Form>
    </div>
  );
}
