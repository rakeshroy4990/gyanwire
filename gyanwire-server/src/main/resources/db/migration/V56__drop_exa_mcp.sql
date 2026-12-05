-- Exa is no longer part of the product. Drop the connection tables
-- created by V53 and V55.

DROP TABLE IF EXISTS exa_oauth_states;
DROP TABLE IF EXISTS exa_connections;
DROP TABLE IF EXISTS exa_oauth_clients;
