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
let processingChain: Promise<void> = Promise.resolve();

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

/**
 * Serializes GPS location batches from both the Android Foreground Service
 * TaskManager and the active foreground watchPositionAsync listener.
 */
export function enqueueDriverLocations(
  locations: Location.LocationObject[]
): Promise<void> {
  if (!locations || locations.length === 0) {
    return Promise.resolve();
  }

  processingChain = processingChain
    .then(async () => {
      const session = await loadDriverSession();
      if (!session || !session.isTracking) return;

      const net = await NetInfo.fetch();
      // Doze/lock-screen can report isInternetReachable=false conservatively; rely on isConnected and let REST timeout handle offline fallback
      const isOnline = net.isConnected !== false;

      let snapshot = await loadTelemetrySnapshot();

      for (const loc of locations) {
        const rawTs = loc.timestamp || Date.now();
        // Ensure strictly monotonic timestamp if foreground + background deliver same epoch
        const fixTs = Math.max(rawTs, snapshot.lastFixTime + 1);
        snapshot = await processIncomingGpsFix({
          fix: {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            accuracy: loc.coords.accuracy ?? 999,
            speed: loc.coords.speed ?? 0,
            heading: loc.coords.heading ?? null,
            timestamp: fixTs,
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
    })
    .catch((err) => {
      console.warn('[DRIVER GPS ENGINE] Serialized pipeline error:', err);
    });

  return processingChain;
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

    await enqueueDriverLocations(locations);
  }
);
