-- paste this into the Replit database tab

DROP TABLE IF EXISTS allocations;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS teams;

CREATE TABLE teams (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  manager_email TEXT NOT NULL,
  bonus_budget NUMERIC(12,2) NOT NULL
);

CREATE TABLE employees (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  title TEXT,
  team_id INTEGER REFERENCES teams(id),
  base_salary NUMERIC(12,2) NOT NULL,
  rating TEXT
);

CREATE TABLE allocations (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  cycle TEXT NOT NULL DEFAULT '2026',
  amount NUMERIC(12,2) NOT NULL,
  justification TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (employee_id, cycle)
);

INSERT INTO teams (name, manager_email, bonus_budget) VALUES
  ('Payments', 'maya.chen@example.com', 30000),
  ('Growth', 'tom.okafor@example.com', 40000),
  ('Data', 'lena.novak@example.com', 25000);

INSERT INTO employees (name, email, title, team_id, base_salary, rating) VALUES
  ('Aisha Rahman', 'aisha.rahman@example.com', 'Senior Engineer', 1, 95000, 'Exceeds'),
  ('Ben Walsh', 'ben.walsh@example.com', 'Engineer', 1, 82000, 'Meets'),
  ('Carla Mendes', 'carla.mendes@example.com', 'Staff Engineer', 1, 120000, 'Exceeds'),
  ('Dev Patel', 'dev.patel@example.com', 'QA Engineer', 1, 70000, 'Meets'),
  ('Elena Rossi', 'elena.rossi@example.com', 'Product Manager', 2, 105000, 'Exceeds'),
  ('Farid Haddad', 'farid.haddad@example.com', 'Engineer', 2, 80000, 'Meets'),
  ('Grace Kim', 'grace.kim@example.com', 'Designer', 2, 78000, 'Outstanding'),
  ('Hugo Larsen', 'hugo.larsen@example.com', 'Data Engineer', 3, 90000, 'Meets'),
  ('Ines Silva', 'ines.silva@example.com', 'Analyst', 3, 65000, 'Exceeds'),
  ('Jonas Weber', 'jonas.weber@example.com', 'Senior Data Engineer', 3, 110000, 'Outstanding');

INSERT INTO allocations (employee_id, cycle, amount, justification, status, created_by) VALUES
  (1, '2026', 12000, 'Led the <b>card payments</b> migration', 'approved', 'maya.chen@example.com'),
  (3, '2026', 12000, 'Unblocked three teams on the ledger rewrite', 'pending', 'maya.chen@example.com'),
  (5, '2026', 9000, 'Shipped onboarding v2', 'pending', 'tom.okafor@example.com'),
  (10, '2026', 15000, 'Rebuilt the warehouse pipelines', 'approved', 'lena.novak@example.com');
