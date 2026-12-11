-- organization module: look up the teams a manager runs
CREATE INDEX ix_teams_manager_user_id ON teams (manager_user_id);
