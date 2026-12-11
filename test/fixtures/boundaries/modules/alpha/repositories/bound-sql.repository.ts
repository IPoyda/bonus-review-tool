import { sql } from 'kysely';

export const byId = (id: string) => sql`SELECT 1 WHERE ${id} = ${id}`;
