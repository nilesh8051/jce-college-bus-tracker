import { FRESHNESS_THRESHOLDS, INITIAL_ROUTES } from './constants';
import { isValidCoordinate } from './geo';
import { BusFreshnessStatus, BusTelemetry, RouteDefinition } from './types';

export function getCalculatedBusStatus(
  bus: Pick<BusTelemetry, 'timestamp' | 'status' | 'active' | 'latitude' | 'longitude'> | null | undefined,
  nowMs: number = Date.now(),
  liveThresholdMs: number = FRESHNESS_THRESHOLDS.STATUS_LIVE_THRESHOLD_MS,
  staleThresholdMs: number = FRESHNESS_THRESHOLDS.STATUS_STALE_THRESHOLD_MS
): BusFreshnessStatus {
  if (
    !bus ||
    !bus.timestamp ||
    bus.status === 'offline' ||
    bus.active === false ||
    !isValidCoordinate(bus.latitude, bus.longitude)
  ) {
    return 'offline';
  }

  const delta = Math.max(0, nowMs - bus.timestamp);
  if (delta <= liveThresholdMs) {
    return 'live';
  }
  if (delta <= staleThresholdMs) {
    return 'stale';
  }
  return 'offline';
}

const STATUS_RANK: Record<BusFreshnessStatus, number> = {
  live: 1,
  stale: 2,
  offline: 3,
};

export function sortBusesByPriority(
  buses: BusTelemetry[],
  nowMs: number = Date.now(),
  liveThresholdMs?: number,
  staleThresholdMs?: number
): BusTelemetry[] {
  return [...buses].sort((a, b) => {
    const rankA = STATUS_RANK[getCalculatedBusStatus(a, nowMs, liveThresholdMs, staleThresholdMs)];
    const rankB = STATUS_RANK[getCalculatedBusStatus(b, nowMs, liveThresholdMs, staleThresholdMs)];
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    return a.busId.localeCompare(b.busId, undefined, { numeric: true });
  });
}

export function filterBusesByQuery(
  buses: BusTelemetry[],
  query: string,
  routesMap: Record<string, RouteDefinition> = {}
): BusTelemetry[] {
  const q = query.trim().toLowerCase();
  if (!q) return buses;

  return buses.filter((bus) => {
    const busId = (bus.busId || '').toLowerCase();
    const name = (bus.name || '').toLowerCase();
    const route = (bus.route || '').toLowerCase();
    const routeDef = routesMap[bus.busId];
    const matchesStop = routeDef?.stops?.some((s) =>
      s.name.toLowerCase().includes(q)
    );
    return (
      busId.includes(q) ||
      name.includes(q) ||
      route.includes(q) ||
      Boolean(matchesStop)
    );
  });
}

export function formatRelativeTime(
  timestamp: number | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!timestamp || timestamp <= 0) return 'Never';
  const seconds = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (seconds < 4) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Builds the complete fleet Routes directory by combining live /buses,
 * live /routes overrides, and default route definitions so every active fleet
 * bus appears dynamically even if /routes only contains partial entries.
 */
export function buildAllBusRoutesMap(
  buses: Record<string, BusTelemetry> = {},
  routesMap: Record<string, RouteDefinition> = {},
  defaultRoutes: Record<string, RouteDefinition> = INITIAL_ROUTES
): Record<string, RouteDefinition> {
  const combined: Record<string, RouteDefinition> = {};
  const busIds = new Set<string>([
    ...Object.keys(buses || {}),
    ...Object.keys(routesMap || {}),
  ]);

  if (busIds.size === 0) {
    Object.keys(defaultRoutes || {}).forEach((busId) => busIds.add(busId));
  }

  const sortedIds = Array.from(busIds).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  for (const busId of sortedIds) {
    const liveRoute = routesMap?.[busId];
    const bus = buses?.[busId];
    const fallback = defaultRoutes?.[busId];
    const liveStops = Array.isArray(liveRoute?.stops) ? liveRoute.stops : [];
    const fallbackStops = Array.isArray(fallback?.stops) ? fallback.stops : [];

    combined[busId] = {
      busId,
      routeName:
        (liveRoute?.routeName && liveRoute.routeName.trim()) ||
        (bus?.route && bus.route.trim()) ||
        (fallback?.routeName && fallback.routeName.trim()) ||
        busId,
      stops: liveStops.length > 0 ? liveStops : fallbackStops,
    };
  }

  return combined;
}
