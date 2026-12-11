-- organization module: employees by team
CREATE INDEX ix_employees_team_id ON employees (team_id);
