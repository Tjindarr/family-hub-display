# Project architecture

- Extend the existing Docker Express server for direct Tibber calls; the Unraid deployment must not depend on a separate hosted backend.
- Keep the Tibber personal access token in the container's `TIBBER_API_TOKEN` environment variable, never in browser configuration or API responses; the access guard, not a per-endpoint token check, decides who may call Tibber endpoints.
- Use Tibber GraphQL daily consumption costs and quarter-hour current prices, not the device-focused Data API, because household usage and daily cost are available together there.
- Use the shared Tibber settings editor for main and mobile-owned widgets so both expose identical options; prefix layout IDs with `tibber_` (`tibberoverview_` for Tibber Overview, which has its own shared editor).
- Tibber live (Pulse) readings come from one server-held subscription per home that browsers poll; it opens on the first poll, closes when polling stops, and reconnects only on a poll after a growing delay, so the token stays in the container and Tibber's reconnect rules are met.
- Request optional Tibber data (production) in its own query so a home without it cannot fail prices and usage.
- Normalize Tibber history into complete calendar days in the home's time zone; missing data stays null and is never inferred from current prices.
- Fetch enough Tibber daily history for the entire current month independently of chart range; monthly totals use reported readings through today in the home's time zone, while charts exclude unfinished days.
- Keep Tibber headers shrink-free and its chart flexibly sized with zero minimum height; use the configured chart height as a natural-size preference so grouped cards can shrink without overflowing.
- Serve MCP from the Express server (`mcp-server.cjs`, `POST /mcp`), not a hosted function, because the data lives in `/data` and the HA cache inside the container; it stays off unless `MCP_API_TOKEN` is set and uses that dedicated key.
- MCP tools never return or accept stored credentials and offer no Home Assistant device control; register chore and push-test endpoints with `route()` so agents and the web app run the same handlers.
- Mount the settings session only while open, and mount one selected settings editor at a time; keep draft values in the parent so navigation never discards edits.
- Access protection lives in `access.cjs` and is enforced by one guard over every `/api/*` path plus the `/ws` upgrade; a new endpoint needs a row in its `RULES` table, and anything unlisted is owner-only, so a forgotten rule fails closed.
- Handlers read who is acting from `req.actor` (absent when protection is off or for MCP calls), never from a submitted kid ID or role; page gates in `AccessGate` only mirror the server rules for UX.
- `GET /api/config` never returns `haToken` (only `haTokenConfigured`), and a save with an empty token keeps the stored one, so no browser or cached copy holds the credential.
- Access protection stays off unless `HOMEDASH_OWNER_PASSWORD` is set, so updates never lock out existing installs.
- Build the Docker image only from the committed `bun.lock` (`bun install --frozen-lockfile`) with exactly pinned base images; the runtime stage installs nothing and runs the server bundled by `build:server`, so builds are repeatable.
- List every package the server files `require` in `package.json` dependencies, never in a Dockerfile install line, so tests and the security scan cover what ships.
