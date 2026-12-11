-- bonus module: one bonus per employee and cycle; employee_id/team_id have no FK (ADR-0001)
CREATE TABLE allocations (
  id uuid NOT NULL,
  employee_id uuid NOT NULL,
  team_id uuid NOT NULL,
  cycle_id varchar(16) NOT NULL,
  amount numeric(12,2) NOT NULL,
  justification varchar(500) NOT NULL,
  status varchar(16) NOT NULL,
  version integer NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz(3) NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz(3) NOT NULL,
  approved_by uuid,
  approved_at timestamptz(3),
  CONSTRAINT pk_allocations PRIMARY KEY (id),
  CONSTRAINT uq_allocations_employee_cycle UNIQUE (employee_id, cycle_id),
  CONSTRAINT fk_allocations_cycle FOREIGN KEY (cycle_id) REFERENCES cycles (id),
  CONSTRAINT ck_allocations_amount CHECK (amount >= 0),
  CONSTRAINT ck_allocations_status CHECK (status IN ('pending', 'approved')),
  CONSTRAINT ck_allocations_version CHECK (version >= 1)
);
