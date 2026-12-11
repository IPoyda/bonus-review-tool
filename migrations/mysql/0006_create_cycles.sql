-- bonus module: bonus cycles, identified by year
CREATE TABLE cycles (
  id VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT pk_cycles PRIMARY KEY (id),
  CONSTRAINT ck_cycles_status CHECK (status IN ('open', 'closed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;
