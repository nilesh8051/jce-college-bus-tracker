import { DailyBusAnalytics, TripRecord } from '@jce/common-services';
import {
  get,
  limitToLast,
  orderByChild,
  push,
  query,
  ref,
  runTransaction,
  set,
  update,
} from 'firebase/database';
import { getFirebaseDb } from './client';

export function formatUtcDateKey(timestampMs: number = Date.now()): string {
  const d = new Date(timestampMs);
  // Use IST (UTC+05:30) date key so daily JCE campus analytics match local college day
  const istMs = d.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export async function startTripRecord(params: {
  busId: string;
  driverUid: string;
  driverEmail: string;
  routeName?: string;
  direction?: TripRecord['direction'];
  startStopName?: string;
}): Promise<TripRecord> {
  const db = getFirebaseDb();
  const listRef = ref(db, `trips/${params.busId}`);
  const newTripRef = push(listRef);
  const tripId = newTripRef.key || `trip_${Date.now()}`;
  const now = Date.now();

  const record: TripRecord = {
    tripId,
    busId: params.busId,
    driverUid: params.driverUid,
    driverEmail: params.driverEmail,
    routeName: params.routeName || '',
    direction: params.direction || 'to_campus',
    startStopName: params.startStopName || '',
    startTime: now,
    endTime: null,
    durationMs: 0,
    distanceKm: 0,
    maxSpeedKmh: 0,
    pointsUploaded: 0,
    offlineSyncedCount: 0,
    status: 'active',
  };

  await set(newTripRef, record);
  return record;
}

export async function incrementTripStats(params: {
  busId: string;
  tripId: string;
  distanceKmAdded: number;
  speedKmh: number;
  pointsAdded: number;
  offlineSyncedAdded?: number;
}): Promise<void> {
  const db = getFirebaseDb();
  const tripRef = ref(db, `trips/${params.busId}/${params.tripId}`);
  await runTransaction(tripRef, (current: TripRecord | null) => {
    if (!current) return current;
    return {
      ...current,
      distanceKm: Number(
        ((current.distanceKm || 0) + Math.max(0, params.distanceKmAdded)).toFixed(3)
      ),
      maxSpeedKmh: Math.max(current.maxSpeedKmh || 0, params.speedKmh || 0),
      pointsUploaded: (current.pointsUploaded || 0) + params.pointsAdded,
      offlineSyncedCount:
        (current.offlineSyncedCount || 0) + (params.offlineSyncedAdded || 0),
    };
  });
}

export async function completeTripRecord(params: {
  busId: string;
  tripId: string;
  startTime: number;
  distanceKm: number;
  maxSpeedKmh: number;
}): Promise<void> {
  const db = getFirebaseDb();
  const endTime = Date.now();
  const durationMs = Math.max(0, endTime - params.startTime);

  await update(ref(db, `trips/${params.busId}/${params.tripId}`), {
    endTime,
    durationMs,
    status: 'completed',
  });

  // Roll up real trip stats into /analytics/daily/{YYYY-MM-DD}/{busId}
  const dateKey = formatUtcDateKey(endTime);
  const dailyRef = ref(db, `analytics/daily/${dateKey}/${params.busId}`);
  await runTransaction(dailyRef, (current: DailyBusAnalytics | null) => {
    const prev = current || {
      date: dateKey,
      busId: params.busId,
      tripCount: 0,
      totalDistanceKm: 0,
      totalDurationMs: 0,
      maxSpeedKmh: 0,
      lastTripAt: endTime,
    };
    return {
      date: dateKey,
      busId: params.busId,
      tripCount: (prev.tripCount || 0) + 1,
      totalDistanceKm: Number(
        ((prev.totalDistanceKm || 0) + (params.distanceKm || 0)).toFixed(3)
      ),
      totalDurationMs: (prev.totalDurationMs || 0) + durationMs,
      maxSpeedKmh: Math.max(prev.maxSpeedKmh || 0, params.maxSpeedKmh || 0),
      lastTripAt: endTime,
    };
  });
}

export async function fetchTripsForBus(
  busId: string,
  limit: number = 25
): Promise<TripRecord[]> {
  const db = getFirebaseDb();
  const q = query(
    ref(db, `trips/${busId}`),
    orderByChild('startTime'),
    limitToLast(limit)
  );
  const snap = await get(q);
  if (!snap.exists()) return [];
  const raw = snap.val() as Record<string, TripRecord>;
  return Object.values(raw).sort((a, b) => b.startTime - a.startTime);
}

export async function fetchDailyAnalytics(
  dateKey: string
): Promise<DailyBusAnalytics[]> {
  const db = getFirebaseDb();
  const snap = await get(ref(db, `analytics/daily/${dateKey}`));
  if (!snap.exists()) return [];
  const raw = snap.val() as Record<string, DailyBusAnalytics>;
  return Object.values(raw).sort((a, b) =>
    a.busId.localeCompare(b.busId, undefined, { numeric: true })
  );
}

export async function fetchDailyAnalyticsRange(
  dateKeys: string[]
): Promise<DailyBusAnalytics[]> {
  if (!dateKeys.length) return [];
  const pages = await Promise.all(
    dateKeys.map((key) => fetchDailyAnalytics(key).catch(() => []))
  );
  return pages.flat();
}
