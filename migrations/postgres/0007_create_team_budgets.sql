-- bonus module: budget per team and cycle; its row is the BR2 lock. team_id has no FK (ADR-0001)
CREATE TABLE team_budgets (
  team_id uuid NOT NULL,
  cycle_id varchar(16) NOT NULL,
  budget numeric(12,2) NOT NULL,
  CONSTRAINT pk_team_budgets PRIMARY KEY (team_id, cycle_id),
  CONSTRAINT fk_team_budgets_cycle FOREIGN KEY (cycle_id) REFERENCES cycles (id),
  CONSTRAINT ck_team_budgets_budget CHECK (budget >= 0)
);
