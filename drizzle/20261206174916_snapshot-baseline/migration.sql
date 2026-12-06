-- Drizzle 1.0 reads the 0.x snapshots slightly differently: checks without
-- table-qualified columns, and the location column with its SRID. The
-- database already matches the schema, so this migration only records the
-- new snapshot and changes nothing.
SELECT 1;
