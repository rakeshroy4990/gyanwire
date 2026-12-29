-- Archive identity is venue specific. Existing issuer records and portfolio keys are untouched.
CREATE TABLE market_listing (
 id bigserial PRIMARY KEY, venue text NOT NULL CHECK(venue IN ('NSE','BSE')),
 instrument text NOT NULL, symbol text NOT NULL, series text NOT NULL, bse_code text,
 isin text, company text, sector text, industry text, status text NOT NULL DEFAULT 'UNKNOWN',
 listed_on date, delisted_on date, first_seen date NOT NULL, last_seen date NOT NULL,
 actions_verified_from date, actions_verified_through date, actions_source text,
 CHECK(actions_verified_from<=actions_verified_through),
 CHECK(listed_on<=delisted_on), CHECK(status IN ('ACTIVE','SUSPENDED','DELISTED','UNKNOWN')),
 UNIQUE(venue,instrument)
);
CREATE INDEX market_isin ON market_listing(isin);
CREATE TABLE market_alias (
 listing_id bigint REFERENCES market_listing NOT NULL, symbol text NOT NULL, series text NOT NULL,
 first_seen date NOT NULL, last_seen date NOT NULL, PRIMARY KEY(listing_id,symbol,series)
);
CREATE INDEX market_symbol ON market_alias(symbol);
CREATE TABLE market_archive (
 venue text NOT NULL, session_date date NOT NULL, state text NOT NULL DEFAULT 'PENDING',
 attempts integer NOT NULL DEFAULT 0, retry_at timestamptz, requested_at timestamptz, lease uuid, detail text,
 raw_path text, checksum text, parquet_path text, records bigint NOT NULL DEFAULT 0,
 raw_bytes bigint NOT NULL DEFAULT 0, parquet_bytes bigint NOT NULL DEFAULT 0,
 published_at timestamptz, PRIMARY KEY(venue,session_date)
);
CREATE INDEX market_queue ON market_archive(state,retry_at,session_date);
-- Exchange-confirmed exceptions, including special sessions.
CREATE TABLE market_session (
 venue text NOT NULL, session_date date NOT NULL, is_open boolean NOT NULL,
 PRIMARY KEY(venue,session_date)
);
CREATE TABLE market_action (
 listing_id bigint REFERENCES market_listing NOT NULL, ex_date date NOT NULL,
 shares_per_old numeric NOT NULL DEFAULT 1 CHECK(shares_per_old>0),
 cash_per_old numeric NOT NULL DEFAULT 0 CHECK(cash_per_old>=0),
 source text NOT NULL, PRIMARY KEY(listing_id,ex_date)
);
CREATE VIEW market_directory WITH (security_invoker=true) AS
 SELECT m.id,m.venue,m.instrument,m.symbol,m.series,m.bse_code,m.isin,
 coalesce(m.company,s.company_name,m.symbol) company,coalesce(m.sector,p.sector) sector,
 coalesce(m.industry,p.industry) industry,m.status,coalesce(m.listed_on,CASE WHEN m.venue='NSE' THEN s.listed_date END) listed_on,
 coalesce(m.delisted_on,CASE WHEN m.venue='NSE' THEN s.delisted_date END) delisted_on,m.first_seen,m.last_seen,
 m.actions_verified_from,m.actions_verified_through
 FROM market_listing m LEFT JOIN securities s ON m.isin=s.isin
 LEFT JOIN LATERAL (SELECT sector,industry FROM sector_classification_pit
    WHERE security_id=s.security_id AND effective_from<=current_date
    AND (effective_to IS NULL OR effective_to>=current_date) ORDER BY effective_from DESC LIMIT 1) p ON true;
SELECT gyanwire_lock('market_listing');
SELECT gyanwire_lock('market_alias');
SELECT gyanwire_lock('market_archive');
SELECT gyanwire_lock('market_session');
SELECT gyanwire_lock('market_action');
REVOKE ALL ON market_directory FROM PUBLIC;
