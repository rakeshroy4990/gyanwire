-- NSE capital-market holiday circular NSE/CMTR/71775.
INSERT INTO trading_calendar (trade_date, exchange, is_trading_day, session_type, description)
VALUES (DATE '2026-12-25', 'NSE', FALSE, 'HOLIDAY', 'Christmas')
ON CONFLICT (trade_date) DO NOTHING;
