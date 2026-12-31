-- ISIN-level basic industry classification, independent of provider coverage and listing venue.
-- Source-backed snapshot; subsequent dated imports may expand/correct membership.
CREATE TABLE issuer_industry_master (
    isin text PRIMARY KEY CHECK (isin ~ '^INE[A-Z0-9]{9}$'),
    basic_industry_code text NOT NULL CHECK (basic_industry_code ~ '^IN[0-9]{9}$'),
    industry_group text NOT NULL CHECK (btrim(industry_group) <> ''),
    basic_industry text NOT NULL CHECK (btrim(basic_industry) <> ''),
    source_url text NOT NULL CHECK (source_url ~ '^https://'),
    observed_on date NOT NULL
);
CREATE INDEX issuer_industry_master_code ON issuer_industry_master(basic_industry_code, isin);
SELECT gyanwire_lock('issuer_industry_master');

-- Initial sourced batch: NSE quote Basic Industry (IPL: Screener industry group), ISINs reconciled against 23 Dec 2026 NSE CM bhavcopy.
-- This is not a complete industry roster; import additional verified ISINs using exchange-reference.
INSERT INTO issuer_industry_master(isin,basic_industry_code,industry_group,basic_industry,source_url,observed_on) VALUES
('INE221J01015','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/SHARDACROP/Sharda-Cropchem-Limited',DATE '2026-12-30'),
('INE628A01036','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/UPL/UPL-Limited',DATE '2026-12-30'),
('INE603J01030','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/PIIND/PI-Industries-Limited',DATE '2026-12-30'),
('INE258G01013','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/SUMICHEM/Sumitomo-Chemical-India-Limited',DATE '2026-12-30'),
('INE295D01020','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/NACLIND/NACL-Industries-Limited',DATE '2026-12-30'),
('INE0D6701023','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.screener.in/market/IN01/IN0101/IN010102/IN010102002/',DATE '2026-12-30'),
('INE694N01015','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/HERANBA/Heranba-Industries-Limited',DATE '2026-12-30'),
('INE613A01020','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/RALLIS/Rallis-India-Limited',DATE '2026-12-30'),
('INE435G01025','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/DHANUKA/Dhanuka-Agritech-Limited',DATE '2026-12-30'),
('INE462A01022','IN010102002','Fertilizers & Agrochemicals','Pesticides & Agrochemicals','https://www.nseindia.in/get-quote/equity/BAYERCROP/Bayer-Cropscience-Limited',DATE '2026-12-30')
ON CONFLICT (isin) DO NOTHING;
