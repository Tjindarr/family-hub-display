import { useState } from "react";
import { ArrowLeft, Search, ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNavigate } from "react-router-dom";

interface Section {
  id: string;
  icon: string;
  title: string;
  content: React.ReactNode;
}

function HelpSection({ section, open, onToggle }: { section: Section; open: boolean; onToggle: () => void }) {
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 p-4 text-left hover:bg-secondary/30 transition-colors"
      >
        <span className="text-xl">{section.icon}</span>
        <span className="flex-1 font-medium">{section.title}</span>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="px-4 pb-4 border-t border-border pt-3 prose prose-sm prose-invert max-w-none">
          {section.content}
        </div>
      )}
    </div>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="text-base text-muted-foreground leading-relaxed mb-3">{children}</p>;
}
function H4({ children }: { children: React.ReactNode }) {
  return <h4 className="text-base font-semibold text-foreground mt-4 mb-2">{children}</h4>;
}
function Code({ children }: { children: React.ReactNode }) {
  return <code className="text-sm bg-secondary px-1.5 py-0.5 rounded text-primary">{children}</code>;
}
function Ul({ children }: { children: React.ReactNode }) {
  return <ul className="text-base text-muted-foreground space-y-1 ml-4 list-disc mb-3">{children}</ul>;
}
function Table({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto mb-3">
      <table className="text-sm w-full border border-border rounded">
        <thead><tr className="bg-secondary/50">{headers.map((h, i) => <th key={i} className="px-3 py-2 text-left font-medium text-foreground">{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i} className="border-t border-border">{row.map((cell, j) => <td key={j} className="px-3 py-2 text-muted-foreground">{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const sections: Section[] = [
  {
    id: "screenshots",
    icon: "📸",
    title: "Screenshots",
    content: (
      <>
        <H4>Main Dashboard</H4>
        <div className="grid gap-3 mb-4">
          <img src="/screenshots/dashboard-main.png" alt="Main dashboard" className="rounded-lg border border-border w-full" loading="lazy" />
          <img src="/screenshots/dashboard-top.png" alt="Top row — clock, weather, temperatures, calendar" className="rounded-lg border border-border w-full" loading="lazy" />
        </div>
        <H4>Edit Layout Mode</H4>
        <img src="/screenshots/edit-layout.png" alt="Edit layout overlay" className="rounded-lg border border-border w-full mb-4" loading="lazy" />
        <H4>Dashboard Settings</H4>
        <img src="/screenshots/settings.png" alt="Settings panel" className="rounded-lg border border-border w-full mb-4" loading="lazy" />
        <H4>Parent Page (/parent)</H4>
        <div className="grid grid-cols-2 gap-3 mb-4">
          <img src="/screenshots/parent-chores.png" alt="Parent — Chores tab" className="rounded-lg border border-border w-full" loading="lazy" />
          <img src="/screenshots/parent-leaderboard.png" alt="Parent — Leaderboard & Recent Activity" className="rounded-lg border border-border w-full" loading="lazy" />
        </div>
        <H4>Kids Page (/kids)</H4>
        <div className="grid grid-cols-3 gap-3">
          <img src="/screenshots/kids-main.png" alt="Kids — today's chores, stats & badges" className="rounded-lg border border-border w-full" loading="lazy" />
          <img src="/screenshots/kids-history.png" alt="Kids — chore history" className="rounded-lg border border-border w-full" loading="lazy" />
          <img src="/screenshots/kids-submit-grade.png" alt="Kids — submit a grade" className="rounded-lg border border-border w-full" loading="lazy" />
        </div>
      </>
    ),
  },
  {
    id: "getting-started",
    icon: "🚀",
    title: "Getting Started",
    content: (
      <>
        <P>HomeDash is a smart home dashboard that connects to Home Assistant via WebSocket. It displays real-time data from your sensors, cameras, calendars, and more in a customizable grid layout.</P>
        <H4>Requirements</H4>
        <Ul>
          <li>A running Home Assistant instance</li>
          <li>A Long-Lived Access Token from HA (Profile → Security → Long-Lived Access Tokens)</li>
          <li>CORS configured in HA if running on a different domain</li>
        </Ul>
        <H4>Quick Setup</H4>
        <Ul>
          <li>Open the ⚙️ Settings panel (gear icon in the header)</li>
          <li>Enter your HA URL (e.g. <Code>http://192.168.1.100:8123</Code>)</li>
          <li>Paste your Long-Lived Access Token</li>
          <li>Click Save — the dashboard will connect and start showing data</li>
        </Ul>
        <H4>CORS Configuration</H4>
        <P>Add this to your Home Assistant <Code>configuration.yaml</Code>:</P>
        <pre className="text-sm bg-secondary p-3 rounded mb-3 overflow-x-auto">
{`http:
  cors_allowed_origins:
    - "http://YOUR_DASHBOARD_IP:3000"
    - "http://localhost:3000"`}
        </pre>
      </>
    ),
  },
  {
    id: "deployment",
    icon: "🐳",
    title: "Docker & Deployment",
    content: (
      <>
        <H4>Docker Compose</H4>
        <pre className="text-sm bg-secondary p-3 rounded mb-3 overflow-x-auto">
{`version: "3.8"
services:
  homedash:
    build: .
    ports:
      - "3000:80"
    volumes:
      - config-data:/data
    restart: unless-stopped
volumes:
  config-data:`}
        </pre>
        <H4>Unraid</H4>
        <Ul>
          <li>Go to Docker → Add Container</li>
          <li>Set Repository to your built image or Docker Hub tag</li>
          <li>Port: Host <Code>3000</Code> → Container <Code>80</Code></li>
          <li>Path: Host <Code>/mnt/user/appdata/homedash</Code> → Container <Code>/data</Code></li>
          <li>Click Apply</li>
        </Ul>
        <P>The <Code>/data</Code> directory stores <Code>config.json</Code>, <Code>chores.json</Code>, and uploaded photos. Map it to persistent storage to survive container updates.</P>
        <H4>Kiosk Mode</H4>
        <P>Append <Code>?kiosk</Code> to the URL to hide the header and settings button. Ideal for wall-mounted tablets. Combine with the blackout schedule for automatic screen dimming at night.</P>
      </>
    ),
  },
  {
    id: "layout",
    icon: "📐",
    title: "Layout & Grid System",
    content: (
      <>
        <P>The dashboard uses a CSS grid layout. You can customize columns, rows, and widget placement.</P>
        <H4>Edit Layout Mode</H4>
        <P>Click the "Edit Layout" button in the header to enter layout mode. Here you can:</P>
        <Ul>
          <li>Drag widgets to reorder them</li>
          <li>Set column span (1-6) for each widget</li>
          <li>Assign widgets to rows</li>
          <li>Set row span for multi-row widgets</li>
          <li>Group widgets (A-H) to stack them in one card</li>
          <li>Set per-row column count and height overrides</li>
          <li><strong>Lock Widget Heights</strong> — prevents widgets from expanding beyond their grid cell</li>
        </Ul>
        <H4>Mobile</H4>
        <P>On mobile devices, the grid collapses to a single column. Column spans, row spans, and fixed heights are ignored for natural stacking.</P>
      </>
    ),
  },
  {
    id: "widgets",
    icon: "🧩",
    title: "Widgets Overview",
    content: (
      <>
        <P>HomeDash includes the following widget types. Each is configured in the Widgets tab of Settings.</P>
        <Table
          headers={["Widget", "Description", "Key Settings"]}
          rows={[
            ["🌡️ Temperature", "Shows temperature + humidity from HA sensors with optional background chart", "Entity, label, color, group, chart type, rounding"],
            ["🌤️ Weather", "Current weather, sun times, and multi-day forecast chart", "Entity, forecast days, precipitation, sunrise/sunset"],
            ["📅 Calendar", "Upcoming events from HA calendar entities", "Entities, prefix, color, forecast days, week number"],
            ["⚡ Electricity", "Real-time electricity prices with hourly chart (Nordpool)", "Price entity, forecast entity, surcharge"],
            ["📷 Photos", "Rotating photo gallery with transition effects", "Interval, display mode, transition (fade/slide/zoom/flip/blur)"],
            ["👤 Person", "Person tracking with location, battery, distance", "Entity, avatar size, custom sensors"],
            ["🍽️ Food Menu", "School/restaurant menu from calendar or Skolmaten", "Source, entity, days, display mode"],
            ["📊 General Sensor", "Flexible sensor card with chart and info rows", "Chart series, top/bottom info, history, aggregation"],
            ["📋 Sensor Grid", "Compact multi-cell grid of sensors", "Rows, columns, intervals, value maps, visibility filters"],
            ["📰 RSS News", "RSS feed reader via server proxy", "Feed URL, max items, label"],
            ["🔔 Notifications", "HA persistent notifications + custom alert rules", "Alert entity, condition, threshold, icon"],
            ["🚗 Vehicle", "Vehicle data organized in sections", "Sections, entities, icons, colors"],
            ["🌿 Pollen", "Pollen levels with severity dots and forecast", "Sensors, forecast days, show label/forecast"],
            ["✅ Chores", "HomeChores status widget (requires enabling)", "Auto-configured, click to manage"],
            ["⚡ Quick Actions", "Tappable buttons that fire HA toggles, services, or navigation", "Buttons, columns, state-aware colors, confirm prompts"],
            ["📷 Camera Grid", "Grid of HA camera snapshots with periodic refresh + fullscreen", "Cameras, columns, aspect ratio, refresh seconds"],
            ["📦 Parcel", "Undelivered packages from the HA parcel integration", "Sensor entity"],
            ["🔌 Power Flow", "Live power for Shelly/smart-plug devices with sparklines + 24h chart", "Devices, unit, sparkline window, 24h chart"],
            ["Tibber", "Optional current price, monthly totals, daily usage bars and cost line", "Home, 2–30 days back, show current price, chart height, demo data"],
            ["Tibber Overview", "Prices ahead, cheapest time, today, hourly and monthly usage, optional live Pulse, solar export and battery", "Home, sections and their order, Pulse, battery sensors, colors"],
          ]}
        />
      </>
    ),
  },
  {
    id: "temperature",
    icon: "🌡️",
    title: "Temperature Widget",
    content: (
      <>
        <P>Displays temperature and optionally humidity from HA sensor entities. Multiple sensors can be grouped into a single widget card.</P>
        <H4>Configuration</H4>
        <Ul>
          <li><strong>Entity ID</strong> — temperature sensor (e.g. <Code>sensor.living_room_temperature</Code>)</li>
          <li><strong>Humidity Entity</strong> — optional humidity sensor</li>
          <li><strong>Label</strong> — display name</li>
          <li><strong>Color</strong> — accent color for icon and values</li>
          <li><strong>Group</strong> — sensors with same group number share one widget card</li>
          <li><strong>Show Chart</strong> — 24h history chart in background</li>
          <li><strong>Chart Type</strong> — line, bar, area, step, or scatter</li>
          <li><strong>Round Temperature</strong> — round to nearest integer</li>
        </Ul>
        <H4>Styling</H4>
        <P>Per-sensor overrides for icon size, icon color, label/value color, and text sizes.</P>
      </>
    ),
  },
  {
    id: "weather",
    icon: "🌤️",
    title: "Weather Widget",
    content: (
      <>
        <P>Shows current temperature, conditions, sunrise/sunset times, and a multi-day forecast chart.</P>
        <H4>Configuration</H4>
        <Ul>
          <li><strong>Entity ID</strong> — weather entity (e.g. <Code>weather.home</Code>)</li>
          <li><strong>Forecast Days</strong> — number of days in forecast (default 5)</li>
          <li><strong>Show Precipitation</strong> — rain probability in forecast</li>
          <li><strong>Show Sunrise/Sunset</strong> — sun times display</li>
          <li><strong>Show Date</strong> — current date display</li>
        </Ul>
        <H4>Styling</H4>
        <P>Granular control over clock text size/color, temperature icon/text size/color, sun icon/text size/color, chart day text, and date display.</P>
      </>
    ),
  },
  {
    id: "calendar",
    icon: "📅",
    title: "Calendar Widget",
    content: (
      <>
        <P>Displays upcoming events from one or more HA calendar entities.</P>
        <H4>Configuration</H4>
        <Ul>
          <li><strong>Calendar Entities</strong> — add multiple calendars with prefix and color</li>
          <li><strong>Forecast Days</strong> — how many days ahead to show (default 7, per-calendar override available)</li>
          <li><strong>Show Event Body</strong> — display event description</li>
          <li><strong>Show End Date</strong> — display event end time</li>
          <li><strong>Show Week Number</strong> — ISO week numbers</li>
          <li><strong>First Day of Week</strong> — Sunday, Monday, or Saturday</li>
          <li><strong>Limit Events</strong> — cap max events shown</li>
        </Ul>
        <H4>Display</H4>
        <P>Font sizes for day label, time, title, and body are individually configurable.</P>
      </>
    ),
  },
  {
    id: "electricity",
    icon: "⚡",
    title: "Electricity Price Widget",
    content: (
      <>
        <P>Shows real-time electricity prices with an hourly bar chart, current price badge, and daily stats (min/avg/max).</P>
        <H4>Configuration</H4>
        <Ul>
          <li><strong>Price Entity</strong> — Nordpool sensor entity</li>
          <li><strong>Forecast Entity</strong> — optional tomorrow's prices entity</li>
          <li><strong>Surcharge</strong> — fixed kr/kWh added to all prices</li>
        </Ul>
        <H4>Styling</H4>
        <P>Price text, unit text, stats text, and axis text sizes and colors.</P>
      </>
    ),
  },
  {
    id: "general-sensor",
    icon: "📊",
    title: "General Sensor Widget",
    content: (
      <>
        <P>A flexible sensor card with a chart and up to 4 info items at top and bottom.</P>
        <H4>Configuration</H4>
        <Ul>
          <li><strong>Chart Series</strong> — add sensors to plot (entity, label, color, chart type)</li>
          <li><strong>Top/Bottom Info</strong> — up to 4 sensor values each (entity, label, unit, color)</li>
          <li><strong>History</strong> — 1h, 6h, 24h, or 7 days</li>
          <li><strong>Chart Grouping</strong> — aggregate by minute, hour, or day</li>
          <li><strong>Aggregation</strong> — average, max, min, sum, last, or delta</li>
        </Ul>
        <H4>Delta Aggregation</H4>
        <P>When using delta (common for cumulative energy meters), the chart calculates differences between time buckets. Negative deltas (meter resets) are automatically handled — the new value is used instead of showing a large negative spike.</P>
      </>
    ),
  },
  {
    id: "sensor-grid",
    icon: "📋",
    title: "Sensor Grid Widget",
    content: (
      <>
        <P>A compact grid of sensor cells with icons, values, and optional features.</P>
        <H4>Cell Features</H4>
        <Ul>
          <li><strong>Intervals</strong> — conditional icon and color based on numeric value ranges</li>
          <li><strong>Value Maps</strong> — rewrite raw values to display text (e.g. "on" → "Active")</li>
          <li><strong>Visibility Filters</strong> — hide cells based on value range or exact match</li>
          <li><strong>Column/Row Span</strong> — cells can span multiple grid positions</li>
          <li><strong>Background Chart</strong> — mini chart like the temperature widget</li>
        </Ul>
      </>
    ),
  },
  {
    id: "photos",
    icon: "📷",
    title: "Photo Gallery",
    content: (
      <>
        <P>A rotating photo gallery that displays uploaded images with configurable transitions.</P>
        <H4>Photo Management</H4>
        <P>Go to the Photos tab in Settings to upload, sort, and delete photos. Photos are stored server-side in <Code>/data/photos/</Code>. Photos can be sorted by newest, oldest, largest, or smallest.</P>
        <H4>Display Modes</H4>
        <Ul>
          <li><strong>Contain</strong> — full image visible, letterboxed</li>
          <li><strong>Cover</strong> — fills the area, crops edges</li>
          <li><strong>Blur-fill</strong> — image centered with blurred version as background</li>
        </Ul>
        <H4>Transition Effects</H4>
        <Table
          headers={["Transition", "Description"]}
          rows={[
            ["None", "Instant switch, no animation"],
            ["Fade", "Smooth opacity crossfade (default)"],
            ["Slide", "Horizontal slide between photos"],
            ["Zoom", "Zoom in/out transition"],
            ["Flip", "3D card flip effect"],
            ["Blur", "Blur out old photo, blur in new"],
          ]}
        />
      </>
    ),
  },
  {
    id: "quick-actions",
    icon: "⚡",
    title: "Quick Actions Widget",
    content: (
      <>
        <P>Grid of tappable buttons that fire Home Assistant actions. Available on the main dashboard and mobile page.</P>
        <H4>Action Types</H4>
        <Ul>
          <li><strong>Toggle</strong> — calls <Code>homeassistant.toggle</Code> on any entity (lights, switches, fans, covers)</li>
          <li><strong>Service</strong> — calls any HA service with custom data (e.g. <Code>script.movie_night</Code>, <Code>scene.turn_on</Code>)</li>
          <li><strong>Navigate</strong> — opens a URL or internal route</li>
        </Ul>
        <H4>State-aware Styling</H4>
        <P>Optionally bind a button to a <strong>State Entity</strong> (with optional attribute) to color it differently when "active". You can customize foreground color, background color, and even swap the icon based on state. Override the active states list per button (defaults: <Code>on</Code>, <Code>open</Code>, <Code>home</Code>, <Code>playing</Code>, <Code>heat</Code>, <Code>cool</Code>, <Code>active</Code>, <Code>unlocked</Code>, <Code>true</Code>).</P>
        <H4>Confirmation</H4>
        <P>Enable per-button confirm prompts to prevent accidental taps on destructive actions.</P>
      </>
    ),
  },
  {
    id: "camera-grid",
    icon: "📷",
    title: "Camera Grid Widget",
    content: (
      <>
        <P>Grid of Home Assistant camera snapshots pulled via the camera proxy on a configurable interval. Tap any tile to open fullscreen.</P>
        <Ul>
          <li><strong>Columns</strong> — 1–6 columns</li>
          <li><strong>Aspect Ratio</strong> — 16:9, 4:3, 1:1, or 3:2</li>
          <li><strong>Refresh Seconds</strong> — snapshot interval (min 2s)</li>
          <li><strong>Cameras</strong> — list of <Code>camera.*</Code> entities with labels</li>
        </Ul>
        <P>Snapshots are fetched server-side through <Code>/api/ha/camera_proxy/&lt;entity&gt;</Code>, so HA credentials never reach the browser.</P>
      </>
    ),
  },
  {
    id: "parcel",
    icon: "📦",
    title: "Parcel Tracking Widget",
    content: (
      <>
        <P>Displays undelivered packages from the <a href="https://github.com/jenslys/parcel" target="_blank" rel="noopener noreferrer" className="text-primary underline">Home Assistant parcel integration</a> with carrier icons and the latest tracking event per shipment.</P>
        <Ul>
          <li><strong>Label</strong> — card title</li>
          <li><strong>Entity ID</strong> — <Code>sensor.parcel_*</Code> entity provided by the integration</li>
        </Ul>
      </>
    ),
  },
  {
    id: "power-flow",
    icon: "🔌",
    title: "Power Flow Widget",
    content: (
      <>
        <P>Live power consumption widget designed for Shelly / smart-plug fleets. Shows per-device current draw with rolling sparklines, highlights top consumers, and can include a stacked 24-hour history chart.</P>
        <H4>Configuration</H4>
        <Ul>
          <li><strong>Unit</strong> — <Code>W</Code> (auto-scales to kW above 1000) or <Code>kW</Code></li>
          <li><strong>Top Highlight Count</strong> — number of top consumers to highlight</li>
          <li><strong>Sparkline Minutes</strong> — rolling sparkline window length</li>
          <li><strong>Show Total</strong> — toggle total power summary</li>
          <li><strong>Show 24h Chart</strong> — adds a stacked 24-hour history chart (height + stacked toggle)</li>
          <li><strong>Devices</strong> — power sensor in W, label, optional icon/color, optional kWh-today sensor</li>
        </Ul>
        <P>History is fetched from HA in 15-minute buckets via the REST history API.</P>
      </>
    ),
  },
  {
    id: "tibber",
    icon: "⚡",
    title: "Tibber — Direct Prices & Daily Usage",
    content: (
      <>
        <P>Connect directly to Tibber for the optional current quarter-hour price and daily electricity consumption in kWh with Tibber-reported cost. Consumption is shown as bars on the left (kWh) axis and cost as a line on the right (currency) axis. Use Show current price to hide or display the price.</P>
        <H4>Unraid setup</H4>
        <Ul>
          <li>Create a personal access token at <a href="https://developer.tibber.com" target="_blank" rel="noopener noreferrer" className="text-primary underline">Tibber Developer</a> with home, price and consumption access.</li>
          <li>Update your HomeDash container, add a private container variable named <Code>TIBBER_API_TOKEN</Code> in Unraid and restart it. Never put the token in your widget settings or exported configuration.</li>
          <li>Open Settings → Widgets → Tibber. Add a widget, load your homes, select one, enter 2–30 days back, and save.</li>
          <li>For mobile, mirror a main widget or add an independent one under Mobile-only Tibber.</li>
        </Ul>
        <P>The chart shows complete calendar days before today in your home's time zone. The top-right summary shows this calendar month's consumed kWh and cost, regardless of the chart range, and resets on the 1st. It includes available readings through today; Tibber may delay today's usage. Missing readings stay blank, and partial monthly totals are labeled. Costs are Tibber energy costs, not the full electricity bill; historical costs are never estimated from the current price.</P>
        <H4>Tibber Overview</H4>
        <P>A second widget, made for the mobile dashboard, that uses the same token. Switch sections on or off and reorder them: price now, prices today and tomorrow, cheapest time (1–6 hours ahead), today, usage per hour, this month, last 12 months, live power, solar export, battery and home details.</P>
        <Ul>
          <li><strong>Tibber Pulse</strong> is optional. With it on, Today, Live power and Solar export use live figures. If the Pulse is offline those parts say "Live readings unavailable" and everything else keeps working.</li>
          <li><strong>Solar export</strong> shows what your meter sends to the grid, not what your panels produce in total.</li>
          <li><strong>Battery</strong> reads two Home Assistant sensors, because Tibber's access token has no battery information.</li>
          <li>Add it under Settings → Widgets → Tibber Overview, or Mobile → Mobile-only Tibber Overview.</li>
        </Ul>
        <P>Live data requires the updated Docker server. The preview and the optional Demo data switch use clearly labeled sample data. Data refreshes every five minutes. This uses Tibber's developer GraphQL API because its newer device Data API does not document household daily-cost history.</P>
      </>
    ),
  },
  {
    id: "access-protection",
    icon: "🔐",
    title: "Access Protection",
    content: (
      <>
        <P>Limit who can see and change HomeDash. It is off until you set an owner password, so updating an existing install changes nothing by itself.</P>
        <H4>Who can do what</H4>
        <Ul>
          <li><strong>Owner</strong> — everything: settings, connections, people and devices.</li>
          <li><strong>Parent</strong> — chores, approvals, rewards, grades and the dashboards with quick actions. No settings or connections.</li>
          <li><strong>Kid device</strong> — linked to one child; only that child's chores, submissions and reward claims.</li>
          <li><strong>Wall display</strong> — shows the dashboard; no settings, chore management or device control.</li>
        </Ul>
        <H4>Unraid setup</H4>
        <Ul>
          <li>Update your HomeDash container, add a private container variable named <Code>HOMEDASH_OWNER_PASSWORD</Code> (at least 12 characters) and restart it.</li>
          <li>Open HomeDash and sign in with the name <Code>owner</Code> and that password.</li>
          <li>Open Settings → Access. Add parents (each gets a one-time starting password to replace at first sign-in).</li>
          <li>Under Linked devices, create a link code for a kid device or wall display. On that device choose <strong>Link this device</strong> and type the code. It works once, within 10 minutes, and the device stays linked until you remove it.</li>
          <li>Parents can link kid devices too: Parent page → Settings → Kid devices.</li>
        </Ul>
        <P>The saved Home Assistant token is never sent to a browser; Settings → Connection only shows that one is configured. Sign-in attempts are limited to 5 per 15 minutes. If you forget the owner password, change the container variable. This is a household sign-in stored in the container, without email recovery, so keep HTTPS and any existing protection such as Cloudflare Access in front when you reach HomeDash from outside your home.</P>
      </>
    ),
  },
  {
    id: "agent-access",
    icon: "🤖",
    title: "Agent Access (MCP)",
    content: (
      <>
        <P>AI agents that support the Model Context Protocol (such as Claude or ChatGPT) can connect to HomeDash and work with your chores, electricity data, sensor values, photos list and dashboard settings. Device control is not included; use Home Assistant for that.</P>
        <H4>Unraid setup</H4>
        <Ul>
          <li>Update your HomeDash container, add a private container variable named <Code>MCP_API_TOKEN</Code> with a long secret of your choice (at least 16 characters) and restart it. Without it, agent access is completely off.</li>
          <li>Optional: add <Code>MCP_READ_ONLY</Code> set to <Code>true</Code> so agents can only read.</li>
          <li>In your agent, add a remote MCP server at <Code>http://your-server:port/mcp</Code> with the header <Code>Authorization: Bearer your-key</Code>.</li>
        </Ul>
        <H4>What agents can do</H4>
        <Ul>
          <li><strong>Read</strong> — Home Assistant states, Tibber price and daily usage/cost, kids' points, streaks and badges, chores and history, rewards and claims, grades, items waiting for approval, gallery photos, dashboard settings.</li>
          <li><strong>Change</strong> — kids, chores and rewards; complete, undo and approve chores; approve or reject submissions and grade submissions; record grades; claim rewards; chore settings; dashboard settings (backed up first); send a test notification.</li>
        </Ul>
        <P>Stored credentials such as the Home Assistant and Tibber tokens are never shown to agents and cannot be changed by them. For agents outside your home network, publish only the <Code>/mcp</Code> path and exclude it from any browser sign-in page, because agents sign in with the access key instead.</P>
      </>
    ),
  },
  {
    id: "wallpaper",
    icon: "🖼️",
    title: "Wallpaper Background",
    content: (
      <>
        <P>Upload a background image rendered behind all widgets on the main dashboard (and optionally on <Code>/mobile</Code>). Configure in Settings → General → Wallpaper.</P>
        <Ul>
          <li><strong>Fit</strong> — cover, contain, fill, or tile</li>
          <li><strong>Dim</strong> — 0–100% darken overlay for readability</li>
          <li><strong>Blur</strong> — 0–40 px Gaussian blur</li>
          <li><strong>Apply to Mobile</strong> — also use on the mobile page</li>
        </Ul>
        <P>Pairs especially well with the <strong>Liquid Glass</strong> theme.</P>
      </>
    ),
  },
  {
    id: "mobile-dashboard",
    icon: "📱",
    title: "Mobile Dashboard (/mobile)",
    content: (
      <>
        <P>A standalone PWA route at <Code>/mobile</Code> optimized for phones, completely independent from the main dashboard. Configure it in Settings → <strong>Mobile</strong> tab.</P>
        <Ul>
          <li>Add <strong>any</strong> widget type to the mobile page — sensor grids, general sensors, actions, cameras, parcels, power flow, RSS, vehicles, person cards, temperatures, weather, calendar, electricity, photos, food menu, notifications, pollen, chores.</li>
          <li>Mobile-only widget instances live separately from the main dashboard so a compact mobile sensor grid doesn't bloat the wall display.</li>
          <li>Singleton widgets (weather, calendar, electricity, photos, food menu, notifications, pollen, chores) can either inherit the main dashboard config or be overridden per-mobile.</li>
          <li>Installable on iOS / Android as a separate PWA via its own manifest at <Code>/manifest-mobile.json</Code>.</li>
        </Ul>
      </>
    ),
  },
  {
    id: "demo-mode",
    icon: "🎬",
    title: "Demo Mode",
    content: (
      <>
        <P>Append <Code>?demo</Code> to the URL (or visit <Code>/?demo</Code>) to render the dashboard with rich mock data — sample chores, kids, people with avatars, sensor grid values, camera placeholders (via picsum.photos), synthetic power flow waveforms, parcels, and a full default layout. Useful for screenshots or previewing widgets without a configured Home Assistant instance.</P>
      </>
    ),
  },
  {
    id: "settings-ux",
    icon: "💾",
    title: "Unsaved Changes & Sticky Save Bar",
    content: (
      <>
        <P>The Settings panel tracks unsaved edits and shows an <strong>Unsaved</strong> badge in the header. A sticky footer at the bottom of the panel displays the current state and provides <strong>Save</strong> and <strong>Cancel</strong> buttons. Closing the panel or browser tab with unsaved changes triggers a confirmation prompt.</P>
      </>
    ),
  },
  {
    id: "entity-attributes",
    icon: "🔗",
    title: "Entity Attribute Access",
    content: (
      <>
        <P>All entity ID fields support dot-notation attribute access for reading specific attributes from an entity instead of its main state.</P>
        <H4>Format</H4>
        <pre className="text-sm bg-secondary p-3 rounded mb-3">
{`domain.object_id                → main state value
domain.object_id.attribute_name  → specific attribute

Examples:
sensor.temperature               → "21.5"
sensor.phone.battery_level       → "85"
climate.living_room.current_temperature → "22.0"`}
        </pre>
        <P>This works across all widget types: temperature, sensor grid, general sensor, vehicle, person, notification rules, and pollen.</P>
      </>
    ),
  },
  {
    id: "themes",
    icon: "🎨",
    title: "Themes & Styling",
    content: (
      <>
        <P>HomeDash ships with 7 built-in themes. Select your theme in Settings → General → Theme.</P>
        <Table
          headers={["Theme", "Description"]}
          rows={[
            ["Midnight Teal", "Dark blue-gray with teal accent (default)"],
            ["Charcoal", "Neutral grays with amber accent"],
            ["Deep Ocean", "Blue tones with blue accent"],
            ["Warm Ember", "Dark warm tones with orange/red accent"],
            ["AMOLED Black", "Pure black background, no shadows"],
            ["macOS Dark", "Dark gray with blue accent, macOS-inspired"],
            ["Liquid Glass", "Translucent glass-like cards with 22px backdrop-blur (pair with a wallpaper)"],
          ]}
        />
        <H4>Global Font Sizes</H4>
        <P>Four global font size categories affect all widgets: Heading, Value, Body, and Label. Per-widget overrides are available in each widget's settings.</P>
        <H4>Widget Styles</H4>
        <P>Most widgets support per-widget style overrides for icon size, icon color, text color, label color, value color, and heading color.</P>
      </>
    ),
  },
  {
    id: "homechores",
    icon: "✅",
    title: "HomeChores — Chore Tracking",
    content: (
      <>
        <P>HomeChores is a family chore tracking system built into HomeDash. Enable it in Settings → General → HomeChores.</P>
        <H4>Parent Page (/parent)</H4>
        <P>The parent dashboard uses a mobile-friendly hamburger menu with 8 tabs. A persistent badge on the menu icon shows pending approvals.</P>
        <Ul>
          <li><strong>Chores</strong> — Create, edit, pause, and delete chores. Set recurrence, points, difficulty, time of day, deadlines with early bonuses, photo requirements, approval mode, and completion popup messages.</li>
          <li><strong>Kids</strong> — Add kids with emoji or photo avatars and colors. View their points, streaks, levels, and earned badges.</li>
          <li><strong>Rewards</strong> — Define rewards with point costs. Kids can claim rewards using combined chore + grade points.</li>
          <li><strong>Leaderboard</strong> — Compare streaks, weekly/total points, chore/academic levels, and progress bars across all kids.</li>
          <li><strong>Approvals</strong> — Review pending chore completions, custom chore submissions, and grade submissions from kids. Approve to award points or reject with optional reason.</li>
          <li><strong>Grades</strong> — Add and manage school grades with configurable point rewards per grade level.</li>
          <li><strong>History</strong> — Browse completed chores with expandable detail cards, proof photos, and filters by kid/date.</li>
          <li><strong>Settings</strong> — Configure rotation, categories (optional), streak bonuses, notifications, daily/streak reminders, timezone, grades, and subjects.</li>
        </Ul>
        <H4>Kids Page (/kids)</H4>
        <P>A mobile-first page designed for kids. Features:</P>
        <Ul>
          <li>Kid selection screen with large avatar buttons</li>
          <li>Chores grouped by time of day (Morning, Afternoon, Evening, Anytime)</li>
          <li>One-tap completion with 5-minute undo window and optional completion popup messages</li>
          <li>Photo capture for chores that require proof</li>
          <li>Custom chore submissions — kids describe a task and attach mandatory photo proof for parent approval</li>
          <li>Grade submissions — kids submit exam/term grades with subject, grade, and optional photo</li>
          <li>Stats: 4-column bar (Chore pts, Grade pts, Day streak, Weekly), dual progress bars for Chore and Academic levels</li>
          <li>Badge collection display</li>
          <li>Reward shop with progress bars (uses combined chore + grade points)</li>
          <li>My Submissions section (rejected entries auto-hidden after 7 days)</li>
        </Ul>
        <H4>Installing as iPhone App</H4>
        <P>Both the Kids and Parent pages are PWAs. To install on iPhone:</P>
        <Ul>
          <li>Open <Code>https://YOUR_DOMAIN/kids</Code> (or <Code>/parent</Code>) in Safari</li>
          <li>Tap the Share button → "Add to Home Screen" → "Add"</li>
        </Ul>
        <H4>Recurrence</H4>
        <Table
          headers={["Type", "Description"]}
          rows={[
            ["Once", "Appears once, disappears when completed"],
            ["Daily", "Resets every day"],
            ["Every X days", "Reappears X days after last completion"],
            ["Weekly", "Appears on selected weekdays, resets each occurrence"],
          ]}
        />
        <H4>School Grades</H4>
        <P>Optional school grades tracking, enabled in Settings → School Grades. Features a parent-configurable grading scale with point rewards per grade level.</P>
        <Ul>
          <li>Supports exam and term grade types</li>
          <li>Academic leveling: separate 7-tier progression (Student → Genius) with 6 academic badges</li>
          <li>Privacy: grades and academic levels are only visible to parents and the specific child</li>
          <li>Kids can submit grades for parent approval with optional photo proof</li>
          <li>Grade points tracked separately for leveling, but combined with chore points for rewards</li>
        </Ul>
        <H4>Categories</H4>
        <P>Chore categories (e.g. Kitchen, Bedroom, Outdoor) are <strong>optional and off by default</strong>. Enable in Settings → Categories toggle. When enabled, chores can be tagged and filtered by category. Only visible on the kids page when enabled.</P>
        <H4>Streak Bonuses</H4>
        <P>Configure milestone-based point multipliers in Settings → Streak Bonuses. When a kid maintains a consecutive daily streak, the highest qualifying multiplier applies automatically.</P>
        <Table
          headers={["Example Config", "Effect"]}
          rows={[
            ["7 days → 2×", "All points doubled after 7 consecutive days"],
            ["14 days → 3×", "All points tripled after 14 consecutive days"],
          ]}
        />
        <H4>Leveling System</H4>
        <Table
          headers={["Level", "Icon", "Points"]}
          rows={[
            ["Beginner", "🌱", "0"],
            ["Helper", "🤝", "50"],
            ["Worker", "⚒️", "150"],
            ["Pro", "⭐", "350"],
            ["Expert", "💎", "700"],
            ["Master", "👑", "1,500"],
            ["Legend", "🏆", "3,000"],
          ]}
        />
        <H4>Gamification</H4>
        <Ul>
          <li><strong>Points</strong> — each chore has a point value, harder chores = more points</li>
          <li><strong>Streaks</strong> — consecutive days with at least one chore completed</li>
          <li><strong>Streak Bonuses</strong> — configurable multipliers at streak milestones</li>
          <li><strong>Deadlines</strong> — optional deadline with early completion bonus points</li>
          <li><strong>Badges</strong> — auto-awarded for chore count, streak, point, and grade milestones</li>
          <li><strong>Levels</strong> — 7 chore tiers (Beginner → Legend) + 7 academic tiers (Student → Genius)</li>
          <li><strong>Rewards</strong> — parent-defined prizes, kids see progress and can claim using combined points</li>
          <li><strong>Per-kid mode</strong> — each kid completes independently</li>
          <li><strong>Rotation</strong> — auto-rotate assignment among selected kids</li>
          <li><strong>Fairness suggestions</strong> — suggests whose turn based on history</li>
          <li><strong>Completion popups</strong> — optional custom message shown on task completion</li>
        </Ul>
        <H4>Dashboard Widget</H4>
        <P>When enabled, a Chores widget appears on the main dashboard showing today's due chores with color-coded urgency dots, completions, countdowns, and weekly scoreboard.</P>
        <H4>Push Notifications</H4>
        <P>HomeChores supports real-time push notifications via the Web Push API. Parents are notified of submissions and completions, kids are notified of approvals and rejections.</P>
        <Ul>
          <li><strong>Requirement</strong>: HTTPS with a valid SSL certificate (see Push Notifications section below)</li>
          <li><strong>iOS</strong>: Requires iOS 16.4+ and the page must be installed as a PWA via "Add to Home Screen" in Safari</li>
          <li>Toggle the 🔔 bell icon on the Parent or Kids page to subscribe</li>
        </Ul>
        <H4>Daily Chore Reminders</H4>
        <P>An optional daily push notification sent to kids listing today's scheduled chores. Configure in Parent → Settings.</P>
        <Table
          headers={["Setting", "Default", "Description"]}
          rows={[
            ["Enable reminder", "Off", "Master toggle for daily reminders"],
            ["Timezone", "Auto-detected", "IANA timezone (e.g. Europe/Stockholm) — ensures hours match your local time"],
            ["Weekday hour", "16", "Hour (0–23) to send on Mon–Fri"],
            ["Weekend hour", "10", "Hour (0–23) to send on Sat–Sun"],
            ["Max chores shown", "3", "Chore names included in the notification"],
          ]}
        />
        <P>Days with no scheduled chores are automatically skipped. The timezone setting is important because Docker containers default to UTC.</P>
        <H4>Streak Reminders</H4>
        <P>An optional push notification sent to kids who have a streak of 2+ days but haven't completed any chores yet today. Uses the same timezone setting as daily reminders.</P>
        <Table
          headers={["Setting", "Default", "Description"]}
          rows={[
            ["Enable streak reminder", "Off", "Master toggle"],
            ["Reminder hour", "18", "Hour (0–23) to send the reminder"],
          ]}
        />
      </>
    ),
  },
  {
    id: "push-notifications",
    icon: "🔔",
    title: "Push Notifications & HTTPS Setup",
    content: (
      <>
        <P>Push notifications require <strong>HTTPS</strong> with a valid SSL certificate. Service Workers and the Push API only work in secure contexts. Here are several ways to set up HTTPS for HomeDash:</P>
        
        <H4>Option 1: Nginx + Let's Encrypt (Recommended)</H4>
        <P>Set up Nginx as a reverse proxy with free Let's Encrypt SSL certificates:</P>
        <pre className="text-sm bg-secondary p-3 rounded mb-3 overflow-x-auto">
{`server {
    listen 80;
    server_name homedash.yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name homedash.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/homedash.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/homedash.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}`}
        </pre>
        <P>Generate certificates with Certbot:</P>
        <pre className="text-sm bg-secondary p-3 rounded mb-3 overflow-x-auto">
{`sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d homedash.yourdomain.com`}
        </pre>

        <H4>Option 2: Nginx Proxy Manager (Unraid / NAS)</H4>
        <P>If you run Unraid or a NAS with Nginx Proxy Manager:</P>
        <Ul>
          <li>Add a new <strong>Proxy Host</strong> pointing to your HomeDash container IP and port (e.g. <Code>192.168.1.50:3000</Code>)</li>
          <li>Set the domain to your hostname (e.g. <Code>homedash.yourdomain.com</Code>)</li>
          <li>Go to the <strong>SSL</strong> tab → "Request a new SSL Certificate" with Let's Encrypt</li>
          <li>Enable <strong>Force SSL</strong> and <strong>WebSocket Support</strong></li>
        </Ul>

        <H4>Option 3: Caddy (Automatic HTTPS)</H4>
        <P>Caddy automatically provisions Let's Encrypt certificates with zero configuration:</P>
        <pre className="text-sm bg-secondary p-3 rounded mb-3 overflow-x-auto">
{`homedash.yourdomain.com {
    reverse_proxy localhost:3000
}`}
        </pre>

        <H4>Option 4: Cloudflare Tunnel</H4>
        <P>No open ports needed. Cloudflare handles SSL automatically:</P>
        <Ul>
          <li>Install <Code>cloudflared</Code> on your server</li>
          <li>Create a tunnel: <Code>cloudflared tunnel create homedash</Code></li>
          <li>Configure it to route your domain to <Code>http://localhost:3000</Code></li>
        </Ul>

        <H4>Subscribing to Notifications</H4>
        <Ul>
          <li>Ensure HomeDash is accessible over HTTPS</li>
          <li>Enable HomeChores in Settings → General</li>
          <li>Open the Parent (<Code>/parent</Code>) or Kids (<Code>/kids</Code>) page</li>
          <li>Toggle the 🔔 notification bell to subscribe</li>
          <li>Accept the browser notification permission prompt</li>
        </Ul>
        <P><strong>iOS note:</strong> Push notifications require iOS 16.4+ and the page must be installed as a PWA ("Add to Home Screen" from Safari). They do not work in regular Safari tabs.</P>

        <H4>Data Files</H4>
        <Table
          headers={["File", "Description"]}
          rows={[
            ["/data/vapid-keys.json", "Auto-generated VAPID key pair for push encryption"],
            ["/data/push-subscriptions.json", "Active push notification subscriptions"],
          ]}
        />
      </>
    ),
  },
  {
    id: "date-time",
    icon: "🕐",
    title: "Date & Time Formats",
    content: (
      <>
        <P>Global date and time format settings affect all widgets. Configure in Settings → General.</P>
        <Table
          headers={["Format", "Example"]}
          rows={[
            ["yyyy-MM-dd (ISO)", "2025-02-21"],
            ["dd/MM/yyyy", "21/02/2025"],
            ["MM/dd/yyyy", "02/21/2025"],
            ["dd.MM.yyyy", "21.02.2025"],
          ]}
        />
        <P>Time format: 24-hour (14:30) or 12-hour (2:30 PM).</P>
      </>
    ),
  },
  {
    id: "api",
    icon: "⚙️",
    title: "Server API & Technical",
    content: (
      <>
        <P>HomeDash runs an Express server that serves the frontend and handles API requests.</P>
        <H4>API Endpoints</H4>
        <Table
          headers={["Method", "Path", "Description"]}
          rows={[
            ["GET", "/api/config", "Get dashboard configuration"],
            ["PUT", "/api/config", "Save dashboard configuration"],
            ["GET", "/api/config/backups", "List config backups"],
            ["POST", "/api/config/backups/restore/:file", "Restore a config backup"],
            ["GET", "/api/photos", "List uploaded photos"],
            ["POST", "/api/photos/upload", "Upload photos (base64 JSON)"],
            ["DELETE", "/api/photos/:filename", "Delete a photo"],
            ["GET", "/api/rss?url=...", "Proxy RSS feed (avoids CORS)"],
            ["GET", "/api/chores", "Get all chores data"],
            ["POST", "/api/chores/kids", "Add a kid"],
            ["POST", "/api/chores/chores", "Add a chore"],
            ["POST", "/api/chores/logs", "Complete a chore"],
            ["PUT", "/api/chores/logs/:id/undo", "Undo a completion"],
            ["PUT", "/api/chores/logs/:id/approve", "Approve a completion"],
            ["DELETE", "/api/chores/logs/:id", "Delete a log entry"],
            ["POST", "/api/chores/rewards", "Add a reward"],
            ["POST", "/api/chores/rewards/claim", "Claim a reward"],
            ["POST", "/api/chores/submissions", "Submit custom chore (kid)"],
            ["PUT", "/api/chores/submissions/:id/approve", "Approve submission"],
            ["PUT", "/api/chores/submissions/:id/reject", "Reject submission"],
            ["POST", "/api/chores/grades", "Add a grade"],
            ["POST", "/api/chores/grade-submissions", "Submit grade (kid)"],
            ["PUT", "/api/chores/grade-submissions/:id/approve", "Approve grade submission"],
            ["PUT", "/api/chores/grade-submissions/:id/reject", "Reject grade submission"],
            ["PUT", "/api/chores/settings", "Update chore settings"],
            ["GET", "/api/push/vapid-public-key", "Get VAPID public key"],
            ["POST", "/api/push/subscribe", "Register push subscription"],
            ["POST", "/api/push/unsubscribe", "Remove push subscription"],
            ["POST", "/api/push/test", "Send test push notification"],
          ]}
        />
        <H4>Data Persistence</H4>
        <Ul>
          <li><Code>/data/config.json</Code> — dashboard configuration (with automatic backups)</li>
          <li><Code>/data/chores.json</Code> — chores, kids, logs, badges, rewards</li>
          <li><Code>/data/photos/</Code> — uploaded photo files</li>
          <li><Code>/data/vapid-keys.json</Code> — VAPID keys for push notifications</li>
          <li><Code>/data/push-subscriptions.json</Code> — active push subscriptions</li>
        </Ul>
        <H4>WebSocket Connection</H4>
        <P>The dashboard connects to Home Assistant via WebSocket for real-time state updates. The connection indicator in the header shows: connecting (yellow), connected (green), or disconnected (red).</P>
      </>
    ),
  },
  {
    id: "import-export",
    icon: "💾",
    title: "Import / Export Configuration",
    content: (
      <>
        <P>You can export your entire dashboard configuration as a JSON file and import it on another instance.</P>
        <H4>Export</H4>
        <P>Settings → General → Import/Export → Export. Downloads a <Code>homedash-config.json</Code> file.</P>
        <H4>Import</H4>
        <P>Click Import and select a previously exported JSON file. The configuration will be loaded and saved immediately.</P>
        <P>⚠️ Importing replaces your entire configuration. Export a backup first.</P>
      </>
    ),
  },
  {
    id: "config-backups",
    icon: "💾",
    title: "Configuration Backups",
    content: (
      <>
        <P>The server automatically creates timestamped backups of your configuration whenever it is saved.</P>
        <H4>Automatic Backups</H4>
        <P>Each save to <Code>/api/config</Code> creates a backup file in <Code>/data/</Code>. Use the API to list and restore backups:</P>
        <Table
          headers={["Action", "Endpoint"]}
          rows={[
            ["List backups", "GET /api/config/backups"],
            ["Restore a backup", "POST /api/config/backups/restore/:filename"],
          ]}
        />
        <H4>Manual Export / Import</H4>
        <P>Go to Settings → General → Import/Export to download your full config as JSON, or upload a previously exported file.</P>
        <P>⚠️ Importing replaces your entire configuration. Always export a backup first.</P>
      </>
    ),
  },
  {
    id: "troubleshooting",
    icon: "🔧",
    title: "Troubleshooting",
    content: (
      <>
        <P>Common issues and their solutions:</P>
        <Table
          headers={["Issue", "Solution"]}
          rows={[
            ["Blank dashboard / no data", "Verify HA URL and token in Settings → Connection. Check CORS config in HA."],
            ["WebSocket disconnects", "Ensure HA is reachable. Check reverse proxy WebSocket support (Upgrade headers)."],
            ["CORS errors in console", "Add dashboard origin to cors_allowed_origins in HA's configuration.yaml and restart HA."],
            ["Photos not loading", "Ensure /data volume is mounted and writable. Check server logs."],
            ["Push notifications not working", "HTTPS required. Verify SSL cert. On iOS, page must be installed as PWA."],
            ["Daily reminders not firing", "Check timezone in Parent → Settings. Docker defaults to UTC; set your IANA timezone."],
            ["Calendar shows no events", "Check entity ID. Verify calendar has events within forecast range."],
            ["Electricity prices missing", "Confirm Nordpool entity exists with raw_today/raw_tomorrow attributes."],
            ["Chores not saving", "Ensure /data directory is writable by container process."],
            ["Kiosk mode stuck", "Triple-click anywhere to exit kiosk mode."],
          ]}
        />
      </>
    ),
  },
];

export default function HelpPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(["getting-started"]));

  const toggle = (id: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setOpenSections(new Set(sections.map((s) => s.id)));
  const collapseAll = () => setOpenSections(new Set());

  const filtered = search.trim()
    ? sections.filter(
        (s) =>
          s.title.toLowerCase().includes(search.toLowerCase()) ||
          s.id.toLowerCase().includes(search.toLowerCase())
      )
    : sections;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-xl font-semibold">📖 HomeDash Documentation</h1>
            <p className="text-sm text-muted-foreground">Complete guide to setup and configuration</p>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto p-4 space-y-4">
        {/* Search + controls */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documentation..."
              className="pl-9"
            />
          </div>
          <Button variant="outline" size="sm" onClick={expandAll}>Expand all</Button>
          <Button variant="outline" size="sm" onClick={collapseAll}>Collapse</Button>
        </div>

        {/* Table of contents */}
        <div className="border border-border rounded-lg p-3">
          <h3 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-2">Contents</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => { setOpenSections((prev) => new Set(prev).add(s.id)); document.getElementById(`section-${s.id}`)?.scrollIntoView({ behavior: "smooth" }); }}
                className="text-sm text-left text-muted-foreground hover:text-foreground px-2 py-1.5 rounded hover:bg-secondary/50 transition-colors truncate"
              >
                {s.icon} {s.title}
              </button>
            ))}
          </div>
        </div>

        {/* Sections */}
        <div className="space-y-2">
          {filtered.map((section) => (
            <div key={section.id} id={`section-${section.id}`}>
              <HelpSection
                section={section}
                open={openSections.has(section.id)}
                onToggle={() => toggle(section.id)}
              />
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <p className="text-center text-muted-foreground py-8">No sections match your search.</p>
        )}

        <div className="text-center text-sm text-muted-foreground py-8 border-t border-border">
          HomeDash — Smart Home Dashboard
        </div>
      </div>
    </div>
  );
}
