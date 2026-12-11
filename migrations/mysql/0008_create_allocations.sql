-- bonus module: one bonus per employee and cycle; employee_id/team_id have no FK (ADR-0001)
CREATE TABLE allocations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  employee_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  team_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  cycle_id VARCHAR(16) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  justification VARCHAR(500) NOT NULL,
  status VARCHAR(16) NOT NULL,
  version INT NOT NULL,
  created_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  approved_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
  approved_at DATETIME(3),
  CONSTRAINT pk_allocations PRIMARY KEY (id),
  CONSTRAINT uq_allocations_employee_cycle UNIQUE (employee_id, cycle_id),
  CONSTRAINT fk_allocations_cycle FOREIGN KEY (cycle_id) REFERENCES cycles (id),
  CONSTRAINT ck_allocations_amount CHECK (amount >= 0),
  CONSTRAINT ck_allocations_status CHECK (status IN ('pending', 'approved')),
  CONSTRAINT ck_allocations_version CHECK (version >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;
