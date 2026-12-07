import {
  BusConfig,
  BusTelemetry,
  INITIAL_BUSES,
  isValidCoordinate,
  JCE_CAMPUS_COORDS,
} from '@jce/common-services';
import { onValue, ref, remove, set, update } from 'firebase/database';
import { getFirebaseDb } from './client';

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
