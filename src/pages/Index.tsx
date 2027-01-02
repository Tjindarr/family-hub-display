import { hasFoodMenu } from "@/lib/food-menu";
import { canManageSettings, useSession } from "@/lib/access";
import { useMemo, useEffect, useState, lazy, Suspense } from "react";
import { useIsMobile } from "@/hooks/use-mobile";

import CalendarWidget from "@/components/CalendarWidget";
import TemperatureWidget from "@/components/TemperatureWidget";
import ElectricityWidget from "@/components/ElectricityWidget";
import PhotoWidget from "@/components/PhotoWidget";
import PersonWidget from "@/components/PersonWidget";
import WeatherWidget from "@/components/WeatherWidget";
import FoodMenuWidget from "@/components/FoodMenuWidget";
import GeneralSensorWidget from "@/components/GeneralSensorWidget";
import SensorGridWidget from "@/components/SensorGridWidget";
import RssNewsWidget from "@/components/RssNewsWidget";
import NotificationWidget from "@/components/NotificationWidget";
import VehicleWidget from "@/components/VehicleWidget";
import PollenWidget from "@/components/PollenWidget";
import ChoreWidget from "@/components/ChoreWidget";
import { isChoreWidgetEnabled } from "@/lib/chore-widget-visibility";
import ActionWidget from "@/components/ActionWidget";
import CameraGridWidget from "@/components/CameraGridWidget";
import ParcelWidget from "@/components/ParcelWidget";
import PowerFlowWidget from "@/components/PowerFlowWidget";
import TibberWidget from "@/components/TibberWidget";
import EnergyFlowWidget from "@/components/EnergyFlowWidget";
import { runAction } from "@/lib/actions";
import { useKioskMode } from "@/hooks/useKioskMode";
import { Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useDashboardConfig,
  useTemperatureData,
  useCalendarData,
  useElectricityPrices,
  usePersonData,
  useWeatherData,
  useFoodMenuData,
} from "@/hooks/useDashboardData";
import { useGeneralSensorData } from "@/hooks/useGeneralSensorData";
import { useSensorGridData } from "@/hooks/useSensorGridData";
import { useRssNews } from "@/hooks/useRssNews";
import { useNotificationData } from "@/hooks/useNotificationData";
import { useVehicleData } from "@/hooks/useVehicleData";
import { usePollenData } from "@/hooks/usePollenData";
import { usePowerFlowData } from "@/hooks/usePowerFlowData";
import { useHAWebSocket } from "@/hooks/useHAWebSocket";
import { resolveFontSizes } from "@/lib/fontSizes";
import WallpaperBackground from "@/components/WallpaperBackground";


// Lazy-load heavy components not needed in kiosk mode
const TibberOverviewWidget = lazy(() => import("@/components/TibberOverviewWidget"));
const ConfigPanel = lazy(() => import("@/components/ConfigPanel"));
const ConnectionStatus = lazy(() => import("@/components/ConnectionStatus"));
const DashboardEditOverlay = lazy(() => import("@/components/DashboardEditOverlay"));

function getTempGroupIds(entities: { group?: number }[]): string[] {
  const seen = new Set<number>();
  const ids: string[] = [];
  entities.forEach((e, i) => {
    const g = e.group ?? i;
    if (!seen.has(g)) {
      seen.add(g);
      ids.push(`temp_group_${g}`);
    }
  });
  return ids;
}

function getDefaultWidgetIds(
  tempEntities: { group?: number }[],
  personCount: number,
  generalSensorIds: string[],
  sensorGridIds: string[],
  rssIds: string[],
  hasNotifications: boolean,
  vehicleIds: string[],
  hasPollen: boolean,
  hasFoodMenu = false,
  actionWidgetIds: string[] = [],
  cameraGridIds: string[] = [],
  parcelIds: string[] = [],
  powerFlowIds: string[] = [],
  energyFlowIds: string[] = [],
  tibberIds: string[] = [],
  tibberOverviewIds: string[] = [],
): string[] {
  return [
    ...getTempGroupIds(tempEntities),
    ...Array.from({ length: personCount }, (_, i) => `person_${i}`),
    "electricity",
    "calendar",
    ...(hasFoodMenu ? ["food_menu"] : []),
    "weather",
    "photos",
    "chores",
    ...generalSensorIds.map((id) => `general_${id}`),
    ...sensorGridIds.map((id) => `sensorgrid_${id}`),
    ...cameraGridIds.map((id) => `cameragrid_${id}`),
    ...actionWidgetIds.map((id) => `action_${id}`),
    ...powerFlowIds.map((id) => `power_${id}`),
    ...energyFlowIds.map((id) => `energy_${id}`),
    ...tibberIds.map((id) => `tibber_${id}`),
    ...tibberOverviewIds.map((id) => `tibberoverview_${id}`),
    ...parcelIds.map((id) => `parcel_${id}`),
    ...rssIds.map((id) => `rss_${id}`),
    ...(hasNotifications ? ["notifications"] : []),
    ...vehicleIds.map((id) => `vehicle_${id}`),
    ...(hasPollen ? ["pollen"] : []),
  ];
}

