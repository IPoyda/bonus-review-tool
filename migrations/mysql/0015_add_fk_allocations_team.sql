-- bonus → organization: the team whose budget a bonus charges must exist (ADR-0001 amendment); dropped on extraction
ALTER TABLE allocations
  ADD CONSTRAINT fk_allocations_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE RESTRICT;
