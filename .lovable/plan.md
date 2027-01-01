# Access protection for HomeDash

## Goal

Only approved people and devices can see household data or change anything. Phones stay signed in, the wall display restarts without anyone signing in, and each child's device is linked to one child by a parent.

## Who can do what

| Access | How it is granted | What it allows |
|---|---|---|
| Owner | Owner password set as a private container variable | Everything: settings, connections, people, devices |
| Parent | Owner creates the parent; they sign in with their own password | Chores, approvals, rewards, grades, mobile dashboard with quick actions. No connection credentials, no access management |
| Kid device | A parent links the device to one child, once | That child's chores only: complete, submit photos and grades, claim own rewards. No approvals, no point editing, no other child |
| Wall display | Owner links the device as a display, once | Shows the dashboard. No settings, no chore management, no device control |
| Agents | Unchanged: separate `MCP_API_TOKEN` and `MCP_READ_ONLY` | Unchanged |

## How it works for you

1. Update the container and add one new variable, `HOMEDASH_OWNER_PASSWORD` (at least 12 characters).
2. Open HomeDash and sign in as owner. Your phone stays signed in.
3. In Settings → Access & Security:
   - Add parents. Each gets a one-time starting password they must change at first sign-in.
   - Link devices: choose "Kid device" and the child, or "Wall display". HomeDash shows a one-time code (valid 10 minutes). Open HomeDash on that device and enter the code. Parents can also link kid devices from the Parent page.
   - See every linked device and signed-in session with its last use, rename it, and revoke it.
4. On a linked kid device the Kids page opens directly on that child. The "pick your name" screen is gone for linked devices, and tapping a name no longer grants anything.

## Upgrade behaviour

- Until `HOMEDASH_OWNER_PASSWORD` is set, HomeDash works as it does today, so existing Community Apps installs are not locked out by an update. Settings shows a clear "Access protection is off" notice with the setup steps.
- Once it is set, every page and request needs a sign-in or a linked device. Existing chores, settings, photos and layouts are untouched.
- A forgotten owner password is fixed by changing the container variable.

## What gets protected

- Settings, backups and restore: owner only. The saved Home Assistant token is no longer sent to any browser; Settings shows "configured" with a replace field.
- Chores: the server decides who is acting from the session, never from a submitted kid ID or "parent" label. Kid devices are limited to their own child.
- Home Assistant data and actions: sensor values for signed-in people and displays; turning things on or off only for owner and parent.
- Live updates, Tibber, photos, news feeds and notification sign-up: signed-in people and linked devices only, with uploads and deletes limited by role.
- Sign-in guessing is limited (5 tries per 15 minutes per account), and link codes work once.
- App icons and install files stay public so installed home-screen apps keep working.

## Build order

1. Confirm how the browser currently talks to Home Assistant (directly with the token, or only through the container) and list every place the token is read in the app.
2. Access store and sessions in the container, with tests for each role's permissions.
3. Protect every server endpoint and the live connection; move Tibber authorization from the Home Assistant token to the session.
4. Stop returning the Home Assistant token; adjust Settings to "configured / replace".
5. Sign-in screen, link-a-device screen, and the Access & Security section in Settings.
6. Kids and Parent pages use the session's identity; device linking from the Parent page.
7. README, Help page and Unraid template: new variable and setup steps.
8. Check each role end to end in the browser: owner, parent, kid device, wall display, signed-out visitor.

## Technical details

- All in the existing Express server (`server.js`, new `access.cjs`); no hosted backend. New file `/data/access.json` (mode 600) holds parents, devices, sessions and attempt counters.
- Passwords hashed with `scrypt` from `node:crypto` (per-user salt). Owner password is compared constant-time against the env value; refused when under 12 characters. Parent passwords at least 8 characters.
- Sessions: 32 random bytes in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when the request is HTTPS); only a SHA-256 of the token is stored. People sessions last 90 days sliding; device sessions last until revoked. Changing a password ends that person's other sessions.
- Link codes: 8 characters from `crypto.randomBytes`, stored hashed, single use, 10-minute life, attempt-limited.
- Attempt limits: per account and per account+address, counted before the secret is checked, held in the single Node process and persisted. Same message for wrong name and wrong password.
- One `requireRole(...)` middleware applied to every `/api/*` route and to the `route()` registry; chore handlers receive the actor (`role`, `kidId`) and ignore client-supplied identity. MCP keeps calling handlers as a trusted parent-level actor.
- `/ws` upgrade checks the session cookie; `call_service` messages and non-GET `/api/ha/*` requests are refused for display and kid roles. `/api/rss` requires a session.
- State-changing requests require a same-origin `Origin` header.
- `GET /api/config` redacts secrets (reusing `redactConfig`/`restoreRedacted` from `mcp-server.cjs`); `PUT` keeps stored secrets unless the owner supplies a new one.
- Frontend: `useSession` hook, `/login` and `/link` routes, route guards per page, `AccessSettings` editor in the shared settings sections.
- `AGENTS.md`: replace the "authorize Tibber against the HA token" rule with session-based authorization, and add the access rules. Update project memory for the Kids and Parent interfaces.
- Tests in `src/test/access-server.test.ts`: each role against each endpoint group, kid cannot act for another kid, token never returned, attempt limits, code single use, protection off without the variable.

## Optional ideas

- A PIN on a shared family tablet to switch between children.
- Require HTTPS for sign-in when reached from outside the home network.
