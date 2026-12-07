import {
  buildCsvReport,
  BusTelemetry,
  DailyBusAnalytics,
  DriverProfile,
  StudentProfile,
  TripRecord,
} from '@jce/common-services';

export function getRecentIstDateKeys(
  days: number,
  anchorMs: number = Date.now()
): string[] {
  const keys: string[] = [];
  const dayMs = 24 * 60 * 60 * 1000;
  for (let i = 0; i < days; i++) {
    const target = anchorMs - i * dayMs + 5.5 * 60 * 60 * 1000;
    keys.push(new Date(target).toISOString().slice(0, 10));
  }
  return keys;
}

export interface PerBusAnalyticsRow {
  busId: string;
  busName: string;
  route: string;
  tripCount: number;
  totalDistanceKm: number;
  totalDurationMinutes: number;
  maxSpeedKmh: number;
  avgDistancePerTripKm: number;
}

export function buildPerBusAnalyticsBreakdown(
  buses: BusTelemetry[],
  dailyRecords: DailyBusAnalytics[]
): PerBusAnalyticsRow[] {
  const grouped = new Map<
    string,
    { trips: number; distanceKm: number; durationMs: number; maxSpeed: number }
  >();

  dailyRecords.forEach((rec) => {
    const prev = grouped.get(rec.busId) || {
      trips: 0,
      distanceKm: 0,
      durationMs: 0,
      maxSpeed: 0,
    };
    grouped.set(rec.busId, {
      trips: prev.trips + (rec.tripCount || 0),
      distanceKm: prev.distanceKm + (rec.totalDistanceKm || 0),
      durationMs: prev.durationMs + (rec.totalDurationMs || 0),
      maxSpeed: Math.max(prev.maxSpeed, rec.maxSpeedKmh || 0),
    });
  });

  return buses
    .map((bus) => {
      const agg = grouped.get(bus.busId) || {
        trips: 0,
        distanceKm: 0,
        durationMs: 0,
        maxSpeed: 0,
      };
      const distRounded = Number(agg.distanceKm.toFixed(2));
      const avg =
        agg.trips > 0 ? Number((distRounded / agg.trips).toFixed(2)) : 0;

      return {
        busId: bus.busId,
        busName: bus.name || bus.busId,
        route: bus.route || 'Assigned Route',
        tripCount: agg.trips,
        totalDistanceKm: distRounded,
        totalDurationMinutes: Math.round(agg.durationMs / 60000),
        maxSpeedKmh: agg.maxSpeed,
        avgDistancePerTripKm: avg,
      };
    })
    .sort((a, b) => a.busId.localeCompare(b.busId, undefined, { numeric: true }));
}

export interface DailyTrendRow {
  date: string;
  tripCount: number;
  totalDistanceKm: number;
  totalDurationMinutes: number;
  activeBusCount: number;
}

export function buildDailyTrendSummary(
  dateKeys: string[],
  dailyRecords: DailyBusAnalytics[]
): DailyTrendRow[] {
  return dateKeys.map((date) => {
    const dayItems = dailyRecords.filter((d) => d.date === date);
    const activeBuses = new Set(
      dayItems.filter((d) => d.tripCount > 0).map((d) => d.busId)
    );
    const tripCount = dayItems.reduce((s, d) => s + (d.tripCount || 0), 0);
    const totalDistanceKm = Number(
      dayItems.reduce((s, d) => s + (d.totalDistanceKm || 0), 0).toFixed(2)
    );
    const totalDurationMinutes = Math.round(
      dayItems.reduce((s, d) => s + (d.totalDurationMs || 0), 0) / 60000
    );

    return {
      date,
      tripCount,
      totalDistanceKm,
      totalDurationMinutes,
      activeBusCount: activeBuses.size,
    };
  });
}

export function buildStudentBusDemand(
  buses: BusTelemetry[],
  students: StudentProfile[]
): Array<{ busId: string; route: string; studentCount: number }> {
  const counts = new Map<string, number>();
  students.forEach((s) => {
    if (s.active === false) return;
    const busId = s.preferredBusId || 'UNASSIGNED';
    counts.set(busId, (counts.get(busId) || 0) + 1);
  });

  return buses.map((b) => ({
    busId: b.busId,
    route: b.route || 'Assigned Route',
    studentCount: counts.get(b.busId) || 0,
  }));
}

