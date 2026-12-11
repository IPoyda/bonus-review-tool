-- auth module: users and their single role (ADR-0003)
CREATE TABLE users (
  id uuid NOT NULL,
  email varchar(255) NOT NULL,
  display_name varchar(255) NOT NULL,
  role varchar(16) NOT NULL,
  session_version integer NOT NULL,
  created_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT ck_users_role CHECK (role IN ('manager', 'people')),
  CONSTRAINT ck_users_session_version CHECK (session_version >= 1)
);
