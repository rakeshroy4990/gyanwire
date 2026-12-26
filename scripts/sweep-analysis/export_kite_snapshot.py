#!/usr/bin/env python3
"""Export the saved Kite snapshot used by Deep Analysis. No tokens are written."""

from __future__ import annotations

import json
import pathlib
import sys

import psycopg2

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(__file__).resolve().parent / "baseline" / "raw" / "kite-saved.json"


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    path = ROOT / ".env"
    for line in path.read_text().splitlines():
        if not line.strip() or line.strip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def connect(env: dict[str, str]):
    url = env["SPRING_DATASOURCE_URL"]
    rest = url.split("://", 1)[1]
    hostport, dbq = rest.split("/", 1)
    db = dbq.split("?", 1)[0]
    host, port = hostport.rsplit(":", 1)
    return psycopg2.connect(
        host=host,
        port=port,
        dbname=db,
        user=env["SPRING_DATASOURCE_USERNAME"],
        password=env["SPRING_DATASOURCE_PASSWORD"],
        connect_timeout=20,
    )


def main() -> int:
    env = load_env()
    conn = connect(env)
    cur = conn.cursor()
    cur.execute(
        """
        SELECT payload::text, fetched_at
        FROM tickertape_snapshots
        WHERE broker = 'kite' AND symbol = ''
        ORDER BY fetched_at DESC
        LIMIT 1
        """
    )
    row = cur.fetchone()
    conn.close()
    if not row:
        print("No saved Kite snapshot found.", file=sys.stderr)
        return 1
    payload = json.loads(row[0])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"savedAt": str(row[1]), "payload": payload}, indent=2))
    holdings = []
    for item in payload.get("results") or []:
        if item.get("name") == "get_holdings":
            holdings = item.get("data") or []
    print(f"Wrote {OUT} holdings={len(holdings)} savedAt={row[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
