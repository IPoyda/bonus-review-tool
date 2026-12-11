-- bonus → organization: the employee a bonus pays must exist (ADR-0001 amendment); dropped on extraction
ALTER TABLE allocations
  ADD CONSTRAINT fk_allocations_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE RESTRICT;
