-- bonus module: append-only audit trail of allocation changes (E1)
CREATE TABLE allocation_history (
  id uuid NOT NULL,
  allocation_id uuid NOT NULL,
  cycle_id varchar(16) NOT NULL,
  employee_id uuid NOT NULL,
  action varchar(16) NOT NULL,
  old_amount numeric(12,2),
  new_amount numeric(12,2) NOT NULL,
  old_status varchar(16),
  new_status varchar(16) NOT NULL,
  old_justification varchar(500),
  new_justification varchar(500) NOT NULL,
  actor_user_id uuid NOT NULL,
  occurred_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_allocation_history PRIMARY KEY (id),
  CONSTRAINT fk_allocation_history_allocation FOREIGN KEY (allocation_id) REFERENCES allocations (id),
  CONSTRAINT ck_allocation_history_action CHECK (action IN ('created', 'updated', 'approved'))
);
