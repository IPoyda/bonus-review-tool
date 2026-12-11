-- organization module: employees, base salary is confidential (BR6)
CREATE TABLE employees (
  id uuid NOT NULL,
  name varchar(255) NOT NULL,
  email varchar(255) NOT NULL,
  title varchar(255),
  team_id uuid NOT NULL,
  base_salary numeric(12,2) NOT NULL,
  rating varchar(32),
  created_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_employees PRIMARY KEY (id),
  CONSTRAINT uq_employees_email UNIQUE (email),
  CONSTRAINT fk_employees_team FOREIGN KEY (team_id) REFERENCES teams (id),
  CONSTRAINT ck_employees_base_salary CHECK (base_salary > 0)
);
