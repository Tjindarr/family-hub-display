# Agent access (MCP server) for HomeDash

## Goal
Let AI agents (Claude, ChatGPT, Home Assistant-side agents, etc.) connect to your HomeDash container and work with everything it holds, except controlling devices, which stays in Home Assistant.

## What agents will be able to do

Read:
- Home status: current Home Assistant sensor values (read-only), filtered by name or type so answers stay small.
- Electricity: Tibber current price, daily kWh and cost, month-to-date totals.
- Chores: kids, points, levels and streaks, chore list, what is due today, history, badges, rewards, claim history, school grades, pending submissions.
- Dashboard: which widgets are on the main and mobile dashboards and how they are set up (secrets removed).
- Photos: list of gallery photos.

Change:
- Chores: add/edit/remove chores, mark a chore done or undo it, approve or reject kids' submissions and grade submissions (with points), add/edit/remove rewards, claim a reward, add/edit kids.
- Dashboard settings: update widget settings, with the same automatic backup that Settings already makes before each save.
- Send a test push notification.

Not included:
- Turning devices on/off or calling Home Assistant services.
- Uploading or deleting photos (large files do not suit agent calls; can be added later).
- Restoring settings backups.

## How you connect
- New address on the container you already run: `http://<your-unraid-ip>:<port>/mcp`.
- You add one new container variable in Unraid, `MCP_API_TOKEN`, with a long secret of your choice. Agents send it as their access key.
- Optional second variable `MCP_READ_ONLY=true` to switch off all changes and expose only the read tools.
- If `MCP_API_TOKEN` is not set, agent access is completely off. Nothing changes for existing installs.
- Agents outside your home network need the address reachable from outside (for example through your existing Cloudflare setup); a section in README and Help will describe this, including that `/mcp` must not sit behind the browser sign-in page.

## Safety rules
- Every request must carry the access key; compared in constant time, same as the Tibber endpoints.
- The Home Assistant token, Tibber token, push keys and push subscriptions are never returned by any tool.
- Changes that remove things (delete chore, kid, reward) are marked as destructive so agents ask you first.
- Settings updates are validated as an object and backed up before writing.
- All inputs are validated; errors are short and never include secrets.

## Steps
1. Add the agent endpoint to the existing server with access-key check and the on/off behaviour above.
2. Move the chore, reward and submission logic that currently lives inside the web handlers into shared functions so the app and agents run exactly the same rules (points, streaks, badges, approvals).
3. Add the read tools (home status, Tibber, chores, dashboard, photos).
4. Add the change tools (chores, rewards, approvals, kids, settings, test notification), hidden when read-only is on.
5. Update the container build so the new parts are included, and add the two variables to the Unraid template.
6. Tests: access key required, secrets never returned, read-only hides change tools, approving a submission awards the same points as the app.
7. README and Help page: how to set the key and connect an agent, with the list of tools.

## Technical details
- Built into `server.js` (Express, CommonJS) per the project rule that Unraid must not depend on a hosted backend. Lovable's hosted MCP path (Supabase Edge Function) is not used: it cannot read `/data/config.json`, `/data/chores.json` or the HA state cache inside the container.
- Transport: MCP Streamable HTTP at `POST/GET/DELETE /mcp` using `@modelcontextprotocol/sdk` (stateless mode, one server instance per request) with `zod` input schemas. Registered before `express.static` and the SPA fallback.
- Auth: `Authorization: Bearer <MCP_API_TOKEN>`, `crypto.timingSafeEqual`; 404 when the variable is unset, 401 otherwise. Dedicated token rather than reusing the HA token, so it can be rotated independently.
- Tibber tools reuse `queryTibber` (5-min cache, in-flight dedupe) and the same GraphQL query; return 503-style tool error when `TIBBER_API_TOKEN` is missing.
- HA tools read `haStatesCache` only; parameters `domain`, `search`, `entity_ids`, `limit` (default 50). No `/api/ha/*` passthrough.
- Config tool returns a deep copy with `haToken`/`haUrl` credentials and any `token`/`password`/`secret` keys redacted; the update tool merges a patch and preserves redacted fields from disk.
- Refactor: extract handler bodies (`/api/chores/logs`, `/submissions/:id/approve`, `/grade-submissions/:id/approve`, `/rewards/claim`, etc.) into plain functions returning `{ status, body }`; REST routes and MCP tools both call them. No behaviour change for the web app.
- Tool annotations: `readOnlyHint` on reads, `destructiveHint` on deletes, `idempotentHint` where true.
- `Dockerfile`: `npm install express@4 web-push ws @modelcontextprotocol/sdk zod`. `ca_profile.xml` and `docker-compose.yml`: add `MCP_API_TOKEN` (masked) and `MCP_READ_ONLY`.
- Tests in `src/test/mcp-server.test.ts`, following the pattern of `src/test/tibber-server.test.ts`.
- `AGENTS.md`: one rule recording that MCP lives in the Express server with its own token and never exposes stored credentials.

## Noted while reading the code (not part of this work)
- `/api/config` and `/api/chores` currently need no key on the local network, and `/api/config` returns the Home Assistant token. This is existing behaviour and is left unchanged; if `/mcp` is exposed externally, only that path should be published.

## Optional ideas
- Live notifications to agents when a kid submits a chore.
- Photo upload/delete tools.
- Separate keys per agent with their own permissions.
