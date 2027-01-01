# Tibber Overview widget

A second Tibber widget, built for the mobile dashboard but also available on the main one. It shows everything the Tibber connection offers for your home, in sections you switch on or off. Your existing Tibber widget stays exactly as it is.

## What it shows

Every section has its own on/off switch, so the widget can be one line or a full page.

| Section | Content | Needs |
|---|---|---|
| Price now | Current price, a cheap / normal / expensive marker, and the split between energy and tax | Nothing extra |
| Prices today and tomorrow | Chart per quarter-hour or per hour, with today's lowest, average and highest price and the current time marked | Nothing extra |
| Cheapest time | The cheapest upcoming period of a length you choose (1–6 hours), for running the dishwasher or charging | Nothing extra |
| Today | kWh and cost so far today | Pulse for live figures; without it, the hours Tibber has reported so far |
| Hourly usage | Bars per hour for today and yesterday | Nothing extra |
| This month | kWh, cost, average per day, and the same for last month | Nothing extra |
| Months | kWh and cost for the last 12 months | Nothing extra |
| Live power | Power right now, today's lowest, average and peak, and optionally current and voltage per phase and the Pulse signal strength | Pulse |
| Solar | Power sent to the grid right now, kWh exported today, earnings today, and exported kWh and earnings per day and month | Live figures need Pulse; history needs a meter that reports production |
| Battery | Charge level and whether it is charging or discharging | Two Home Assistant sensors you choose |
| Home details | Grid company, price area, main fuse and the grid company's estimated yearly usage | Nothing extra |

## Optional parts

- **Pulse:** off by default. When you switch it on, the widget asks Tibber whether live readings are available for the home. If they are not (as now, while your Pulse is down), the live parts show "Live readings unavailable" and everything else keeps working. Nothing is estimated in their place, and the widget reconnects by itself when the Pulse comes back.
- **Solar:** off by default. Tibber only knows what your meter sends to the grid, not what the panels produce in total, so the widget labels it "Exported", not "Solar production".
- **Battery:** off by default. Tibber's personal access token gives no battery information, so the battery section reads two sensors from Home Assistant, the same way the Energy Flow widget does. Tibber's separate device connection could supply this, but it needs a different kind of sign-in (the one that asked you for a redirect address), so it is left out.

## Settings

A new "Tibber Overview" card under Settings → Widgets, and "Mobile-only Tibber Overview" under Mobile, with identical options:

- Home (same "load homes" picker as today)
- A switch per section, and the order of the sections
- Price chart: quarter-hour or hourly, include tomorrow, chart height
- Cheapest time: length in hours
- Pulse, Solar and Battery switches; the two battery sensors
- Colours for price, usage, cost and export; value font size
- Demo data switch

It follows the same minimal look as the current Tibber widget: no heading, whole numbers for monthly totals, three decimals for the current price, dashes where Tibber has no reading yet.

## Rules the widget follows

- Missing or late readings show a dash; they are never filled in from prices.
- Tibber's cost excludes grid fees, so it is labelled "Cost" and not "Bill".
- "Today" and "This month" follow the home's time zone and reset at midnight and on the 1st.
- The cheapest period only considers prices from now on, and includes tomorrow once Tibber has published it.

## Not included

- Contact details of the account owner
- Changing home details in Tibber or sending notifications to the Tibber app
- Thermostats, heat pumps and other devices paired in the Tibber app (needs the separate device connection)
- Changes to the existing Tibber widget

## Build order

1. Server: fetch the extra price, hourly, monthly, production and home information from Tibber.
2. Server: live Pulse readings, only connected while a widget with Pulse switched on is open.
3. Calculations with tests: price statistics, cheapest period, today and month totals, month comparison.
4. The widget with all sections and demo data for every section, including Pulse, solar and battery.
5. Settings editor for main and mobile, settings card with icon and description, layout editor name.
6. Add it to the demo dashboard, README and Help page.
7. Check in the browser at desktop and phone size, in demo mode and with live readings unavailable.

What cannot be checked here: real figures from your account, and live Pulse readings until yours works again.

## Technical details

- New config type `TibberOverviewConfig`, collections `tibberOverviews` on the main config and on `mobileDashboard`, layout ID prefix `tibberoverview_` (does not collide with `tibber_`). One shared editor component for main and mobile, as with the existing Tibber editor.
- New endpoint `GET /api/tibber/homes/:homeId/overview`, already covered by the `GET /api/tibber/*` access rule. One GraphQL query, cached 5 minutes like the current one: `priceInfo(resolution: QUARTER_HOURLY) { current today tomorrow }` with `total energy tax level startsAt`, `consumption` HOURLY (last 48), DAILY (last 62) and MONTHLY (last 13), `production` DAILY and MONTHLY, `features.realTimeConsumptionEnabled`, `mainFuseSize`, `meteringPointData`, `timeZone`. Production is requested separately so a home without production cannot fail the whole request.
- Live readings: the server opens Tibber's `liveMeasurement` subscription (`graphql-transport-ws` over the existing `ws` package, URL from `viewer.websocketSubscriptionUrl`, token sent in `connection_init`), one connection per home, keeps the latest reading in memory and serves it from `GET /api/tibber/homes/:homeId/live`. The widget polls that every 5 seconds while visible. The server closes the subscription a minute after the last poll and reconnects with increasing delays, as Tibber requires. It only connects when `realTimeConsumptionEnabled` is true.
- The token stays in `TIBBER_API_TOKEN`; no new container variable.
- Pure helpers in `src/lib/tibber-overview.ts` (`priceStats`, `cheapestWindow`, `todayTotals`, `monthComparison`, `demoTibberOverview`) with tests beside the existing Tibber tests; server tests extend `src/test/tibber-server.test.ts` for validation, caching, a home without production and the live endpoint when Pulse is unavailable.
- Battery section reads Home Assistant entities through the existing entity resolution, with the same sign setting as Energy Flow.
- Heavy parts (charts) load lazily, and hidden sections fetch and render nothing.

## Optional ideas

- Let agents read the overview through a new MCP tool.
- A "cheap hours" notification through the existing push notifications.
