import {
  BusConfig,
  BusTelemetry,
  INITIAL_BUSES,
  isValidCoordinate,
  JCE_CAMPUS_COORDS,
} from '@jce/common-services';
import { onValue, ref, remove, set, update, get } from 'firebase/database';
import { getFirebaseAuth, getFirebaseDb } from './client';
import { FIREBASE_CONFIG } from './config';

export function buildDefaultBusMap(): Record<string, BusTelemetry> {
  const map: Record<string, BusTelemetry> = {};
  INITIAL_BUSES.forEach((b) => {
    map[b.id] = {
      busId: b.id,
      name: b.name,
      route: b.route,
      driverName: b.driverName,
      vehicleNumber: b.vehicleNumber,
      latitude: null,
      longitude: null,
      accuracy: null,
      speed: null,
      heading: null,
      timestamp: null,
      status: 'offline',
      active: b.active ?? true,
    };
  });
  return map;
}

/**
 * Merges live RTDB /buses snapshot with fleet defaults for buses present in RTDB.
 * Only falls back to all 10 defaults when /buses does not exist yet (null),
 * so removing a bus in Admin actually removes it across all apps.
 */
export function mergeBusesSnapshot(
  rawData: Record<string, Partial<BusTelemetry>> | null
): Record<string, BusTelemetry> {
  const defaults = buildDefaultBusMap();
  if (!rawData) return defaults;

  const merged: Record<string, BusTelemetry> = {};
  Object.keys(rawData).forEach((busId) => {
    const incoming = rawData[busId];
    if (!incoming) return;
    const base = defaults[busId] || {
      busId,
      name: incoming.name || busId.replace('_', ' '),
      route: incoming.route || 'Assigned Route',
      latitude: null,
      longitude: null,
      accuracy: null,
      speed: null,
      heading: null,
      timestamp: null,
      status: 'offline',
    };

    const validCoords = isValidCoordinate(incoming.latitude, incoming.longitude);
    const cleanedRoute =
      incoming.route &&
      String(incoming.route).trim() !== '' &&
      !String(incoming.route).includes('⇄')
        ? String(incoming.route).trim()
        : base.route;

    merged[busId] = {
      ...base,
      ...incoming,
      busId,
      route: cleanedRoute,
      latitude: validCoords ? Number(incoming.latitude) : null,
      longitude: validCoords ? Number(incoming.longitude) : null,
      timestamp:
        typeof incoming.timestamp === 'number' ? incoming.timestamp : null,
    };
  });

  return merged;
}

export function subscribeToBuses(
  onData: (buses: Record<string, BusTelemetry>) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  const busesRef = ref(db, 'buses');
  return onValue(
    busesRef,
    (snapshot) => {
      const val = snapshot.val() as Record<string, Partial<BusTelemetry>> | null;
      onData(mergeBusesSnapshot(val));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Updates live driver telemetry using RTDB update() rather than set() so
 * metadata (name, route, vehicleNumber) stored on /buses/{busId} is preserved.
 */
export async function updateBusTelemetry(
  busId: string,
  payload: Partial<BusTelemetry> & {
    busId: string;
    latitude: number;
    longitude: number;
    timestamp: number;
    status: string;
  }
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `buses/${busId}`), payload);
}

/**
 * Stateless HTTPS PATCH upload with 5s timeout so Android background / Doze
 * execution never stalls waiting on a paused WebSocket handshake.
 */
export async function updateBusTelemetryFast(
  busId: string,
  payload: Partial<BusTelemetry> & {
    busId: string;
    latitude: number;
    longitude: number;
    timestamp: number;
    status: string;
  }
): Promise<void> {
  const auth = getFirebaseAuth();
  if (typeof (auth as unknown as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
    await (auth as unknown as { authStateReady: () => Promise<void> }).authStateReady();
  }
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const query = token ? `?auth=${encodeURIComponent(token)}` : '';
  const url = `${FIREBASE_CONFIG.databaseURL}/buses/${encodeURIComponent(busId)}.json${query}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-HTTP-Method-Override': 'PATCH',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Firebase RTDB REST error ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function markBusOffline(busId: string): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `buses/${busId}`), {
    status: 'offline',
    active: false,
    timestamp: Date.now(),
  });
}

export async function upsertBusMetadata(
  bus: BusConfig
): Promise<void> {
  const db = getFirebaseDb();
  const existingRef = ref(db, `buses/${bus.id}`);
  await update(existingRef, {
    busId: bus.id,
    name: bus.name,
    route: bus.route,
    driverName: bus.driverName,
    vehicleNumber: bus.vehicleNumber,
    active: bus.active ?? true,
  });
}

export async function createBusNode(bus: BusConfig): Promise<void> {
  const db = getFirebaseDb();
  await set(ref(db, `buses/${bus.id}`), {
    busId: bus.id,
    name: bus.name,
    route: bus.route,
    driverName: bus.driverName,
    vehicleNumber: bus.vehicleNumber,
    latitude: JCE_CAMPUS_COORDS.latitude,
    longitude: JCE_CAMPUS_COORDS.longitude,
    accuracy: 10,
    speed: 0,
    heading: 0,
    timestamp: 0,
    status: 'offline',
    active: bus.active ?? true,
  });
}

export async function setBusActiveState(
  busId: string,
  active: boolean
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `buses/${busId}`), {
    active,
    status: active ? 'offline' : 'offline',
  });
}

export async function deleteBusNode(busId: string): Promise<void> {
  const db = getFirebaseDb();
  await remove(ref(db, `buses/${busId}`));
}

/**
 * Safely resets transient live-tracking flags across buses in /buses
 * without deleting registered buses, routes, drivers, or students.
 */
export async function resetTransientFleetStates(busIds: string[]): Promise<void> {
  const db = getFirebaseDb();
  const now = Date.now();
  await Promise.all(
    busIds.map((busId) =>
      update(ref(db, `buses/${busId}`), {
        status: 'offline',
        speed: 0,
        driverUid: null,
        driverEmail: null,
        indoorTest: false,
        isOfflineSync: false,
        timestamp: now,
      })
    )
  );
}

export interface ActiveBusDriverConflict {
  hasConflict: boolean;
  activeDriverName: string;
  activeDriverUid: string | null;
}

/**
 * Checks /buses/{busId} in RTDB before a driver starts tracking.
 * Blocks duplicate tracking if another driver has an active fresh live trip on this bus.
 */
export async function checkActiveBusDriverConflict(
  busId: string,
  currentDriverUid: string,
  staleThresholdMs: number = 120000
): Promise<ActiveBusDriverConflict> {
  const db = getFirebaseDb();
  const snap = await get(ref(db, `buses/${busId}`));
  if (!snap.exists()) {
    return { hasConflict: false, activeDriverName: '', activeDriverUid: null };
  }
  const bus = snap.val() as Partial<BusTelemetry>;
  const isFresh =
    typeof bus.timestamp === 'number' &&
    Date.now() - bus.timestamp <= staleThresholdMs;
  if (
    bus.status === 'live' &&
    isFresh &&
    bus.driverUid &&
    bus.driverUid !== currentDriverUid
  ) {
    return {
      hasConflict: true,
      activeDriverName: bus.driverName || bus.driverEmail || 'Another driver',
      activeDriverUid: bus.driverUid,
    };
  }
  return { hasConflict: false, activeDriverName: '', activeDriverUid: null };
}
