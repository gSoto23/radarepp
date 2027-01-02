import { type TeamRole, type Team, teamRoleSchema } from '@radarepp/schema';
import { ManagersEditor } from './Managers.js';
import { initials } from './Photo.js';

const path = '/administration/team';

const roles: Record<TeamRole, { name: string; help: string }> = {
  support: {
    name: 'Soporte',
    help: 'Sigue las cuentas, las estaciones y los errores. No ve cobros ni entra a las cuentas.',
  },
  billing: {
    name: 'Cobros',
    help: 'Anota facturas y pagos. No cambia precios ni ve las estaciones.',
  },
};

/** Who runs the platform, for its settings. */
export function TeamSettings({ team, reload }: { team: Team; reload: () => Promise<void> }) {
  return (
    <div className="team">
      <section>
        <h2>Súper administradores</h2>
        <p className="muted">
          Hacen todo y entran a todas las cuentas. Se nombran solo desde el servidor.
        </p>
        <ul className="list">
          {team.administrators.map(({ name, email }) => (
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
      <ManagersEditor
        title="Equipo"
        roles={roles}
        options={teamRoleSchema.options}
        managers={team.members}
        kept="Las notas que escribió se conservan con su nombre."
        add={path}
        each={path}
        reload={reload}
      />
    </div>
  );
}
