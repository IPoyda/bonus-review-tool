import { describe, expect, it } from 'vitest';

import { mysqlConnectionOptions } from './connection.js';

describe('mysqlConnectionOptions (review 2, finding 9)', () => {
  it('takes only connection fields from the URL; driver options cannot be overridden by query parameters', () => {
    const options = mysqlConnectionOptions(
      'mysql://app:p%40ss@db.internal:3307/bonuses?multipleStatements=true&decimalNumbers=true&allowPublicKeyRetrieval=true',
    );
    expect(options).toEqual({
      host: 'db.internal',
      port: 3307,
      user: 'app',
      password: 'p@ss',
      database: 'bonuses',
      allowPublicKeyRetrieval: true,
    });
  });

  it('defaults to port 3306 and no public key retrieval', () => {
    expect(mysqlConnectionOptions('mysql://u:p@db/b')).toMatchObject({
      port: 3306,
      allowPublicKeyRetrieval: false,
    });
  });
});
