-- bonus module: BR2 budget totals per team and cycle
CREATE INDEX ix_allocations_team_cycle_status ON allocations (team_id, cycle_id, status);
