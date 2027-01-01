# Project architecture

- Extend the existing Docker Express server for direct Tibber calls; the Unraid deployment must not depend on a separate hosted backend.
- Keep the Tibber personal access token in the container's `TIBBER_API_TOKEN` environment variable, never in browser configuration or API responses; authorize Tibber endpoints against the configured dashboard HA token to avoid anonymous household-data access.
- Use Tibber GraphQL daily consumption costs and quarter-hour current prices, not the device-focused Data API, because household usage and daily cost are available together there.
- Use the shared Tibber settings editor for main and mobile-owned widgets so both expose identical options; prefix layout IDs with `tibber_`.
- Normalize Tibber history into complete calendar days in the home's time zone; missing data stays null and is never inferred from current prices.
- Fetch enough Tibber daily history for the entire current month independently of chart range; monthly totals use reported readings through today in the home's time zone, while charts exclude unfinished days.
- Keep Tibber headers shrink-free and its chart flexibly sized with zero minimum height; use the configured chart height as a natural-size preference so grouped cards can shrink without overflowing.
- Serve MCP from the Express server (`mcp-server.cjs`, `POST /mcp`), not a hosted function, because the data lives in `/data` and the HA cache inside the container; it stays off unless `MCP_API_TOKEN` is set and uses that dedicated key.
- MCP tools never return or accept stored credentials and offer no Home Assistant device control; register chore and push-test endpoints with `route()` so agents and the web app run the same handlers.
- Mount the settings session only while open, and mount one selected settings editor at a time; keep draft values in the parent so navigation never discards edits.
