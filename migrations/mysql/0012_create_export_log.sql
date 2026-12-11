-- payroll module: who exported payroll data, and when (E1)
CREATE TABLE export_log (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  cycle_id VARCHAR(16) NOT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  row_count INT NOT NULL,
  exported_at DATETIME(3) NOT NULL,
  CONSTRAINT pk_export_log PRIMARY KEY (id),
  CONSTRAINT ck_export_log_row_count CHECK (row_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;
