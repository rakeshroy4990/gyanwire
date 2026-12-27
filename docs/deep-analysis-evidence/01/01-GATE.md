# 01-GATE · Baseline passed

HEAD was 7555f3e1a75ee8964d6c2ef35a95683434bcf9b9. The pre-existing dirty paths were .firebase/hosting.ZGlzdA.cache and the four untracked planning files. Step 01 changed only the Deep Analysis browser tests, their fixtures and execution evidence. Production code was unchanged. Git diff --check passed.

Node v24.11.0, npm 11.16.0 and Java 21.0.10 ran the Java 17-targeted project tests. Gradle and Vite needed local sandbox escalation for the cache and listener respectively.

| Command | Observed result |
|---|---|
| npm run test:client | 888 passed, 0 failed, 0 skipped |
| cd gyanwire-server && ./gradlew test --rerun-tasks | 622 passed, 0 failed, 0 skipped. XML in gyanwire-server/build/test-results/test |
| PLAYWRIGHT_BASE_URL=http://localhost:5198 npm run test:e2e -- 'deep-analysis-.*[.]spec[.]js' --workers=1 --retries=0 --reporter=list --output=/tmp/gyanwire-step01-final --quiet | 37 passed, 0 failed, 0 skipped in 43.6 seconds |

Browser setup used npm run dev:client -- --port 5198. The baseline tests check fixture repeatability and request isolation. See 01-A.md, 01-B.md and 01-C.md for results and the regression inventory.
