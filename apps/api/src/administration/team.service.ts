import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Conflict, Team, TeamInput, TeamRole } from '@radarepp/schema';
import { eq, exists, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { AccessService } from '../access/access.service.js';
import { account, team, user } from '../access/schema.js';
import { describeError, explain } from '../db/errors.js';
import { openPool } from '../db/pool.js';
import { ENV, type Env } from '../env.js';

/** Who helps to run the platform. Its role of the database cannot name an administrator. */
@Injectable()
export class TeamService implements OnApplicationShutdown {
  private readonly logger = new Logger(TeamService.name);
  private readonly pool: pg.Pool;
  private readonly db: NodePgDatabase;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(AccessService) private readonly access: AccessService,
  ) {
    this.pool = openPool(env.ADMIN_DATABASE_URL, 1);
    this.db = drizzle(this.pool);
  }

  async read(): Promise<Team> {
    const members = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: team.role,
        entered: exists(
          this.db.select({ id: account.userId }).from(account).where(eq(account.userId, user.id)),
        ).mapWith(Boolean),
      })
      .from(team)
      .innerJoin(user, eq(user.id, team.userId))
      .orderBy(user.name);
    return { administrators: await this.access.administrators(), members };
  }

  /** The person chooses the password with the link of the invitation. */
  async add({ name, email, role }: TeamInput): Promise<void> {
    const id = await this.db
      .transaction(async (tx) => {
        const [saved] = await tx
          .insert(user)
          .values({ name, email, emailVerified: true })
          .returning({ id: user.id });
        if (!saved) throw new Error('The member of the team was not saved');
        await tx.insert(team).values({ userId: saved.id, role });
        return saved.id;
      })
      .catch(explain('EMAIL_TAKEN'));
    await this.invite(id);
  }

  /** Also again, for someone who lost the first one. */
  async invite(userId: string): Promise<void> {
    const [found] = await this.db
      .select({ id: user.id, name: user.name, email: user.email })
      .from(team)
      .innerJoin(user, eq(user.id, team.userId))
      .where(eq(team.userId, userId));
    if (!found) throw new NotFoundException();
    await this.access.invite(found).catch((error: unknown) => {
      if (error instanceof ConflictException) throw error;
      this.logger.error('The invitation was not sent', describeError(error));
      throw new ConflictException({ code: 'MAIL_NOT_SENT' } satisfies Conflict);
    });
  }

  async setRole(userId: string, role: TeamRole): Promise<void> {
    const changed = await this.db
      .update(team)
      .set({ role })
      .where(eq(team.userId, userId))
      .returning({ id: team.userId });
    if (changed.length === 0) throw new NotFoundException();
  }

  /** Goes out at once. The notes keep the name. */
  async remove(userId: string): Promise<void> {
    const member = this.db.select({ id: team.userId }).from(team).where(eq(team.userId, userId));
    const removed = await this.db
      .delete(user)
      .where(inArray(user.id, member))
      .returning({ id: user.id });
    if (removed.length === 0) throw new NotFoundException();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
