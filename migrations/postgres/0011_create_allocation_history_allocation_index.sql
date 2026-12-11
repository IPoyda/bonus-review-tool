-- bonus module: history of one allocation in order
CREATE INDEX ix_allocation_history_allocation ON allocation_history (allocation_id, occurred_at);
