\set ON_ERROR_STOP on
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tharai') THEN
    CREATE ROLE tharai LOGIN CREATEDB PASSWORD 'tharai';
  END IF;
END
$$;
ALTER ROLE tharai WITH LOGIN CREATEDB PASSWORD 'tharai';
SELECT 'CREATE DATABASE tharai_fleet OWNER tharai'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'tharai_fleet')\gexec
ALTER DATABASE tharai_fleet OWNER TO tharai;
SELECT rolname, rolcanlogin, rolcreatedb FROM pg_roles WHERE rolname = 'tharai';
\echo THARAI_SETUP_OK
