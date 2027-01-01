# Safe dependency updates and reproducible Docker builds

## Goal

Every HomeDash image is built from exactly the package versions that were tested, known security problems in those packages are fixed, and nothing about how the dashboard looks or behaves changes.

## What I found

- **The container build does not use a lockfile.** The Dockerfile copies `bun.lockb`, then runs `npm install`, which ignores it. Each build therefore picks whatever versions are newest that day.
- **The server's own packages are not tracked at all.** `express`, `ws` and `web-push` are installed by a bare `npm install express@4 web-push ws ...` line in the Dockerfile. They are not in `package.json`, so they are never locked and never covered by the security scan.
- **The tests run against different versions than the container.** The sandbox has `express` 5.3.0, the container installs `express` 4, and `web-push` is not installed for tests at all.
- **Three lockfiles exist.** `bun.lock` is current; `bun.lockb` (from the original template) and `package-lock.json` (February 2026) are stale.
- **11 known advisories in 3 packages** (scan of 53 production packages):
  - `react-router-dom` 6.30.1: 8 advisories (2 high). Some are fixed in 6.30.x, several only in 7.18.x.
  - `lodash` 4.17.21, pulled in by `recharts`: 2 advisories (1 high).
  - `zod` 3.25.76: 1 high. No app screen uses it; only the agent (MCP) server does.
- **The container runs on Node 20**, which is past its end of support.
- **There is no `.dockerignore`**, so the whole repository, including `node_modules` and `dist` when present, is sent into the build.
- **The publish workflow runs no tests** and only builds on `main`, so a broken build is first noticed after merging.
- **Not possible here:** the sandbox has no Docker, so the image itself cannot be built in this environment. The plan covers that with a build check on GitHub.

## Steps

### 1. One source of truth for versions
- Add the server packages (`express` 4, `ws`, `web-push`) to `package.json` and move `@modelcontextprotocol/sdk` from development to regular packages, so `bun.lock` locks them and the security scan sees them.
- Run the tests again so they exercise the same versions the container will ship.

### 2. Reproducible container build
- Build with the committed `bun.lock` in "frozen" mode: the build fails instead of silently picking different versions.
- Package the server with its dependencies into the image during the build, so the final image runs no install step of its own.
- Move the base image from Node 20 to a supported, exactly pinned Node 24 release.
- Add a `.dockerignore` (`node_modules`, `dist`, `.git`, the two stale lockfiles, docs screenshots not needed for the build).
- Add a health check so Unraid shows when the container is not answering.

### 3. Security fixes, one package at a time
After each item: tests, a build, a browser check of the affected screens, and a new scan.
1. `lodash` (via `recharts`): compatible update. Check the Tibber, electricity, power flow, energy flow and sensor charts.
2. `react-router-dom`: update within version 6 first and rescan. The scan lists several fixes only in version 7, so the expected outcome is a move to 7. The app uses only basic routing (`BrowserRouter`, `Link`, `useNavigate`, `useSearchParams`), so this is a small change. Check every page, the settings deep links and the sign-in redirects.
3. `zod`: move to the fixed version if the agent (MCP) package supports it; confirm with the MCP tests and a live call to `/mcp`. If it does not, keep version 3 and report that finding as still open rather than hiding it.
4. Rescan with the server packages now included and fix anything new that appears for `express`, `ws` or `web-push`.

### 4. Compatible updates
- Apply the non-breaking updates in groups (Radix UI, TanStack Query, react-hook-form, Iconify, small utilities), with tests and a browser pass over the dashboard, settings, layout editor, Parent, Kids, Mobile and sign-in after each group.
- Remove packages that no file imports (`zod` and `@hookform/resolvers` are not imported by any app screen; each candidate is verified before removal).

### 5. Checks on GitHub
- Run the tests and a frozen-lockfile build on every push to `dev` and on pull requests to `main`.
- Build the Docker image on those runs without publishing it, so a broken image is caught before merge.
- Publishing to `ghcr.io` stays exactly as today: only from `main` and version tags.

### 6. Documentation
- README: replace `npm install` with the locked install, and add a short "Updating packages" section.
- `AGENTS.md`: one rule that the image is built only from the committed lockfile and that server packages live in `package.json`.

## What does not change
- No visual or behavioural changes, no changes to `/data`, settings, chores or access protection.
- No new container variables; the Unraid template and image name stay the same.

## Not included (separate, larger upgrades)
React 19, Recharts 3, Express 5, date-fns 4, lucide-react 1, react-day-picker 10, sonner 2, tailwind-merge 3, react-resizable-panels 4, next-themes 0.4. These change behaviour or appearance and each deserves its own pass with visual checks on the Raspberry Pi.

## What I can and cannot verify
- Verified here: tests, production build, the packaged server running under Node with sign-in, settings, chores, `/ws` and `/mcp`, browser checks, and a clean security scan.
- Verified on GitHub: the Docker image builds from the lockfile.
- Needs you: pulling the `dev` image on Unraid and confirming the dashboard, the Pi display and push notifications behave as before.

## Technical details

```text
build stage (bun, pinned)                 runtime stage (node:24.x-alpine, pinned)
  COPY package.json bun.lock                COPY server bundle
  bun install --frozen-lockfile             COPY dist
  bun run build          -> dist            no install step
  bundle server.js       -> server bundle   HEALTHCHECK on a public endpoint
```

- Server bundle: `server.js`, `mcp-server.cjs` and `access.cjs` bundled for Node (CommonJS) with `express`, `ws`, `web-push`, the MCP SDK and `zod` included. Fallback if any package does not survive bundling: copy the three files and run `bun install --production --frozen-lockfile` in the runtime stage (larger image, same reproducibility).
- `express` stays on `^4` to match what the published image runs today; the MCP SDK keeps its own copy.
- The runtime still serves from `/usr/share/nginx/html` and listens on port 80, so the template and compose file are untouched.
- `bun.lockb` and `package-lock.json` are left in the repository untouched and excluded from the image; only `bun.lock` is used.
- React Router 7: replace `react-router-dom` with `react-router` imports in the 10 files that use it, including the two test files using `MemoryRouter`.
- Workflow: new `test` job (`bun install --frozen-lockfile`, `bun run test`, `bun run build`); `build-and-push` needs it; `push: false` for `dev` and pull requests.
- New test: the Dockerfile contains no unpinned install line and every package `require`d by the server files is listed in `package.json`.

## Optional ideas
- Publish a `:dev` image from the `dev` branch so the Unraid test container can pull it instead of building locally.
- A monthly scheduled scan on GitHub that opens an issue when a new advisory appears.
- Show the running version and build date in Settings.
