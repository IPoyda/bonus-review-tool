-- organization module: teams; manager_user_id refers to auth.users without a FK (ADR-0001)
CREATE TABLE teams (
  id uuid NOT NULL,
  name varchar(255) NOT NULL,
  manager_user_id uuid NOT NULL,
  created_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_teams PRIMARY KEY (id)
);
