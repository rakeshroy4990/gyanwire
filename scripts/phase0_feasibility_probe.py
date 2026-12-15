#!/usr/bin/env python3
"""
Phase 0 Data Feasibility & Corporate-Action Jump Reconciliation Probe.

Tests:
  1. 10Y OHLCV reachability & bar depth (Yahoo Finance chart API)
  2. Dual-adjustment / unexplained >35% raw daily jump detection vs split events
  3. Macro & Volatility index reachability (^NSEI, ^INDIAVIX, INR=X)
  4. NSE / BSE EOD Bhavcopy egress reachability check (detects CDN 403 blocks)

Usage:
  python3 scripts/phase0_feasibility_probe.py [--out phase0-probe.json]
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
SAMPLE_EQUITIES = ["RELIANCE.NS", "HDFCBANK.NS", "INFY.NS", "TCS.NS", "ITC.NS"]
SAMPLE_MACRO = ["^NSEI", "^INDIAVIX", "INR=X"]


def http_get(url: str, timeout: int = 12, extra_headers: dict[str, str] | None = None) -> tuple[int, str, str]:
    headers = {"User-Agent": UA, "Accept": "application/json,text/html,*/*"}
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read(2_500_000).decode("utf-8", errors="replace")
            return resp.status, body, ""
    except urllib.error.HTTPError as err:
        return err.code, "", str(err)
    except Exception as err:
        return 0, "", str(err)


def probe_yahoo_10y(symbol: str) -> dict[str, Any]:
    encoded = urllib.parse.quote(symbol, safe="")
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}"
        "?interval=1d&range=10y&events=div,split"
    )
    status, body, err = http_get(url)
    if status != 200 or not body:
        return {"symbol": symbol, "ok": False, "status": status, "error": err}

    try:
        root = json.loads(body)
        result = root.get("chart", {}).get("result", [])
        if not result:
            return {"symbol": symbol, "ok": False, "status": status, "error": "empty result"}
        r0 = result[0]
        timestamps = r0.get("timestamp") or []
        q0 = (r0.get("indicators", {}).get("quote") or [{}])[0]
        closes = q0.get("close") or []
        adj = ((r0.get("indicators", {}).get("adjclose") or [{}])[0]).get("adjclose") or []
        events = r0.get("events") or {}
        splits = events.get("splits") or {}
        dividends = events.get("dividends") or {}

        split_dates: set[str] = set()
        for sp in splits.values():
            ts = sp.get("date")
            if ts:
                split_dates.add(dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%d"))

        valid_bars = []
        for i, ts in enumerate(timestamps):
            c = closes[i] if i < len(closes) else None
            ac = adj[i] if i < len(adj) else None
            if c is None or not math.isfinite(c) or c <= 0:
                continue
            d = dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%d")
            valid_bars.append((d, float(c), float(ac) if ac is not None and math.isfinite(ac) else float(c)))

        unexplained_jumps = []
        for i in range(1, len(valid_bars)):
            prev_d, prev_c, _ = valid_bars[i - 1]
            cur_d, cur_c, _ = valid_bars[i]
            raw_ret = (cur_c - prev_c) / prev_c
            if abs(raw_ret) > 0.35 and cur_d not in split_dates and prev_d not in split_dates:
                unexplained_jumps.append({"date": cur_d, "rawReturnPct": round(raw_ret * 100.0, 2)})

        return {
            "symbol": symbol,
            "ok": len(valid_bars) >= 2000,
            "bars": len(valid_bars),
            "minDate": valid_bars[0][0] if valid_bars else None,
            "maxDate": valid_bars[-1][0] if valid_bars else None,
            "splitsCount": len(splits),
            "dividendsCount": len(dividends),
            "unexplainedJumpsOver35Pct": unexplained_jumps,
        }
    except Exception as ex:
        return {"symbol": symbol, "ok": False, "status": status, "error": str(ex)}


def probe_exchange_egress() -> dict[str, Any]:
    nse_status, _, nse_err = http_get(
        "https://www.nseindia.com/api/marketStatus",
        extra_headers={"Referer": "https://www.nseindia.com/"},
    )
    bse_status, _, bse_err = http_get(
        "https://api.bseindia.com/BseIndiaAPI/api/MarketStatus/w",
        extra_headers={"Referer": "https://www.bseindia.com/"},
    )
    return {
        "nseMarketStatus": {"status": nse_status, "reachable": 200 <= nse_status < 300, "error": nse_err},
        "bseMarketStatus": {"status": bse_status, "reachable": 200 <= bse_status < 300, "error": bse_err},
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Phase 0 data feasibility probes.")
    parser.add_argument("--out", default="", help="Optional JSON output path")
    args = parser.parse_args()

    report = {
        "ranAtUtc": dt.datetime.now(tz=dt.timezone.utc).isoformat(),
        "equities10y": [probe_yahoo_10y(s) for s in SAMPLE_EQUITIES],
        "macroSeries": [probe_yahoo_10y(s) for s in SAMPLE_MACRO],
        "exchangeEgress": probe_exchange_egress(),
    }

    equities_ok = all(r.get("ok") for r in report["equities10y"])
    jumps = sum(len(r.get("unexplainedJumpsOver35Pct", [])) for r in report["equities10y"])
    report["summary"] = {
        "equities10yPass": equities_ok,
        "unexplainedJumpsTotal": jumps,
        "nseReachableFromHost": report["exchangeEgress"]["nseMarketStatus"]["reachable"],
        "bseReachableFromHost": report["exchangeEgress"]["bseMarketStatus"]["reachable"],
    }

    encoded = json.dumps(report, indent=2)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            fh.write(encoded + "\n")
    print(encoded)
    return 0


if __name__ == "__main__":
    sys.exit(main())
