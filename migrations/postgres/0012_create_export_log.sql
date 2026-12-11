-- payroll module: who exported payroll data, and when (E1)
CREATE TABLE export_log (
  id uuid NOT NULL,
  cycle_id varchar(16) NOT NULL,
  actor_user_id uuid NOT NULL,
  row_count integer NOT NULL,
  exported_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_export_log PRIMARY KEY (id),
  CONSTRAINT ck_export_log_row_count CHECK (row_count >= 0)
);