const Index = () => {
  const { config, updateConfig, isConfigured } = useDashboardConfig();
  const canManage = canManageSettings(useSession().data);
  const { isKiosk, enterKiosk, exitKiosk } = useKioskMode();
  const isDemo = !isConfigured;
  const effectiveSensorGrids = useMemo(() => {
    if (!isKiosk && isDemo && (config.sensorGrids || []).length === 0) {
      return [
        {
          id: "demo_grid",
          label: "Sensors",
          rows: 2,
          columns: 3,
          cells: [
            { entityId: "sensor.demo_1", label: "Humidity", icon: "droplets", unit: "%", color: "hsl(200, 70%, 55%)" },
            { entityId: "sensor.demo_2", label: "Pressure", icon: "gauge", unit: "hPa", color: "hsl(32, 95%, 55%)" },
            { entityId: "sensor.demo_3", label: "Wind", icon: "wind", unit: "m/s", color: "hsl(174, 72%, 50%)" },
            { entityId: "sensor.demo_4", label: "UV Index", icon: "sun", unit: "", color: "hsl(45, 90%, 55%)" },
            { entityId: "sensor.demo_5", label: "CO₂", icon: "cloud", unit: "ppm", color: "hsl(258, 60%, 60%)" },
            { entityId: "sensor.demo_6", label: "Noise", icon: "volume-2", unit: "dB", color: "hsl(0, 72%, 55%)" },
          ],
        },
      ];
    }
    return config.sensorGrids || [];
  }, [isKiosk, isDemo, config.sensorGrids]);

  // Inject demo RSS feed
  const effectiveRssFeeds = useMemo(() => {
    if (!isKiosk && isDemo && (config.rssFeeds || []).length === 0) {
      return [{ id: "demo_rss", label: "News", feedUrl: "https://demo.example.com/rss", maxItems: 5 }];
    }
    return config.rssFeeds || [];
  }, [isKiosk, isDemo, config.rssFeeds]);

  // Inject demo vehicle
  const effectiveVehicles = useMemo(() => {
    if (!isKiosk && isDemo && (config.vehicles || []).length === 0) {
      return [
        {
          id: "demo_vehicle",
          name: "Tesla Model 3",
          icon: "mdi:car-electric",
          sections: [
            {
              id: "bat",
              type: "battery" as const,
              label: "Battery",
              entities: [
                {
                  entityId: "sensor.demo_bat",
                  label: "Battery",
                  icon: "mdi:battery-charging-70",
                  unit: "%",
                  color: "hsl(120, 50%, 50%)",
                },
                {
                  entityId: "sensor.demo_range",
                  label: "Range",
                  icon: "mdi:map-marker-distance",
                  unit: "km",
                  color: "hsl(210, 80%, 55%)",
                },
              ],
            },
            {
              id: "climate",
              type: "climate" as const,
              label: "Climate",
              entities: [
                {
                  entityId: "sensor.demo_temp",
                  label: "Interior",
                  icon: "mdi:thermometer",
                  unit: "°C",
                  color: "hsl(32, 95%, 55%)",
                },
              ],
            },
            {
              id: "doors",
              type: "doors" as const,
              label: "Doors",
              entities: [
                {
                  entityId: "sensor.demo_lock",
                  label: "Lock",
                  icon: "mdi:car-door-lock",
                  unit: "",
                  color: "hsl(174, 72%, 50%)",
                },
              ],
            },
          ],
        },
      ];
    }
    return config.vehicles || [];
  }, [isKiosk, isDemo, config.vehicles]);

  // Inject demo general sensor
  const effectiveGeneralSensors = useMemo(() => {
    if (!isKiosk && isDemo && (config.generalSensors || []).length === 0) {
      return [
        {
          id: "demo_power",
          label: "Power Usage",
          showLabel: true,
          icon: "zap",
          showGraph: true,
          historyHours: 24,
          chartGrouping: "hour" as const,
          chartSeries: [
            { entityId: "sensor.demo_power", label: "Power", color: "hsl(45, 90%, 55%)", chartType: "area" as const },
          ],
          topInfo: [
            { entityId: "sensor.demo_power_now", label: "Now", unit: "W", color: "hsl(45, 90%, 55%)" },
            { entityId: "sensor.demo_power_today", label: "Today", unit: "kWh", color: "hsl(174, 72%, 50%)" },
          ],
          bottomInfo: [
            { entityId: "sensor.demo_power_avg", label: "Avg", unit: "W", color: "hsl(215, 12%, 55%)" },
            { entityId: "sensor.demo_power_peak", label: "Peak", unit: "W", color: "hsl(0, 72%, 55%)" },
          ],
        },
      ];
    }
    return config.generalSensors || [];
  }, [isKiosk, isDemo, config.generalSensors]);

  // Inject demo notification config
  const effectiveNotificationConfig = useMemo(() => {
    if (!isKiosk && isDemo && !config.notificationConfig) {
      return { showHANotifications: true, alertRules: [] };
    }
    return config.notificationConfig;
  }, [isKiosk, isDemo, config.notificationConfig]);

  // Inject demo pollen config
  const effectivePollenConfig = useMemo(() => {
    if (!isKiosk && isDemo && (config.pollenConfig?.sensors?.length ?? 0) === 0) {
      return {
        sensors: [
          { entityId: "sensor.demo_birch", label: "Björk", icon: "mdi:tree", color: "hsl(80, 50%, 50%)" },
          { entityId: "sensor.demo_grass", label: "Gräs", icon: "mdi:grass", color: "hsl(120, 40%, 45%)" },
          { entityId: "sensor.demo_mugwort", label: "Gråbo", icon: "mdi:flower", color: "hsl(35, 80%, 50%)" },
        ],
        forecastDays: 4,
        showLabel: true,
        showForecast: true,
      };
    }
    return config.pollenConfig;
  }, [isKiosk, isDemo, config.pollenConfig]);

  // Inject demo action widget
  const effectiveActionWidgets = useMemo(() => {
    if (!isKiosk && isDemo && (config.actionWidgets || []).length === 0) {
      return [
        {
          id: "demo_actions",
          label: "Quick Actions",
          columns: 4,
          buttons: [
            { id: "b1", label: "Living Room", icon: "mdi:floor-lamp", color: "hsl(45, 95%, 60%)",
              action: { type: "service" as const, domain: "light", service: "toggle", entityId: "light.demo_living" } },
            { id: "b2", label: "Kitchen", icon: "mdi:ceiling-light", color: "hsl(200, 80%, 60%)",
              action: { type: "service" as const, domain: "light", service: "toggle", entityId: "light.demo_kitchen" } },
            { id: "b3", label: "Movie Mode", icon: "mdi:movie-open", color: "hsl(280, 70%, 65%)",
              action: { type: "service" as const, domain: "script", service: "movie_mode" } },
            { id: "b4", label: "Good Night", icon: "mdi:weather-night", color: "hsl(258, 70%, 65%)",
              action: { type: "service" as const, domain: "script", service: "good_night" } },
          ],
        },
      ];
    }
    return config.actionWidgets || [];
  }, [isKiosk, isDemo, config.actionWidgets]);

  // Inject demo camera grid
  const effectiveCameraGrids = useMemo(() => {
    if (!isKiosk && isDemo && (config.cameraGrids || []).length === 0) {
      return [
        {
          id: "demo_cameras",
          label: "Cameras",
          columns: 2,
          refreshSeconds: 30,
          aspectRatio: "16:9" as const,
          cameras: [
            { entityId: "camera.demo_front", label: "Front Door" },
            { entityId: "camera.demo_drive", label: "Driveway" },
            { entityId: "camera.demo_back", label: "Backyard" },
            { entityId: "camera.demo_garage", label: "Garage" },
          ],
        },
      ];
    }
    return config.cameraGrids || [];
  }, [isKiosk, isDemo, config.cameraGrids]);

  // Inject demo parcel widget
  const effectiveParcelWidgets = useMemo(() => {
    if (!isKiosk && isDemo && (config.parcelWidgets || []).length === 0) {
      return [{ id: "demo_parcels", label: "Parcels", entityId: "sensor.demo_parcels" }];
    }
    return config.parcelWidgets || [];
  }, [isKiosk, isDemo, config.parcelWidgets]);

  const effectiveTibberWidgets = useMemo(() => {
    if (!isKiosk && isDemo && !(config.tibberWidgets || []).length) {
      return [{ id: "demo_tibber", label: "Tibber", homeId: "", days: 7, chartHeight: 150 }];
    }
    return config.tibberWidgets || [];
  }, [isKiosk, isDemo, config.tibberWidgets]);

  const effectiveTibberOverviews = useMemo(() => {
    if (!isKiosk && isDemo && !(config.tibberOverviews || []).length) {
      return [{ id: "demo_tibber_overview", label: "Tibber Overview", homeId: "", usePulse: true, showPhases: true, sections: ["price", "priceChart", "cheapest", "today", "live", "hourly", "month", "months", "solar", "battery", "home"] }];
    }
    return config.tibberOverviews || [];
  }, [isKiosk, isDemo, config.tibberOverviews]);

  // Inject demo power flow
  const effectivePowerFlows = useMemo(() => {
    if (!isKiosk && isDemo && (config.powerFlows || []).length === 0) {
      return [
        {
          id: "demo_power_flow",
          label: "Power Flow",
          unit: "W" as const,
          topHighlightCount: 3,
          sparklineMinutes: 30,
          showTotal: true,
          show24hChart: true,
          chart24hHeight: 80,
          chart24hStacked: true,
          devices: [
            { entityId: "sensor.demo_pf_fridge", label: "Fridge", icon: "mdi:fridge", color: "hsl(200, 70%, 55%)" },
            { entityId: "sensor.demo_pf_dishwasher", label: "Dishwasher", icon: "mdi:dishwasher", color: "hsl(174, 72%, 50%)" },
            { entityId: "sensor.demo_pf_tv", label: "TV", icon: "mdi:television", color: "hsl(280, 60%, 60%)" },
            { entityId: "sensor.demo_pf_office", label: "Office", icon: "mdi:desktop-tower", color: "hsl(45, 90%, 55%)" },
            { entityId: "sensor.demo_pf_heater", label: "Heater", icon: "mdi:radiator", color: "hsl(0, 72%, 55%)" },
          ],
        },
      ];
    }
    return config.powerFlows || [];
  }, [isKiosk, isDemo, config.powerFlows]);

  // Inject demo energy flow (solar/battery/grid/home)
  const effectiveEnergyFlows = useMemo(() => {
    if (!isKiosk && isDemo && (config.energyFlows || []).length === 0) {
      return [
        {
          id: "demo_energy_flow",
          label: "Energy Flow",
          batteryPowerSign: "discharge_positive" as const,
          gridPowerSign: "import_positive" as const,
          showAnimations: true,
          showDayTotals: true,
          showSocBar: true,
          show24hChart: true,
          chart24hHeight: 90,
          chart24hStacked: true,
        },
      ];
    }
    return config.energyFlows || [];
  }, [isKiosk, isDemo, config.energyFlows]);

  // Mock chores data for demo
  const demoChoresData = useMemo(() => {
    if (!isDemo) return undefined;
    const today = new Date().toISOString();
    return {
      kids: [
        { id: "k1", name: "Alex", avatar: "🦊", color: "hsl(200, 70%, 55%)" },
        { id: "k2", name: "Sam", avatar: "🐼", color: "hsl(280, 60%, 60%)" },
      ],
      chores: [
        { id: "c1", title: "Take out trash", icon: "🗑️", points: 5, difficulty: 1, timeOfDay: "evening" as const,
          recurrence: { type: "daily" as const }, requirePhoto: false, requireApproval: false, paused: false, createdAt: today },
        { id: "c2", title: "Feed the cat", icon: "🐱", points: 3, difficulty: 1, timeOfDay: "morning" as const,
          recurrence: { type: "daily" as const }, requirePhoto: false, requireApproval: false, paused: false, createdAt: today },
        { id: "c3", title: "Make bed", icon: "🛏️", points: 2, difficulty: 1, timeOfDay: "morning" as const,
          recurrence: { type: "daily" as const }, requirePhoto: false, requireApproval: false, paused: false, createdAt: today, perKid: true },
        { id: "c4", title: "Homework", icon: "📚", points: 10, difficulty: 3, timeOfDay: "afternoon" as const,
          recurrence: { type: "weekly" as const, weekdays: [1,2,3,4,5] }, requirePhoto: false, requireApproval: true, paused: false, createdAt: today, perKid: true },
      ],
      logs: [
        { id: "l1", choreId: "c2", kidId: "k1", completedAt: today, approved: true },
        { id: "l2", choreId: "c3", kidId: "k1", completedAt: today, approved: true },
      ],
      badges: [],
      kidBadges: [],
      rewards: [],
      rewardClaims: [],
      settings: { rotationEnabled: false, showSuggestions: true, categoriesEnabled: false, categories: [],
        streakBonuses: [], gradesEnabled: false, gradeScale: [], gradeSubjects: [] },
      submissions: [],
      grades: [],
      gradeSubmissions: [],
    } as any;
  }, [isDemo]);

  const effectiveConfig = useMemo(
    () => ({
      ...config,
      sensorGrids: effectiveSensorGrids,
      rssFeeds: effectiveRssFeeds,
      vehicles: effectiveVehicles,
      generalSensors: effectiveGeneralSensors,
      notificationConfig: effectiveNotificationConfig,
      pollenConfig: effectivePollenConfig,
      actionWidgets: effectiveActionWidgets,
      cameraGrids: effectiveCameraGrids,
      parcelWidgets: effectiveParcelWidgets,
      powerFlows: effectivePowerFlows,
      energyFlows: effectiveEnergyFlows,
    }),
    [
      config,
      effectiveSensorGrids,
      effectiveRssFeeds,
      effectiveVehicles,
      effectiveGeneralSensors,
      effectiveNotificationConfig,
      effectivePollenConfig,
      effectiveActionWidgets,
      effectiveCameraGrids,
      effectiveParcelWidgets,
      effectivePowerFlows,
      effectiveEnergyFlows,
    ],
  );

  // WebSocket connection for real-time state updates
  const { getState: getCachedState, getAllStates, onStateChange, isConnected, wsState } = useHAWebSocket(config);

  const { sensors: tempSensors, loading: tempLoading } = useTemperatureData(config, getCachedState, onStateChange);
  const { events, loading: calLoading } = useCalendarData(config);
  const { nordpool, loading: priceLoading } = useElectricityPrices(config, getCachedState, onStateChange);
  const { persons, loading: personLoading } = usePersonData(config, getCachedState, onStateChange, getAllStates);
  const { weather, loading: weatherLoading } = useWeatherData(config, getCachedState, onStateChange);
  const { menuDays, loading: menuLoading } = useFoodMenuData(config);
  const { dataMap: generalSensorData, loading: generalSensorLoading } = useGeneralSensorData(
    effectiveConfig,
    getCachedState,
    onStateChange,
  );
  const { dataMap: rawSensorGridData, loading: sensorGridLoading } = useSensorGridData(
    effectiveConfig,
    getCachedState,
    onStateChange,
  );
  const sensorGridData = useMemo(() => {
    if (!isDemo) return rawSensorGridData;
    const out: Record<string, any> = { ...rawSensorGridData };
    const demoValues: Record<string, string> = {
      "Humidity": "47", "Pressure": "1013", "Wind": "3.2",
      "UV Index": "4", "CO₂": "612", "Noise": "38",
      "Temperature": "21.4", "Light": "320", "Motion": "Clear",
    };
    for (const grid of effectiveSensorGrids) {
      const existing = out[grid.id];
      const allEmpty = !existing || existing.values.every((v: any) => !v.value || v.value === "—" || v.value === "");
      if (allEmpty) {
        out[grid.id] = {
          values: grid.cells.map((c: any) => ({
            value: demoValues[c.label || ""] ?? String(Math.floor(20 + Math.random() * 60)),
            unit: c.unit || "",
          })),
        };
      }
    }
    return out;
  }, [isDemo, rawSensorGridData, effectiveSensorGrids]);
  const rssFeeds = effectiveRssFeeds;
  const { dataMap: rssData, loading: rssLoading } = useRssNews(rssFeeds, config.refreshInterval);
  const { notifications, loading: notifLoading } = useNotificationData(
    effectiveConfig,
    getCachedState,
    onStateChange,
    getAllStates,
  );
  const { vehicleDataMap, loading: vehicleLoading } = useVehicleData(effectiveConfig, getCachedState, onStateChange);
  const { pollenData: rawPollenData, loading: pollenLoading } = usePollenData(
    effectivePollenConfig,
    getCachedState,
    onStateChange,
  );
  const { dataMap: rawPowerFlowData, loading: powerFlowLoading } = usePowerFlowData(
    effectiveConfig,
    getCachedState,
    onStateChange,
  );
  const powerFlowData = useMemo(() => {
    if (!isDemo) return rawPowerFlowData;
    const out: Record<string, any> = { ...rawPowerFlowData };
    for (const flow of effectivePowerFlows) {
      const now = Date.now();
      const windowMs = (flow.sparklineMinutes || 30) * 60_000;
      const points = 60;
      const step = windowMs / points;
      const baseByEntity: Record<string, number> = {};
      flow.devices.forEach((d, i) => {
        baseByEntity[d.entityId] = [80, 1200, 110, 220, 1500][i % 5];
      });
      const devices = flow.devices.map((d, i) => {
        const base = baseByEntity[d.entityId];
        const history = Array.from({ length: points }, (_, k) => {
          const t = now - windowMs + k * step;
          const wave = Math.sin((k + i * 7) / 6) * base * 0.25;
          const noise = (Math.sin(k * 1.7 + i) + 1) * base * 0.1;
          return { time: t, value: Math.max(0, base + wave + noise) };
        });
        const dayHistory = Array.from({ length: 96 }, (_, k) => {
          const t = now - 24 * 3600_000 + k * 15 * 60_000;
          const hour = ((k * 15) / 60);
          const dayWave = Math.sin((hour - 6) / 24 * Math.PI * 2) * base * 0.4;
          return { time: t, value: Math.max(0, base + dayWave + Math.sin(k + i) * base * 0.15) };
        });
        return {
          entityId: d.entityId,
          current: history[history.length - 1].value,
          history,
          dayHistory,
          energyToday: ((base * 24) / 1000) * (0.6 + i * 0.1),
        };
      });
      const total = devices.reduce((s, x) => s + x.current, 0);
      const totalHistory = Array.from({ length: points }, (_, k) => ({
        time: devices[0]?.history[k]?.time ?? now,
        value: devices.reduce((s, d) => s + (d.history[k]?.value || 0), 0),
      }));
      const dayStacked = Array.from({ length: 96 }, (_, k) => {
        const row: Record<string, number> = { time: devices[0]?.dayHistory?.[k]?.time ?? now };
        let tot = 0;
        for (const d of devices) {
          const v = d.dayHistory?.[k]?.value || 0;
          row[d.entityId] = v;
          tot += v;
        }
        row.total = tot;
        return row;
      });
      out[flow.id] = { devices, total, totalHistory, dayStacked };
    }
    return out;
  }, [isDemo, rawPowerFlowData, effectivePowerFlows]);

  // Provide mock pollen data in demo mode
  const pollenData = useMemo(() => {
    if (
      !isKiosk &&
      isDemo &&
      (effectivePollenConfig?.sensors?.length ?? 0) > 0 &&
      rawPollenData.sensors.every((s) => s.state === "unknown" || s.numericState < 0)
    ) {
      const mockLevels = [1, 3, 5];
      return {
        sensors: effectivePollenConfig!.sensors.map((s, idx) => ({
          entityId: s.entityId,
          label: s.label,
          icon: s.icon,
          color: s.color,
          state: ["Låga halter", "Måttliga halter", "Höga halter"][idx % 3],
          numericState: mockLevels[idx % 3],
          forecast: [0, 1, 2, 3].map((i) => ({
            date: "",
            level: String((idx + i) % 5),
            numericLevel: (idx + i) % 5,
          })),
        })),
      };
    }
    return rawPollenData;
  }, [isDemo, rawPollenData, effectivePollenConfig]);
  const isMobile = useIsMobile();

  // Blackout schedule
  const [isBlackout, setIsBlackout] = useState(false);
  useEffect(() => {
    const blackout = config.blackout;
    if (!blackout?.enabled || !isKiosk) {
      setIsBlackout(false);
      return;
    }
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const { from, to } = blackout;
      if (from <= to) {
        setIsBlackout(hhmm >= from && hhmm < to);
      } else {
        // wraps midnight, e.g. 23:00 -> 06:00
        setIsBlackout(hhmm >= from || hhmm < to);
      }
    };
    check();
    const interval = setInterval(check, 30_000);
    return () => clearInterval(interval);
  }, [config.blackout, isKiosk]);

  const generalSensorIds = effectiveGeneralSensors.map((s) => s.id);
  const sensorGridIds = effectiveSensorGrids.map((s) => s.id);
  const rssIds = rssFeeds.map((f) => f.id);
  const vehicleIds = effectiveVehicles.map((v) => v.id);
  const actionWidgetIds = effectiveActionWidgets.map((a) => a.id);
  const cameraGridIds = effectiveCameraGrids.map((c) => c.id);
  const parcelIds = effectiveParcelWidgets.map((p) => p.id);
  const powerFlowIds = effectivePowerFlows.map((p) => p.id);
  const energyFlowIds = effectiveEnergyFlows.map((p) => p.id);
  const personCount = isDemo ? Math.max(1, (config.personEntities || []).length) : (config.personEntities || []).length;

  const handleCellAction = (cell: { action?: any; confirmAction?: boolean; label?: string }) => {
    if (!cell.action) return;
    if (cell.confirmAction && !window.confirm(`Run action for "${cell.label || ""}"?`)) return;
    runAction(cell.action);
  };
  const handleInfoAction = (item: { action: any; confirmAction?: boolean; label?: string }) => {
    if (item.confirmAction && !window.confirm(`Run action for "${item.label || ""}"?`)) return;
    runAction(item.action);
  };

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", config.theme || "midnight-teal");
  }, [config.theme]);

  // Demo layout defaults
  const demoLayout = useMemo(() => {
    if (!isDemo || (config.widgetOrder && config.widgetOrder.length > 0)) return null;
    return {
      widgetOrder: [
        "weather",
        "temp_group_0",
        "person_0",
        "electricity",
        "calendar",
        "photos",
        "food_menu",
        "notifications",
        "pollen",
        "general_demo_power",
        "sensorgrid_demo_grid",
        "action_demo_actions",
        "power_demo_power_flow",
        "tibber_demo_tibber",
        "tibberoverview_demo_tibber_overview",
        "energy_demo_energy_flow",
        "cameragrid_demo_cameras",
        "chores",
        "parcel_demo_parcels",
        "vehicle_demo_vehicle",
        "rss_demo_rss",
      ],
      widgetLayouts: {
        weather: { colSpan: 2, row: 1, rowSpan: 1 },
        temp_group_0: { colSpan: 1, row: 1, rowSpan: 1 },
        person_0: { colSpan: 1, row: 1, rowSpan: 1 },
        electricity: { colSpan: 2, row: 2, rowSpan: 1 },
        calendar: { colSpan: 2, row: 2, rowSpan: 1 },
        photos: { colSpan: 2, row: 3, rowSpan: 1 },
        food_menu: { colSpan: 1, row: 3, rowSpan: 1 },
        notifications: { colSpan: 1, row: 3, rowSpan: 1, widgetGroup: "notif_pollen" },
        pollen: { colSpan: 1, row: 3, rowSpan: 1, widgetGroup: "notif_pollen" },
        general_demo_power: { colSpan: 2, row: 4, rowSpan: 1 },
        sensorgrid_demo_grid: { colSpan: 2, row: 4, rowSpan: 1 },
        action_demo_actions: { colSpan: 2, row: 5, rowSpan: 1 },
        power_demo_power_flow: { colSpan: 2, row: 5, rowSpan: 1 },
        energy_demo_energy_flow: { colSpan: 4, row: 6, rowSpan: 2 },
        cameragrid_demo_cameras: { colSpan: 2, row: 7, rowSpan: 1 },
        chores: { colSpan: 2, row: 7, rowSpan: 1 },
        parcel_demo_parcels: { colSpan: 2, row: 8, rowSpan: 1 },
        vehicle_demo_vehicle: { colSpan: 2, row: 8, rowSpan: 1 },
        tibber_demo_tibber: { colSpan: 2, row: 10, rowSpan: 1 },
        tibberoverview_demo_tibber_overview: { colSpan: 2, row: 10, rowSpan: 1 },
        rss_demo_rss: { colSpan: 4, row: 9, rowSpan: 1 },
      } as Record<string, any>,
      rowHeights: { 1: 220, 2: 240, 3: 280, 4: 220, 5: 220, 6: 260, 7: 260, 8: 240, 9: 200, 10: 1080 } as Record<number, number>,
    };
  }, [isDemo, config.widgetOrder]);

  const gridColumns = isMobile ? 1 : config.gridColumns || 4;
  const rowColumns = config.rowColumns || {};
  const rowHeights = demoLayout?.rowHeights || config.rowHeights || {};
  const lockHeights = config.lockWidgetHeights ?? false;

  // Font size resolver
  const getFontSizes = (widgetId: string) =>
    resolveFontSizes(config.globalFontSizes, config.widgetFontSizes?.[widgetId]);

  const hasNotifications =
    isDemo ||
    effectiveNotificationConfig?.showHANotifications ||
    effectiveNotificationConfig?.alertRules?.length > 0 ||
    false;
  const hasPollen = (effectivePollenConfig?.sensors?.length ?? 0) > 0;

  // Resolve ordered widget IDs
  const effectiveWidgetLayouts = demoLayout?.widgetLayouts || config.widgetLayouts || {};
  const allWidgetIds = useMemo(() => {
    const hasMenu = hasFoodMenu(config.foodMenuConfig);
    const defaults = getDefaultWidgetIds(
      config.temperatureEntities,
      personCount,
      generalSensorIds,
      sensorGridIds,
      rssIds,
      hasNotifications,
      vehicleIds,
      hasPollen,
      hasMenu || isDemo,
      actionWidgetIds,
      cameraGridIds,
      parcelIds,
      powerFlowIds,
      energyFlowIds,
      effectiveTibberWidgets.map((w) => w.id),
      effectiveTibberOverviews.map((w) => w.id),
    );
    const order = demoLayout?.widgetOrder || config.widgetOrder;
    if (order && order.length > 0) {
      const validSet = new Set(defaults);
      const ordered = order.filter((id) => validSet.has(id));
      const missing = defaults.filter((id) => !ordered.includes(id));
      return [...ordered, ...missing];
    }
    return defaults;
  }, [
    demoLayout,
    config.widgetOrder,
    config.temperatureEntities,
    personCount,
    generalSensorIds,
    sensorGridIds,
    rssIds,
    hasNotifications,
    hasPollen,
    config.foodMenuConfig,
    effectiveTibberWidgets,
    effectiveTibberOverviews,
  ]);

  const getWidgetGroup = (id: string) => effectiveWidgetLayouts[id]?.widgetGroup || "";

  const renderWidget = (id: string) => {
    const fs = getFontSizes(id);
    const ws = config.widgetStyles || {};

    if (id === "electricity")
      return (
        <ElectricityWidget nordpool={nordpool} loading={priceLoading} electricityStyle={config.electricityStyle} />
      );
    if (id === "calendar")
      return (
        <CalendarWidget
          events={events}
          loading={calLoading}
          fontSizes={fs}
          dayColor={config.calendarDayColor}
          timeColor={config.calendarTimeColor}
          display={config.calendarDisplay}
          timeFormat={config.globalFormat?.timeFormat}
          widgetStyle={ws.calendar}
        />
      );
    if (id === "weather")
      return (
        <WeatherWidget
          weather={weather}
          loading={weatherLoading}
          showPrecipitation={config.weatherConfig?.showPrecipitation ?? true}
          showSunrise={config.weatherConfig?.showSunrise ?? true}
          showSunset={config.weatherConfig?.showSunset ?? true}
          weatherConfig={config.weatherConfig}
        />
      );
    if (id === "photos") return <PhotoWidget config={config.photoWidget} isDemo={isDemo} />;
    if (id.startsWith("temp_group_")) {
      const groupNum = parseInt(id.split("_")[2], 10);
      const groupSensors = tempSensors.filter((_, i) => (config.temperatureEntities[i]?.group ?? i) === groupNum);
      if (groupSensors.length === 0) return null;
      return <TemperatureWidget sensors={groupSensors} loading={tempLoading} fontSizes={fs} />;
    }
    if (id.startsWith("person_")) {
      const idx = parseInt(id.split("_")[1], 10);
      const person = persons[idx];
      if (!person) return null;
      return (
        <PersonWidget
          person={person}
          loading={personLoading}
          fontSizes={fs}
          personFontSizes={config.personCardFontSizes}
          widgetStyle={ws.person}
        />
      );
    }
    if (id === "food_menu")
      return (
        <FoodMenuWidget
          days={menuDays}
          loading={menuLoading}
          fontSizes={fs}
          displayMode={config.foodMenuConfig?.displayMode}
          schoolLayout={config.foodMenuConfig?.schoolLayout}
          style={config.foodMenuConfig?.style}
          showTitle={config.foodMenuConfig?.showTitle !== false}
        />
      );
    if (id.startsWith("general_")) {
      const sensorId = id.replace("general_", "");
      const sensorConfig = effectiveGeneralSensors.find((s) => s.id === sensorId);
      if (!sensorConfig) return null;
      const sensorData = generalSensorData[sensorId];
      const sensorFs = sensorConfig.fontSize
        ? resolveFontSizes(config.globalFontSizes, { ...config.widgetFontSizes?.[id], ...sensorConfig.fontSize })
        : fs;
      return (
        <GeneralSensorWidget
          config={sensorConfig}
          data={sensorData}
          loading={generalSensorLoading}
          fontSizes={sensorFs}
          onInfoAction={handleInfoAction}
          onHeaderAction={sensorConfig.headerAction ? () => {
            if (sensorConfig.confirmAction && !window.confirm(`Run action for "${sensorConfig.label}"?`)) return;
            runAction(sensorConfig.headerAction!);
          } : undefined}
        />
      );
    }
    if (id.startsWith("sensorgrid_")) {
      const gridId = id.replace("sensorgrid_", "");
      const gridConfig = effectiveSensorGrids.find((s) => s.id === gridId);
      if (!gridConfig) return null;
      const gridData = sensorGridData[gridId];
      return <SensorGridWidget config={gridConfig} data={gridData} loading={sensorGridLoading} fontSizes={fs} onCellAction={handleCellAction} />;
    }
    if (id.startsWith("action_")) {
      const aId = id.replace("action_", "");
      const aCfg = effectiveActionWidgets.find((a) => a.id === aId);
      if (!aCfg) return null;
      return <ActionWidget config={aCfg} getState={getCachedState} />;
    }
    if (id.startsWith("cameragrid_")) {
      const cId = id.replace("cameragrid_", "");
      const cCfg = effectiveCameraGrids.find((c) => c.id === cId);
      if (!cCfg) return null;
      return <CameraGridWidget config={cCfg} demoMode={isDemo} />;
    }
    if (id.startsWith("parcel_")) {
      const pId = id.replace("parcel_", "");
      const pCfg = effectiveParcelWidgets.find((p) => p.id === pId);
      if (!pCfg) return null;
      return <ParcelWidget config={pCfg} getState={getCachedState} onStateChange={onStateChange} fontSizes={fs} demoMode={isDemo} />;
    }
    if (id.startsWith("tibber_")) {
      const cfg = effectiveTibberWidgets.find((w) => `tibber_${w.id}` === id);
      return cfg ? <TibberWidget config={cfg} fontSizes={fs} demoMode={isDemo} /> : null;
    }
    if (id.startsWith("tibberoverview_")) {
      const cfg = effectiveTibberOverviews.find((w) => `tibberoverview_${w.id}` === id);
      return cfg ? <Suspense fallback={null}><TibberOverviewWidget config={cfg} fontSizes={fs} demoMode={isDemo} getState={getCachedState} /></Suspense> : null;
    }
    if (id.startsWith("power_")) {
      const pid = id.replace("power_", "");
      const pcfg = effectivePowerFlows.find((p) => p.id === pid);
      if (!pcfg) return null;
      return <PowerFlowWidget config={pcfg} data={powerFlowData[pid]} loading={powerFlowLoading} fontSizes={fs} />;
    }
    if (id.startsWith("energy_")) {
      const eid = id.replace("energy_", "");
      const ecfg = effectiveEnergyFlows.find((e) => e.id === eid);
      if (!ecfg) return null;
      return <EnergyFlowWidget config={ecfg} getState={getCachedState} demoMode={isDemo} fontSizes={fs} dashboardConfig={config} />;
    }
    if (id.startsWith("rss_")) {
      const rssId = id.replace("rss_", "");
      const rssCfg = rssFeeds.find((f) => f.id === rssId);
      if (!rssCfg) return null;
      return (
        <RssNewsWidget
          items={rssData[rssId] || []}
          loading={rssLoading}
          label={rssCfg.label}
          fontSizes={fs}
          widgetStyle={ws.rss}
        />
      );
    }
    if (id === "notifications") {
      return <NotificationWidget notifications={notifications} loading={notifLoading} />;
    }
    if (id.startsWith("vehicle_")) {
      const vehicleId = id.replace("vehicle_", "");
      const vData = vehicleDataMap[vehicleId];
      if (!vData) return null;
      const vConfig =
        effectiveVehicles.find((v) => v.id === vehicleId) || config.vehicles?.find((v) => v.id === vehicleId);
      return <VehicleWidget data={vData} loading={vehicleLoading} fontSizes={fs} vehicleConfig={vConfig} />;
    }
    if (id === "pollen") {
      return <PollenWidget data={pollenData} loading={pollenLoading} pollenConfig={effectivePollenConfig} />;
    }
    if (id === "chores" && (isDemo || isChoreWidgetEnabled(config))) {
      return <ChoreWidget config={config.choreWidgetConfig} demoData={demoChoresData} />;
    }
    return null;
  };

  const getColSpan = (id: string) => {
    if (effectiveWidgetLayouts[id]?.colSpan) return effectiveWidgetLayouts[id].colSpan;
    if (id === "electricity" || id === "calendar" || id === "weather") return 2;
    if (id === "photos" || id === "food_menu") return 2;
    if (id.startsWith("power_")) return 2;
    if (id.startsWith("energy_")) return 2;
    if (id.startsWith("tibber_") || id.startsWith("tibberoverview_")) return 2;
    return 1;
  };

  const getRow = (id: string) => {
    if (effectiveWidgetLayouts[id]?.row) return effectiveWidgetLayouts[id].row;
    if (id === "electricity" || id === "calendar") return 2;
    if (id === "photos") return 1;
    return 1;
  };

  const getRowSpan = (id: string) => {
    return effectiveWidgetLayouts[id]?.rowSpan || 1;
  };

  // Group widgets by row, then stretch last widget per row to fill
  const rows = useMemo(() => {
    const rowMap = new Map<number, { id: string; span: number; rowSpan: number }[]>();

    for (const id of allWidgetIds) {
      const row = getRow(id);
      const rowCols = isMobile ? 1 : rowColumns[row] || gridColumns;
      const span = Math.min(getColSpan(id), rowCols);
      const rSpan = getRowSpan(id);
      if (!rowMap.has(row)) rowMap.set(row, []);
      rowMap.get(row)!.push({ id, span, rowSpan: rSpan });
    }

    const sortedRows = [...rowMap.entries()].sort((a, b) => a[0] - b[0]);

    return sortedRows.map(([rowNum, widgets]) => {
      const rowCols = isMobile ? 1 : rowColumns[rowNum] || gridColumns;
      const totalSpan = widgets.reduce((s, w) => s + w.span, 0);
      const remaining = rowCols - totalSpan;
      let finalWidgets = widgets;
      if (remaining > 0 && widgets.length > 0) {
        finalWidgets = [...widgets];
        finalWidgets[finalWidgets.length - 1] = {
          ...finalWidgets[finalWidgets.length - 1],
          span: finalWidgets[finalWidgets.length - 1].span + remaining,
        };
      }
      return { rowNum, widgets: finalWidgets, cols: rowCols, heightPx: rowHeights[rowNum] };
    });
  }, [allWidgetIds, gridColumns, rowColumns, rowHeights, isMobile, config.widgetLayouts]);

  if (isBlackout) {
    return <div className="fixed inset-0 bg-black z-[9999]" onClick={() => setIsBlackout(false)} />;
  }

  return (
    <div className={`min-h-screen relative ${config.wallpaper?.enabled && config.wallpaper.url ? "" : "bg-background"}`} style={{ padding: "5px" }}>
      <WallpaperBackground wallpaper={config.wallpaper} context="main" />


      {!isKiosk && (
        <>
          <Suspense fallback={null}>
            <div className="fixed right-4 top-4 z-50 flex items-center gap-1">
              {canManage && <DashboardEditOverlay
                allWidgetIds={allWidgetIds}
                config={config}
                onSave={updateConfig}
                renderWidget={renderWidget}
                getColSpan={getColSpan}
                getRow={getRow}
                getRowSpan={getRowSpan}
                gridColumns={gridColumns}
                isMobile={isMobile}
              />}
              <Button
                variant="ghost"
                size="icon"
                onClick={enterKiosk}
                className="text-muted-foreground hover:text-foreground"
                title="Enter kiosk mode"
              >
                <Monitor className="h-5 w-5" />
              </Button>
              {canManage && <ConfigPanel config={config} onSave={updateConfig} />}
            </div>
          </Suspense>
        </>
      )}

      {/* Header - hidden in kiosk */}
      {!isKiosk && (
        <header className="mb-4 sm:mb-6 flex items-end justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Home Dashboard</h1>
            <div className="flex items-center gap-3">
              <Suspense fallback={null}>
                <ConnectionStatus isConfigured={isConfigured} wsState={wsState} />
              </Suspense>
              <span className="text-xs text-muted-foreground">v1.3.3</span>
            </div>
          </div>
        </header>
      )}

      {/* Grid */}
      <div className="grid" style={{ gap: "5px" }}>
        {rows.map(({ rowNum, widgets, cols, heightPx }) => {
          // Group widgets by widgetGroup within each row
          const rendered: { id: string; span: number; rSpan: number; groupId: string }[] = [];
          const seenGroups = new Set<string>();

          for (const w of widgets) {
            const groupId = getWidgetGroup(w.id);
            if (groupId && seenGroups.has(groupId)) continue; // already rendered as part of group
            if (groupId) seenGroups.add(groupId);
            rendered.push({ id: w.id, span: w.span, rSpan: w.rowSpan, groupId });
          }

          return (
            <div
              key={rowNum}
              className="grid"
              style={{
                gap: "5px",
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                ...(!isMobile && heightPx
                  ? { minHeight: `${heightPx}px`, height: `${heightPx}px` }
                  : !isMobile
                    ? { minHeight: "120px" }
                    : {}),
                ...(!isMobile && (heightPx || lockHeights) ? { overflow: "hidden" } : {}),
              }}
            >
              {rendered.map(({ id, span, rSpan, groupId }) => {
                const mobileSpan = isMobile ? 1 : span;
                const mobileRowSpan = isMobile ? 1 : rSpan;
                const widgetHeight = heightPx && mobileRowSpan > 1 ? `${heightPx * mobileRowSpan}px` : undefined;

                // If this widget is the lead of a group, stack all group members
                if (groupId) {
                  const groupMembers = widgets.filter((w) => getWidgetGroup(w.id) === groupId);
                  const groupWidgets = groupMembers
                    .map((w) => ({ id: w.id, node: renderWidget(w.id) }))
                    .filter((w) => w.node);
                  if (groupWidgets.length === 0) return null;
                  return (
                    <div
                      key={id}
                      className={`widget-card h-full flex flex-col gap-2 overflow-hidden`}
                      style={{
                        gridColumn: `span ${mobileSpan}`,
                        gridRow: mobileRowSpan > 1 ? `span ${mobileRowSpan}` : undefined,
                        height: widgetHeight,
                        minHeight: !heightPx ? (mobileRowSpan > 1 ? `${mobileRowSpan * 200}px` : undefined) : undefined,
                      }}
                    >
                      {groupWidgets.map(({ id: wId, node }) => (
                        <div key={wId} className="flex-1 min-h-0">
                          {node}
                        </div>
                      ))}
                    </div>
                  );
                }

                // Normal ungrouped widget
                const widget = renderWidget(id);
                return (
                  <div
                    key={id}
                    style={{
                      gridColumn: `span ${mobileSpan}`,
                      gridRow: mobileRowSpan > 1 ? `span ${mobileRowSpan}` : undefined,
                      height: widgetHeight
                        ? widgetHeight
                        : !isMobile && id === "photos" && config.photoWidget.heightPx
                          ? `${config.photoWidget.heightPx}px`
                          : undefined,
                      minHeight: !heightPx
                        ? id === "photos" && isMobile
                          ? "250px"
                          : mobileRowSpan > 1
                            ? `${mobileRowSpan * 200}px`
                            : undefined
                        : undefined,
                      ...(lockHeights ? { overflow: "hidden" } : {}),
                      ...(!widget ? { visibility: "hidden" as const } : {}),
                    }}
                  >
                    {widget}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Kiosk exit hint */}
      {isKiosk && (
        <div className="fixed bottom-2 right-2 text-[10px] text-muted-foreground/30 select-none">
          Triple-click to exit kiosk
        </div>
      )}
    </div>
  );
};

export default Index;
