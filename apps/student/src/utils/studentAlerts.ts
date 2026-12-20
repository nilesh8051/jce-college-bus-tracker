import {
  BusFreshnessStatus,
  BusTelemetry,
  calculateDistanceMeters,
  Coordinates,
  getCalculatedBusStatus,
} from '@jce/common-services';

export interface FleetMetrics {
  total: number;
  live: number;
  stale: number;
  offline: number;
}

export function computeFleetMetrics(
  buses: BusTelemetry[],
  nowMs: number = Date.now(),
  liveThresholdMs?: number,
  staleThresholdMs?: number
): FleetMetrics {
  let live = 0;
  let stale = 0;
  let offline = 0;

  buses.forEach((bus) => {
    const st = getCalculatedBusStatus(
      bus,
      nowMs,
      liveThresholdMs,
      staleThresholdMs
    );
    if (st === 'live') live++;
    else if (st === 'stale') stale++;
    else offline++;
  });

  return {
    total: buses.length,
    live,
    stale,
    offline,
  };
}

export function shouldTriggerBusLiveAlert(
  prevStatus: BusFreshnessStatus | undefined,
  nextStatus: BusFreshnessStatus,
  alreadyNotifiedLive: boolean
): boolean {
  if (alreadyNotifiedLive) return false;
  return prevStatus !== 'live' && nextStatus === 'live';
}

export const DEFAULT_PROXIMITY_COOLDOWN_MS = 5 * 60 * 1000;

export function shouldTriggerProximityAlert(params: {
  studentCoords: Coordinates | null;
  bus: BusTelemetry | undefined;
  busStatus: BusFreshnessStatus;
  radiusMeters: number;
  alreadyNotifiedNearby: boolean;
  lastNotifiedAt?: number | null;
  nowMs?: number;
  cooldownMs?: number;
}): { trigger: boolean; distanceMeters: number | null; insideRadius: boolean } {
  const {
    studentCoords,
    bus,
    busStatus,
    radiusMeters,
    alreadyNotifiedNearby,
    lastNotifiedAt = null,
    nowMs = Date.now(),
    cooldownMs = DEFAULT_PROXIMITY_COOLDOWN_MS,
  } = params;
  if (
    radiusMeters <= 0 ||
    !studentCoords ||
    !bus ||
    busStatus === 'offline' ||
    typeof bus.latitude !== 'number' ||
    typeof bus.longitude !== 'number'
  ) {
    return { trigger: false, distanceMeters: null, insideRadius: false };
  }

  const dist = calculateDistanceMeters(studentCoords, {
    latitude: bus.latitude,
    longitude: bus.longitude,
  });
  const insideRadius = dist <= radiusMeters;
  if (!insideRadius) {
    return { trigger: false, distanceMeters: dist, insideRadius: false };
  }

  const cooldownActive =
    alreadyNotifiedNearby ||
    (typeof lastNotifiedAt === 'number' &&
      lastNotifiedAt > 0 &&
      nowMs - lastNotifiedAt < cooldownMs);

  return {
    trigger: !cooldownActive,
    distanceMeters: dist,
    insideRadius: true,
  };
}
