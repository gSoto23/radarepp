import { index, pgSchema, text, uuid } from 'drizzle-orm/pg-core';
import { companies } from '../access/schema.js';
import { createdAt, id } from '../db/columns.js';

/** What the platform keeps about its clients. Only the `radarepp_admin` role reaches it. */
export const administrationSchema = pgSchema('administration');

export const notes = administrationSchema.table(
  'notes',
  {
    id: id(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    text: text().notNull(),
    writtenBy: text('written_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.companyId, t.createdAt)],
);
