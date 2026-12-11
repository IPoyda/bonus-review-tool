-- organization module: employees, base salary is confidential (BR6)
CREATE TABLE employees (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  title VARCHAR(255),
  team_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  base_salary DECIMAL(12,2) NOT NULL,
  rating VARCHAR(32),
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT pk_employees PRIMARY KEY (id),
  CONSTRAINT uq_employees_email UNIQUE (email),
  CONSTRAINT fk_employees_team FOREIGN KEY (team_id) REFERENCES teams (id),
  CONSTRAINT ck_employees_base_salary CHECK (base_salary > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;
