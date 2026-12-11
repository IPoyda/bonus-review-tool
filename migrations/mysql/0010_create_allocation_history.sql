-- bonus module: append-only audit trail of allocation changes (E1)
CREATE TABLE allocation_history (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  allocation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  cycle_id VARCHAR(16) NOT NULL,
  employee_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  action VARCHAR(16) NOT NULL,
  old_amount DECIMAL(12,2),
  new_amount DECIMAL(12,2) NOT NULL,
  old_status VARCHAR(16),
  new_status VARCHAR(16) NOT NULL,
  old_justification VARCHAR(500),
  new_justification VARCHAR(500) NOT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  occurred_at DATETIME(3) NOT NULL,
  CONSTRAINT pk_allocation_history PRIMARY KEY (id),
  CONSTRAINT fk_allocation_history_allocation FOREIGN KEY (allocation_id) REFERENCES allocations (id),
  CONSTRAINT ck_allocation_history_action CHECK (action IN ('created', 'updated', 'approved'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;
