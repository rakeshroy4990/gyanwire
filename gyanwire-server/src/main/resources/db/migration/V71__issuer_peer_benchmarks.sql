-- Related businesses are explicitly sourced context, never direct industry members.
CREATE TABLE issuer_peer_benchmarks (
    isin_a text NOT NULL CHECK (isin_a ~ '^INE[A-Z0-9]{9}$'),
    isin_b text NOT NULL CHECK (isin_b ~ '^INE[A-Z0-9]{9}$'),
    source_url text NOT NULL CHECK (source_url ~ '^https://'),
    observed_on date NOT NULL,
    PRIMARY KEY(isin_a,isin_b),
    CHECK(isin_a < isin_b)
);
CREATE INDEX issuer_peer_benchmarks_reverse ON issuer_peer_benchmarks(isin_b);
SELECT gyanwire_lock('issuer_peer_benchmarks');
-- Retry state lets bounded batches progress even when individual quotes are incomplete.
CREATE TABLE issuer_industry_sync_state (
    isin text PRIMARY KEY CHECK (isin ~ '^INE[A-Z0-9]{9}$'),
    retry_on date NOT NULL
);
SELECT gyanwire_lock('issuer_industry_sync_state');

-- Sourced issuer membership, ISIN verified against 23 Dec 2026 NSE CM bhavcopy.
-- Source URLs are issuer-level exchange quotes where available; GE Power and
-- Canara HSBC are corroborated by public industry/peer listings.
-- These additions are not claimed to be complete market rosters.
INSERT INTO issuer_industry_master(isin,basic_industry_code,industry_group,basic_industry,source_url,observed_on) VALUES
('INE152A01029','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.nseindia.in/get-quote/equity/THERMAX/Thermax-Limited',DATE '2026-12-30'),
('INE257A01026','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://nseindia.in/get-quote/equity/BHEL/Bharat-Heavy-Electricals-Limited',DATE '2026-12-30'),
('INE1NPP01017','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.nseindia.in/get-quote/equity/ENRIN/Siemens-Energy-India-Limited',DATE '2026-12-30'),
('INE152M01016','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.nseindia.in/get-quote/equity/TRITURBINE/Triveni-Turbine-Limited',DATE '2026-12-30'),
('INE878A01011','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.screener.in/company/GVPIL/consolidated/',DATE '2026-12-30'),
('INE117A01022','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.nseindia.in/get-quote/equity/ABB/ABB-India-Limited',DATE '2026-12-30'),
('INE003A01024','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.nseindia.in/get-quote/equity/SIEMENS/Siemens-Limited',DATE '2026-12-30'),
('INE067A01029','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://nseindia.in/get-quote/equity/CGPOWER/CG-Power-and-Industrial-Solutions-Limited',DATE '2026-12-30'),
('INE07Y701011','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.screener.in/market/IN07/IN0702/IN070203/IN070203001/',DATE '2026-12-30'),
('INE200A01026','IN070203001','Electrical Equipment','Heavy Electrical Equipment','https://www.nseindia.in/get-quote/equity/GVT%26D/GE-Vernova-T%26D-India-Limited',DATE '2026-12-30'),
('INE0J1Y01017','IN050104002','Insurance','Life Insurance','https://www.nseindia.in/get-quote/equity/LICI/Lici-Ns',DATE '2026-12-30'),
('INE123W01016','IN050104002','Insurance','Life Insurance','https://www.nseindia.in/get-quote/equity/SBILIFE/Sbi-Life-Insurance',DATE '2026-12-30'),
('INE795G01014','IN050104002','Insurance','Life Insurance','https://www.nseindia.in/get-quote/slb/HDFCLIFE/HDFC-Life-Insurance-Company-Limited',DATE '2026-12-30'),
('INE726G01019','IN050104002','Insurance','Life Insurance','https://www.nseindia.in/get-quote/slb/ICICILIFE/ICICI-Life-Insurance-Limited',DATE '2026-12-30'),
('INE01TY01017','IN050104002','Insurance','Life Insurance','https://www.nseindia.in/get-quote/equity/SBILIFE/Sbi-Life-Insurance',DATE '2026-12-30'),
('INE180A01020','IN050104002','Insurance','Life Insurance','https://www.nseindia.in/get-quote/slb/MFSL/Max-Financial-Services-Limited',DATE '2026-12-30'),
('INE858B01029','IN070101001','Construction','Civil Construction','https://www.nseindia.in/get-quote/equity/ISGEC/Isgec-Heavy-Engineering-Limited',DATE '2026-12-30'),
('INE0OAF01028','IN070204008','Industrial Manufacturing','Industrial Products','https://www.nseindia.in/get-quote/equity/JNKINDIA/JNK-India-Limited',DATE '2026-12-30')
ON CONFLICT (isin) DO NOTHING;

-- ISGEC and JNK appear in the user-provided business comparison, but NSE
-- assigns them different basic industries. Keep them as contextual benchmarks.
INSERT INTO issuer_peer_benchmarks(isin_a,isin_b,source_url,observed_on) VALUES
('INE152A01029','INE858B01029','https://www.screener.in/company/ISGEC/',DATE '2026-12-30'),
('INE0OAF01028','INE152A01029','https://www.nseindia.in/get-quote/equity/JNKINDIA/JNK-India-Limited',DATE '2026-12-30'),
-- Max Financial is a life-insurance holding company, not an operating insurer.
('INE0J1Y01017','INE180A01020','https://www.nseindia.in/get-quote/equity/MFSL/Max-Financial-Services-Limited',DATE '2026-12-30'),
('INE123W01016','INE180A01020','https://www.nseindia.in/get-quote/equity/MFSL/Max-Financial-Services-Limited',DATE '2026-12-30'),
('INE180A01020','INE795G01014','https://www.nseindia.in/get-quote/equity/MFSL/Max-Financial-Services-Limited',DATE '2026-12-30'),
('INE180A01020','INE726G01019','https://www.nseindia.in/get-quote/equity/MFSL/Max-Financial-Services-Limited',DATE '2026-12-30'),
('INE01TY01017','INE180A01020','https://www.nseindia.in/get-quote/equity/MFSL/Max-Financial-Services-Limited',DATE '2026-12-30')
ON CONFLICT DO NOTHING;
