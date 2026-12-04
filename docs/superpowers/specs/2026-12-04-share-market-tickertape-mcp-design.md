# Share Market Tickertape MCP

## Entry

When Share Market is selected on the news page, an MCP Server link opens `/share-market/mcp`. It does not filter news.

## Page

The page uses the shared page width. Before connect it shows `https://mcp.tickertape.in/mcp`, that sign-in happens on Tickertape, and that the request is limited to market data and portfolio. Connect starts that sign-in. A signed-out person is asked to sign in to Gyanwire first and returns to this page.

After Tickertape sends the person back, the page lists the tools and shows the data that came back: portfolio and other tools that need no input, plus a quote when a ticker is entered. Disconnect removes the saved connection.

## Connection

Gyanwire registers a public OAuth client, uses PKCE, and stores access and refresh tokens on the server against the Gyanwire user. The browser never receives those tokens. The authorization request asks only for `market_data` and `portfolio`. Tools whose names place, buy, sell, or cancel an order are not called. Authorization and MCP hosts must stay on Tickertape.

## Failure

Canceling on Tickertape returns to the setup details. A rejected session offers Connect again. One failed tool shows its error on that card.

## Tests

Cover the scope, the PKCE challenge, a mismatched return, trade tools left uncalled, and that tokens are absent from the page payload. A Spring context smoke test constructs the new beans.
