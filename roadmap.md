# Current work
- [x] Update Tibber price visibility, month-to-date totals, and daily usage bars with a cost line; verify tests and main/mobile views.
- [x] Verify Tibber price and daily household consumption/cost API.
- [x] Add secure direct Tibber integration to the existing Docker server.
- [x] Add Tibber widget, shared main/mobile settings and demo data.
- [x] Add setup documentation, tests and browser verification.
- [ ] Verify real Tibber account data — waits on the owner's token and updated Unraid container.
- [x] Add agent access (MCP) to the Docker server: access key, read and change tools, tests, docs.
- [ ] Verify agent access on the real Unraid container — waits on the owner updating the container and setting `MCP_API_TOKEN`.

- [x] Refresh main/mobile layout editor with focused controls, drag feedback and undo/redo; verify both views.

- [x] Overhaul settings navigation, focused editors and phone usability; verify navigation and saving.

- [x] Access protection: owner/parent sign-in, linked kid devices and wall displays, guarded endpoints, Access settings, docs and tests.
- [ ] Verify access protection on the real Unraid container — waits on the owner updating the container and setting `HOMEDASH_OWNER_PASSWORD`.

- [x] Safe updates: server packages locked, reproducible Docker build, security fixes, compatible updates, GitHub checks, docs.
- [ ] Verify the new Docker image — waits on the GitHub build for `dev` and the owner updating the Unraid test container.

- [x] Tibber Overview widget: sections for prices, cheapest time, usage history, optional Pulse, solar export and battery; main and mobile settings, demo data, docs, tests.
- [ ] Verify Tibber Overview with real account data and a working Pulse — waits on the owner updating the container and the Pulse coming back online.

- [x] Food Menu: two schools in one view, modern styling, switchable together/column arrangements and Normal/Compact/More compact choices; verify main/mobile settings and rendering.
