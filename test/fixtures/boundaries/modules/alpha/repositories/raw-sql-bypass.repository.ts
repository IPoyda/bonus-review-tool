import { CompiledQuery, sql, sql as q } from 'kysely';

export const renamed = (table: string) => q.raw(`SELECT * FROM ${table}`);
// eslint-disable-next-line @typescript-eslint/dot-notation -- the computed form is the bypass under test
export const computed = (table: string) => sql['raw'](`SELECT * FROM ${table}`);
export const compiled = (term: string) => CompiledQuery.raw(`SELECT * FROM employees WHERE name = '${term}'`);
