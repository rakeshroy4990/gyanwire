# Deep Analysis sweep

Runs the existing Deep Analysis calculators for every saved Kite holding and writes the before-baseline.

```bash
python3 scripts/sweep-analysis/export_kite_snapshot.py
# If authenticated API dumps are not already in baseline/raw/api, collect them from a signed-in Deep Analysis session.
node scripts/sweep-analysis/run.mjs
```

Outputs:

- `baseline/raw/` raw Kite, 10-year, brief, and per-stock calculator output
- `baseline/sweep-report.csv` one row per stock per failed check
- `baseline/load-log.json` every holding, including load failures

This is a software check of contradictions. It is not investment advice.
