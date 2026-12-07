import {
  BusTelemetry,
  DailyBusAnalytics,
  DriverProfile,
  getCalculatedBusStatus,
  StudentProfile,
  TripRecord,
} from '@jce/common-services';

export interface AdminOverviewCounts {
  totalBuses: number;
  enabledBuses: number;
  liveBuses: number;
  delayedBuses: number;
  offlineBuses: number;
  totalDrivers: number;
  activeDrivers: number;
  totalStudents: number;
  activeStudents: number;
}

export function computeAdminOverviewCounts(params: {
  buses: BusTelemetry[];
  drivers: DriverProfile[];
  students: StudentProfile[];
  nowMs?: number;
  liveThresholdMs?: number;
  staleThresholdMs?: number;
}): AdminOverviewCounts {
  const {
    buses,
    drivers,
    students,
    nowMs = Date.now(),
    liveThresholdMs,
    staleThresholdMs,
  } = params;

  let liveBuses = 0;
  let delayedBuses = 0;
  let offlineBuses = 0;
  let enabledBuses = 0;

  buses.forEach((b) => {
    if (b.active !== false) enabledBuses++;
    const st = getCalculatedBusStatus(b, nowMs, liveThresholdMs, staleThresholdMs);
    if (st === 'live') liveBuses++;
    else if (st === 'stale') delayedBuses++;
    else offlineBuses++;
  });

  return {
    totalBuses: buses.length,
    enabledBuses,
    liveBuses,
    delayedBuses,
    offlineBuses,
    totalDrivers: drivers.length,
    activeDrivers: drivers.filter((d) => d.active !== false).length,
    totalStudents: students.length,
    activeStudents: students.filter((s) => s.active !== false).length,
  };
}

export interface DailyAnalyticsRollup {
  totalTrips: number;
  totalDistanceKm: number;
  totalDurationMinutes: number;
  peakSpeedKmh: number;
}

export function summarizeDailyAnalytics(
  items: DailyBusAnalytics[]
): DailyAnalyticsRollup {
  return items.reduce<DailyAnalyticsRollup>(
    (acc, item) => ({
      totalTrips: acc.totalTrips + (item.tripCount || 0),
      totalDistanceKm: Number(
        (acc.totalDistanceKm + (item.totalDistanceKm || 0)).toFixed(2)
      ),
      totalDurationMinutes:
        acc.totalDurationMinutes + Math.round((item.totalDurationMs || 0) / 60000),
      peakSpeedKmh: Math.max(acc.peakSpeedKmh, item.maxSpeedKmh || 0),
    }),
    { totalTrips: 0, totalDistanceKm: 0, totalDurationMinutes: 0, peakSpeedKmh: 0 }
  );
}

export function summarizeTrips(trips: TripRecord[]): DailyAnalyticsRollup {
  return trips.reduce<DailyAnalyticsRollup>(
    (acc, t) => ({
      totalTrips: acc.totalTrips + 1,
      totalDistanceKm: Number((acc.totalDistanceKm + (t.distanceKm || 0)).toFixed(2)),
      totalDurationMinutes:
        acc.totalDurationMinutes + Math.round((t.durationMs || 0) / 60000),
      peakSpeedKmh: Math.max(acc.peakSpeedKmh, t.maxSpeedKmh || 0),
    }),
    { totalTrips: 0, totalDistanceKm: 0, totalDurationMinutes: 0, peakSpeedKmh: 0 }
  );
}

export function getGpsQualityLabel(
  accuracy: number | null | undefined
): 'GOOD' | 'FAIR' | 'POOR' | 'NO FIX' {
  if (typeof accuracy !== 'number' || Number.isNaN(accuracy) || accuracy <= 0) {
    return 'NO FIX';
  }
  if (accuracy <= 20) return 'GOOD';
  if (accuracy <= 80) return 'FAIR';
  return 'POOR';
}
