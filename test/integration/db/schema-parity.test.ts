import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DatabaseHandle } from '../../../src/db/connection.js';
import { openDatabase } from '../../helpers/databases.js';

interface Schema {
  tables: string[];
  columns: Record<string, string>;
  constraints: string[];
}

type Row = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === 'string' ? value : String(value));

function postgresType(row: Row): string {
  switch (row.data_type) {
    case 'uuid':
      return 'uuid';
    case 'character varying':
      return `varchar(${str(row.character_maximum_length)})`;
    case 'character':
      return `char(${str(row.character_maximum_length)})`;
    case 'integer':
      return 'int';
    case 'numeric':
      return `decimal(${str(row.numeric_precision)},${str(row.numeric_scale)})`;
    case 'timestamp with time zone':
      return `timestamp(${str(row.datetime_precision)})`;
    case 'jsonb':
      return 'json';
    default:
      return `UNMAPPED ${str(row.data_type)}`;
  }
}

function mysqlType(row: Row): string {
  const type = str(row.column_type).toLowerCase();
  if (type === 'char(36)') {
    return 'uuid';
  }
  if (type.startsWith('datetime(')) {
    return type.replace('datetime', 'timestamp');
  }
  return type;
}

async function describeSchema(handle: DatabaseHandle): Promise<Schema> {
  const pg = handle.dialect === 'postgres';
  const scope = pg ? sql`table_schema = 'public'` : sql`table_schema = DATABASE()`;

  const tables = await sql<Row>`SELECT table_name AS table_name FROM information_schema.tables
    WHERE ${scope} AND table_type = 'BASE TABLE'`.execute(handle.db);

  const columns = pg
    ? await sql<Row>`SELECT table_name, column_name, is_nullable, data_type, character_maximum_length,
        numeric_precision, numeric_scale, datetime_precision
        FROM information_schema.columns WHERE ${scope}`.execute(handle.db)
    : await sql<Row>`SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name, IS_NULLABLE AS is_nullable,
        COLUMN_TYPE AS column_type FROM information_schema.columns WHERE ${scope}`.execute(handle.db);

  const keys = await sql<Row>`SELECT tc.TABLE_NAME AS table_name, tc.CONSTRAINT_NAME AS constraint_name,
      tc.CONSTRAINT_TYPE AS constraint_type, kcu.COLUMN_NAME AS column_name, kcu.ORDINAL_POSITION AS position
    FROM information_schema.table_constraints tc
    LEFT JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_name = tc.table_name
      AND kcu.table_schema = tc.table_schema
    WHERE tc.${pg ? sql`table_schema = 'public'` : sql`table_schema = DATABASE()`}`.execute(handle.db);

  const references = pg
    ? await sql<Row>`SELECT constraint_name, table_name AS ref_table, column_name AS ref_column
        FROM information_schema.constraint_column_usage WHERE constraint_name LIKE 'fk\\_%'`.execute(
        handle.db,
      )
    : await sql<Row>`SELECT CONSTRAINT_NAME AS constraint_name, REFERENCED_TABLE_NAME AS ref_table,
        REFERENCED_COLUMN_NAME AS ref_column FROM information_schema.key_column_usage
        WHERE table_schema = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`.execute(handle.db);
  const rules = await sql<Row>`SELECT constraint_name AS constraint_name, delete_rule AS delete_rule
    FROM information_schema.referential_constraints
    WHERE ${pg ? sql`constraint_schema = 'public'` : sql`constraint_schema = DATABASE()`}`.execute(handle.db);
  const deleteRuleOf = new Map(rules.rows.map((r) => [str(r.constraint_name), str(r.delete_rule)]));
  const refOf = new Map(
    references.rows.map((r) => [
      str(r.constraint_name),
      `${str(r.ref_table)}(${str(r.ref_column)}) ON DELETE ${deleteRuleOf.get(str(r.constraint_name)) ?? '?'}`,
    ]),
  );

  const grouped = new Map<string, { table: string; type: string; columns: [number, string][] }>();
  for (const row of keys.rows) {
    const type = str(row.constraint_type);
    const name = str(row.constraint_name);
    if (type === 'CHECK' && !name.startsWith('ck_')) {
      continue;
    }
    const key = `${str(row.table_name)}:${type === 'PRIMARY KEY' ? 'PRIMARY' : name}`;
    const entry = grouped.get(key) ?? { table: str(row.table_name), type, columns: [] };
    if (row.column_name !== null) {
      entry.columns.push([Number(row.position), str(row.column_name)]);
    }
    grouped.set(key, entry);
  }
  const constraints = [...grouped.entries()].map(([key, { type, columns }]) => {
    const cols = columns
      .sort(([a], [b]) => a - b)
      .map(([, c]) => c)
      .join(',');
    const target = type === 'FOREIGN KEY' ? ` -> ${refOf.get(key.split(':')[1] ?? '') ?? '?'}` : '';
    return `${key} ${type}${type === 'CHECK' ? '' : `(${cols})`}${target}`;
  });

  return {
    tables: tables.rows.map((r) => str(r.table_name)).sort(),
    columns: Object.fromEntries(
      columns.rows
        .map((r): [string, string] => [
          `${str(r.table_name)}.${str(r.column_name)}`,
          `${pg ? postgresType(r) : mysqlType(r)} ${r.is_nullable === 'YES' ? 'null' : 'not null'}`,
        ])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
    constraints: constraints.sort(),
  };
}

describe('schema parity (AC-004.2)', () => {
  let mysql: DatabaseHandle;
  let postgres: DatabaseHandle;
  beforeAll(() => {
    mysql = openDatabase('mysql', 1);
    postgres = openDatabase('postgres', 1);
  });
  afterAll(async () => {
    await Promise.all([mysql.close(), postgres.close()]);
  });

  it('has the same tables, column types, nullability, keys, foreign keys and checks', async () => {
    const [my, pg] = await Promise.all([describeSchema(mysql), describeSchema(postgres)]);
    expect(my.tables).toHaveLength(9);
    expect(Object.keys(my.columns)).toHaveLength(60);
    expect(my.constraints).toHaveLength(29);
    expect(Object.values(pg.columns).some((c) => c.startsWith('UNMAPPED'))).toBe(false);
    expect(pg).toEqual(my);
  });

  it('declares every expected foreign key (inline REFERENCES would be silently ignored by MySQL)', async () => {
    const { constraints } = await describeSchema(mysql);
    expect(constraints.filter((c) => c.includes('FOREIGN KEY'))).toEqual([
      'allocation_history:fk_allocation_history_allocation FOREIGN KEY(allocation_id) -> allocations(id) ON DELETE NO ACTION',
      'allocations:fk_allocations_cycle FOREIGN KEY(cycle_id) -> cycles(id) ON DELETE NO ACTION',
      'allocations:fk_allocations_employee FOREIGN KEY(employee_id) -> employees(id) ON DELETE RESTRICT',
      'allocations:fk_allocations_team FOREIGN KEY(team_id) -> teams(id) ON DELETE RESTRICT',
      'employees:fk_employees_team FOREIGN KEY(team_id) -> teams(id) ON DELETE NO ACTION',
      'team_budgets:fk_team_budgets_cycle FOREIGN KEY(cycle_id) -> cycles(id) ON DELETE NO ACTION',
      'team_budgets:fk_team_budgets_team FOREIGN KEY(team_id) -> teams(id) ON DELETE RESTRICT',
    ]);
  });
});
