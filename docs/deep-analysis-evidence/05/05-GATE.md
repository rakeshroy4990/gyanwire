# 05-GATE · Snapshot freshness passed

HEAD 7555f3e1a75ee8964d6c2ef35a95683434bcf9b9 plus cumulative working changes. This step changed the trading calendar, stock endpoint, fundamentals merge, stock input, holdings mapper and Stock Plan. The red unit run exposed all four missing behaviors. The first browser run found a rendering exception when adjusted prices were evaluated. Correcting the shadowed helper fixed it.

| Command | Result |
|---|---|
| npm run test:client | 899 passed in 107 files, zero failures or skips |
| cd gyanwire-server && ./gradlew test --rerun-tasks | 629 passed, zero failures or skips |
| PLAYWRIGHT_BASE_URL=http://localhost:5198 npm run test:e2e -- 'deep-analysis-.*[.]spec[.]js' --workers=1 --retries=0 --reporter=list --output=/tmp/gyanwire-step05-verified | 48 passed in 56.9 seconds, zero failures or skips |
| git diff --check | Passed |

The browser quote carries an explicit fixture session. A broker response without that field uses a qualifying raw close where available. Where fund publication time or split reconciliation is missing, the app records the gap instead of substituting retrieval time or inferring a split from a quote gap. Holiday and special-session accuracy relies on the configured exchange calendar.