function formatIstTimestamp(ms: number | null | undefined): string {
  if (!ms) return '';
  const ist = new Date(ms + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().replace('T', ' ').slice(0, 19) + ' IST';
}

export function generateTripsCsv(trips: TripRecord[]): string {
  const rows = trips.map((t) => ({
    tripId: t.tripId,
    busId: t.busId,
    routeName: t.routeName || '',
    driverEmail: t.driverEmail || t.driverUid,
    startTime: formatIstTimestamp(t.startTime),
    endTime: formatIstTimestamp(t.endTime),
    durationMin: Math.round((t.durationMs || 0) / 60000),
    distanceKm: Number((t.distanceKm || 0).toFixed(3)),
    maxSpeedKmh: t.maxSpeedKmh || 0,
    pointsUploaded: t.pointsUploaded || 0,
    offlineSyncedCount: t.offlineSyncedCount || 0,
    status: t.status,
  }));

  return buildCsvReport(
    [
      { key: 'tripId', label: 'Trip ID' },
      { key: 'busId', label: 'Bus ID' },
      { key: 'routeName', label: 'Route' },
      { key: 'driverEmail', label: 'Driver' },
      { key: 'startTime', label: 'Start Time' },
      { key: 'endTime', label: 'End Time' },
      { key: 'durationMin', label: 'Duration (min)' },
      { key: 'distanceKm', label: 'Distance (km)' },
      { key: 'maxSpeedKmh', label: 'Max Speed (km/h)' },
      { key: 'pointsUploaded', label: 'GPS Points' },
      { key: 'offlineSyncedCount', label: 'Offline Synced Points' },
      { key: 'status', label: 'Status' },
    ],
    rows
  );
}

export function generateDailyAnalyticsCsv(
  dailyRecords: DailyBusAnalytics[]
): string {
  const rows = [...dailyRecords]
    .sort((a, b) =>
      a.date !== b.date
        ? b.date.localeCompare(a.date)
        : a.busId.localeCompare(b.busId, undefined, { numeric: true })
    )
    .map((d) => ({
      date: d.date,
      busId: d.busId,
      tripCount: d.tripCount || 0,
      totalDistanceKm: Number((d.totalDistanceKm || 0).toFixed(3)),
      totalDurationMin: Math.round((d.totalDurationMs || 0) / 60000),
      maxSpeedKmh: d.maxSpeedKmh || 0,
      lastTripAt: formatIstTimestamp(d.lastTripAt),
    }));

  return buildCsvReport(
    [
      { key: 'date', label: 'Date (IST)' },
      { key: 'busId', label: 'Bus ID' },
      { key: 'tripCount', label: 'Trips Completed' },
      { key: 'totalDistanceKm', label: 'Total Distance (km)' },
      { key: 'totalDurationMin', label: 'Total Duration (min)' },
      { key: 'maxSpeedKmh', label: 'Peak Speed (km/h)' },
      { key: 'lastTripAt', label: 'Last Trip Time' },
    ],
    rows
  );
}

export function generateFleetRosterCsv(
  buses: BusTelemetry[],
  drivers: DriverProfile[]
): string {
  const driverByBus = new Map<string, DriverProfile>();
  drivers.forEach((d) => {
    if (d.busId) driverByBus.set(d.busId, d);
  });

  const rows = buses.map((b) => {
    const drv = driverByBus.get(b.busId);
    return {
      busId: b.busId,
      name: b.name || b.busId,
      route: b.route || '',
      vehicleNumber: b.vehicleNumber || '',
      busActive: b.active !== false ? 'Active' : 'Disabled',
      driverName: drv?.name || b.driverName || '',
      driverEmail: drv?.email || b.driverEmail || '',
      driverUid: drv?.uid || b.driverUid || '',
      driverActive: drv ? (drv.active ? 'Active' : 'Inactive') : 'Unlinked',
    };
  });

  return buildCsvReport(
    [
      { key: 'busId', label: 'Bus ID' },
      { key: 'name', label: 'Bus Name' },
      { key: 'route', label: 'Route' },
      { key: 'vehicleNumber', label: 'Vehicle Number' },
      { key: 'busActive', label: 'Bus State' },
      { key: 'driverName', label: 'Driver Name' },
      { key: 'driverEmail', label: 'Driver Email' },
      { key: 'driverUid', label: 'Driver UID' },
      { key: 'driverActive', label: 'Driver Account State' },
    ],
    rows
  );
}

export function generateStudentsCsv(students: StudentProfile[]): string {
  const rows = students.map((s) => ({
    uid: s.uid,
    name: s.name,
    email: s.email,
    usn: s.usn || '',
    preferredBusId: s.preferredBusId || '',
    active: s.active ? 'Active' : 'Suspended',
    createdAt: formatIstTimestamp(s.createdAt),
  }));

  return buildCsvReport(
    [
      { key: 'uid', label: 'Student UID' },
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'usn', label: 'USN' },
      { key: 'preferredBusId', label: 'Preferred Bus' },
      { key: 'active', label: 'Account State' },
      { key: 'createdAt', label: 'Registered At' },
    ],
    rows
  );
}
