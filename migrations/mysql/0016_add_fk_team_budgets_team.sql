-- bonus → organization: a budget belongs to an existing team (ADR-0001 amendment); dropped on extraction
ALTER TABLE team_budgets
  ADD CONSTRAINT fk_team_budgets_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE RESTRICT;
