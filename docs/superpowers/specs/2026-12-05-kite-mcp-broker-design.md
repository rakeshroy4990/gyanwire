# Kite MCP beside Tickertape

A signed-in person can connect Tickertape and Kite at the same time. Each broker’s tokens and last download are stored under that broker’s name. Opening a page reads the database. Refresh data is the only later call to the broker.

Kite’s server is `https://mcp.kite.trade/mcp`. It uses a public OAuth client with PKCE, scope `default`, and an authorization code. It does not issue a refresh token.

## Menu and page

The MCP Server menu keeps Tickertape and adds Kite. The Kite item opens `/share-market/kite`.

The page uses the shared page width (`account-page` / `--page`). Before connect it shows `https://mcp.kite.trade/mcp`, that sign-in happens on Kite, and that Gyanwire will read holdings, positions, margins, and mutual funds. Connect starts that sign-in. A signed-out person is asked to sign in to Gyanwire first and returns to this page.

After connect, the page shows when the copy was saved, Refresh data, and Disconnect. If a snapshot already exists and the connect-time download fails, that saved copy stays on screen. Four sections render the saved tool results. Prefer each tool’s structured data, and fall back to its text when structured data is absent.

- Holdings use `tradingsymbol`, `exchange`, `quantity`, `average_price`, `last_price`, and `pnl`.
- Positions read the `day` and `net` lists. Each row uses `tradingsymbol`, `quantity`, `product`, and `pnl`.
- Margins read `equity` and `commodity`. Show `net`. When `available` or `utilised` is an object, show its `cash` figure.
- Mutual funds use `fund` when present, otherwise `tradingsymbol`, plus `quantity`, `average_price`, `last_price`, and `pnl`.

A missing field is omitted. A tool Kite did not offer leaves that section empty. A tool error shows on that section. There is no Learn, News, or analyst page for Kite. The page says the figures are informational and that Kite is the source.

## Storage

Flyway migration `V54` adds `broker TEXT NOT NULL DEFAULT 'tickertape'` to the existing tables and changes the keys:

- `tickertape_connections` primary key becomes `(user_id, broker)`.
- `tickertape_snapshots` primary key becomes `(user_id, broker, symbol)`.

Existing rows are `tickertape`. Kite rows use `kite`. One person can have both. Disconnect deletes only that broker’s connection. Snapshots stay, which matches Tickertape today. The page loads a snapshot only while that broker is connected.

The account snapshot uses an empty symbol. Kite’s snapshot is one JSON document with the four tool results. A successful refresh replaces that document. A failed refresh does not delete it.

`tickertape_oauth_clients` stays keyed by redirect URL. Kite’s callback registers its own client. One-time login states stay as they are. The Kite callback is its own endpoint, so a Tickertape return cannot be written onto a Kite row.

Store methods take the broker name. Every current Tickertape call passes `tickertape`.

## Connect

Kite endpoints:

- `POST /api/integrations/kite/connect`
- `GET /api/integrations/kite/callback`
- `GET /api/integrations/kite/status`
- `GET /api/integrations/kite/data`
- `POST /api/integrations/kite/refresh`
- `POST /api/integrations/kite/disconnect`

Connect discovers `https://mcp.kite.trade/.well-known/oauth-authorization-server`, registers a public client, and sends the browser to the authorize URL. Registration asks for `authorization_code` only, auth method `none`, and scope `default`. The authorize request uses PKCE S256, scope `default`, and resource `https://mcp.kite.trade/mcp`.

Authorize, register, token, and MCP URLs must use host `mcp.kite.trade`. Any other host is rejected before the browser is sent. Kite does not use Tickertape’s CloudFront preflight.

The callback stores the access token on `(user_id, kite)`. The refresh token column is empty. A blank scope is stored as `default`. Any other scope is rejected. `expires_at` comes from `expires_in` when Kite sends it. A successful connect then tries one download. If that download fails, the connection still stands and the page offers Refresh data.

Kite is a new service with one Spring constructor. It uses the existing HTTP transport and the connection store with broker `kite`. It does not go through Tickertape’s scope check.

Tickertape’s registration, scope (`market_data` and `portfolio`), hosts, and refresh-token grant stay as they are.

## Refresh and reads

`GET /api/integrations/kite/data` returns the saved `kite` snapshot and does not call Kite. `POST /api/integrations/kite/refresh` is the live call.

Refresh opens an MCP session with the stored access token, lists tools, and calls only:

- `get_holdings`
- `get_positions`
- `get_margins`
- `get_mf_holdings`

Order, modify, cancel, and GTT tools are not called. If one allowed tool fails, that result is stored as an error and the other results are still saved. Access and refresh tokens are removed from the payload before it is stored or returned.

Kite has no refresh-token grant. A 401 does not attempt one. The last snapshot stays, and the page tells the person to connect again.

## Failures

Canceling on Kite, or returning without a code, redirects to the Kite page with “Kite did not connect.” A bad token exchange, a missing access token, or a non-blank scope other than `default` redirects with “Kite could not finish connecting,” and no Kite connection row is saved.

If Kite blocks a refresh, or the session is expired, the previous document stays. The notice says the last saved copy is unchanged and that the person can connect again. If nothing has been saved yet, the page shows the error and leaves the connection in place so Refresh data can be tried again.

## Configuration

Defaults live in `application.properties` and are documented in `.env.example`:

- `KITE_MCP_URL=https://mcp.kite.trade/mcp`
- `KITE_MCP_RESOURCE=https://mcp.kite.trade/mcp`
- `KITE_AUTH_METADATA_URL=https://mcp.kite.trade/.well-known/oauth-authorization-server`
- `KITE_REDIRECT_URI` default `http://localhost:8080/api/integrations/kite/callback`, with the deployed callback commented beside the Tickertape one
- `KITE_AUTH_HOST=mcp.kite.trade`
- `KITE_MCP_HOST=mcp.kite.trade`

## Tests

- Store reads and writes include the broker. A `kite` snapshot is not returned for `tickertape`, and a second connection row for the same person is `kite`. The migration SQL defaults existing rows to `tickertape` and replaces the primary keys. This project has no database-backed migration test, so that SQL is reviewed in the migration file and the store behavior is covered by the service test.
- The Kite authorize URL uses host `mcp.kite.trade`, scope `default`, PKCE S256, and resource `https://mcp.kite.trade/mcp`.
- The registration body requests `authorization_code` only.
- A token response with no refresh token still saves the Kite connection.
- A non-blank scope other than `default`, and an authorize or token URL on another host, are rejected. A blank scope is stored as `default`.
- Refresh calls only the four allowed tools.
- Opening the saved-data endpoint does not call Kite. A blocked refresh leaves the previous snapshot bytes in place.
- The page payload contains no access token, refresh token, or code verifier.
- A Spring context smoke test constructs the Kite controller and service. The Tickertape wiring test still passes.
- The menu lists Tickertape and Kite. The Kite page renders the four sections from a saved payload.

## Out of scope

Placing, modifying, or cancelling orders. GTT orders. Quotes, historical data, and profile. Learn, News, and analyst pages for Kite. Renaming the Tickertape tables. A refresh-token grant Kite does not offer.
