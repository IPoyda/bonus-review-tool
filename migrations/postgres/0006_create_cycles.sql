-- bonus module: bonus cycles, identified by year
CREATE TABLE cycles (
  id varchar(16) NOT NULL,
  status varchar(16) NOT NULL,
  created_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_cycles PRIMARY KEY (id),
  CONSTRAINT ck_cycles_status CHECK (status IN ('open', 'closed'))
);
