import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  OfflineGpsQueue,
  QueueStorageAdapter,
} from '@jce/common-services';
import {
  incrementTripStats,
  initFirebaseAuthForReactNative,
  updateBusTelemetryFast,
} from '@jce/firebase';
import {
  createInitialTelemetrySnapshot,
  DriverSessionState,
  DriverTelemetrySnapshot,
  DriverTransportAdapter,
} from './gpsEngine';

const SESSION_KEY = 'jce_driver_active_session_v1';
const SNAPSHOT_KEY = 'jce_driver_telemetry_snapshot_v1';

export const asyncQueueStorage: QueueStorageAdapter = {
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => AsyncStorage.setItem(k, v),
  removeItem: (k) => AsyncStorage.removeItem(k),
};

export const driverOfflineQueue = new OfflineGpsQueue(asyncQueueStorage);

export const firebaseTransportAdapter: DriverTransportAdapter = {
  publishLiveFix: async (busId, payload) => {
    const auth = initFirebaseAuthForReactNative(AsyncStorage);
    await auth.authStateReady();
    await updateBusTelemetryFast(busId, payload);
  },
  incrementTrip: async (params) => {
    const auth = initFirebaseAuthForReactNative(AsyncStorage);
    await auth.authStateReady();
    await incrementTripStats(params);
  },
};

export async function saveDriverSession(
  session: DriverSessionState | null
): Promise<void> {
  if (!session) {
    await AsyncStorage.removeItem(SESSION_KEY);
    return;
  }
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function loadDriverSession(): Promise<DriverSessionState | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as DriverSessionState) : null;
  } catch {
    return null;
  }
}

export async function saveTelemetrySnapshot(
  snapshot: DriverTelemetrySnapshot
): Promise<void> {
  await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

export async function loadTelemetrySnapshot(): Promise<DriverTelemetrySnapshot> {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    return raw
      ? (JSON.parse(raw) as DriverTelemetrySnapshot)
      : createInitialTelemetrySnapshot();
  } catch {
    return createInitialTelemetrySnapshot();
  }
}
