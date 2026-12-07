import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { processIncomingGpsFix } from '../services/gpsEngine';
import {
  driverOfflineQueue,
  firebaseTransportAdapter,
  loadDriverSession,
  loadTelemetrySnapshot,
  saveTelemetrySnapshot,
} from '../services/sessionStorage';

export const DRIVER_BACKGROUND_LOCATION_TASK =
  'JCE_DRIVER_BACKGROUND_LOCATION_TASK';

type TaskPayload = {
  locations?: Location.LocationObject[];
};

const listeners = new Set<() => void>();

export function subscribeTelemetrySnapshotChanges(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function notifySnapshotUpdated() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

// Registered at module top-level so Android Headless JS executes it even when screen is locked
TaskManager.defineTask(
  DRIVER_BACKGROUND_LOCATION_TASK,
  async ({ data, error }) => {
    if (error) {
      console.warn('[DRIVER BG TASK] Location task error:', error.message);
      return;
    }

    const payload = data as TaskPayload | undefined;
    const locations = payload?.locations;
    if (!locations || locations.length === 0) return;

    const session = await loadDriverSession();
    if (!session || !session.isTracking) return;

    const net = await NetInfo.fetch();
    const isOnline = Boolean(net.isConnected && net.isInternetReachable !== false);

    let snapshot = await loadTelemetrySnapshot();

    for (const loc of locations) {
      snapshot = await processIncomingGpsFix({
        fix: {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          accuracy: loc.coords.accuracy ?? 999,
          speed: loc.coords.speed ?? 0,
          heading: loc.coords.heading ?? null,
          timestamp: loc.timestamp || Date.now(),
        },
        session,
        snapshot,
        isOnline,
        queue: driverOfflineQueue,
        transport: firebaseTransportAdapter,
      });
    }

    await saveTelemetrySnapshot(snapshot);
    notifySnapshotUpdated();
  }
);
