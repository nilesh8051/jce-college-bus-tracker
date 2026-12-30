import {
  DEFAULT_RUSH_DRIVING_SETTINGS,
  RushDrivingAlert,
  RushDrivingSettings,
} from '@jce/common-services';
import {
  get,
  limitToLast,
  onValue,
  orderByChild,
  query,
  ref,
  remove,
  set,
  update,
} from 'firebase/database';
import { getFirebaseDb } from './client';

export { DEFAULT_RUSH_DRIVING_SETTINGS };

export async function fetchRushDrivingSettingsOnce(): Promise<RushDrivingSettings> {
  try {
    const db = getFirebaseDb();
    const snap = await get(ref(db, 'settings/rushDriving'));
    if (!snap.exists()) return DEFAULT_RUSH_DRIVING_SETTINGS;
    return {
      ...DEFAULT_RUSH_DRIVING_SETTINGS,
      ...(snap.val() as Partial<RushDrivingSettings>),
    };
  } catch {
    return DEFAULT_RUSH_DRIVING_SETTINGS;
  }
}

export function subscribeToRushDrivingSettings(
  onData: (settings: RushDrivingSettings) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(
    ref(db, 'settings/rushDriving'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_RUSH_DRIVING_SETTINGS);
        return;
      }
      onData({
        ...DEFAULT_RUSH_DRIVING_SETTINGS,
        ...(snap.val() as Partial<RushDrivingSettings>),
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function updateRushDrivingSettings(
  settings: Partial<RushDrivingSettings> & { updatedBy?: string }
): Promise<void> {
  const db = getFirebaseDb();
  const cleanSpeed = Math.min(200, Math.max(10, Math.round(Number(settings.speedLimitKmh ?? 60))));
  const cleanCooldown = Math.min(3600, Math.max(10, Math.round(Number(settings.cooldownSeconds ?? 60))));
  const cleanAccel = Math.min(100, Math.max(5, Math.round(Number(settings.suddenAccelThresholdKmh ?? 25))));
  const cleanBrake = Math.min(100, Math.max(5, Math.round(Number(settings.harshBrakeThresholdKmh ?? 25))));

  await set(ref(db, 'settings/rushDriving'), {
    enabled: settings.enabled !== false,
    speedLimitKmh: cleanSpeed,
    cooldownSeconds: cleanCooldown,
    suddenAccelThresholdKmh: cleanAccel,
    harshBrakeThresholdKmh: cleanBrake,
    updatedAt: Date.now(),
    updatedBy: settings.updatedBy || '',
  });
}

export async function publishRushDrivingAlert(
  input: Omit<RushDrivingAlert, 'id' | 'status'>
): Promise<string> {
  const db = getFirebaseDb();
  const ts = input.timestamp || Date.now();
  const cleanBus = String(input.busId || 'BUS').replace(/[^a-zA-Z0-9_-]/g, '_');
  const alertId = `${cleanBus}_${ts}`;
  const payload: Omit<RushDrivingAlert, 'id'> = {
    busId: input.busId,
    driverUid: input.driverUid || '',
    driverName: input.driverName || 'Driver',
    routeName: input.routeName || '',
    speedKmh: Math.min(150, Math.max(0, Math.round(input.speedKmh))),
    limitKmh: Math.min(200, Math.max(10, Math.round(input.limitKmh))),
    alertType: input.alertType || 'overspeed',
    lat: typeof input.lat === 'number' ? Number(input.lat.toFixed(6)) : null,
    lng: typeof input.lng === 'number' ? Number(input.lng.toFixed(6)) : null,
    timestamp: ts,
    status: 'unread',
  };
  await set(ref(db, `alerts/rushDriving/${alertId}`), payload);
  return alertId;
}

export function subscribeToRushDrivingAlerts(
  limitCount: number,
  onData: (alerts: RushDrivingAlert[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getFirebaseDb();
  const q = query(
    ref(db, 'alerts/rushDriving'),
    orderByChild('timestamp'),
    limitToLast(limitCount)
  );
  return onValue(
    q,
    (snap) => {
      const raw = snap.val() as Record<string, Omit<RushDrivingAlert, 'id'>> | null;
      if (!raw) {
        onData([]);
        return;
      }
      const list = Object.keys(raw)
        .map((id) => ({ ...raw[id], id }))
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function markRushDrivingAlertRead(alertId: string): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `alerts/rushDriving/${alertId}`), {
    status: 'read',
  });
}

export async function deleteRushDrivingAlert(alertId: string): Promise<void> {
  const db = getFirebaseDb();
  await remove(ref(db, `alerts/rushDriving/${alertId}`));
}

export async function clearAllRushDrivingAlerts(): Promise<void> {
  const db = getFirebaseDb();
  const rootRef = ref(db, 'alerts/rushDriving');
  try {
    await remove(rootRef);
  } catch (err) {
    // Fallback if parent node write rule is not yet deployed: delete all child alert nodes atomically.
    const snap = await get(rootRef);
    if (!snap.exists()) return;
    const val = snap.val() as Record<string, unknown>;
    const updates: Record<string, null> = {};
    for (const key of Object.keys(val)) {
      if (key) updates[key] = null;
    }
    if (Object.keys(updates).length > 0) {
      await update(rootRef, updates);
    } else {
      throw err;
    }
  }
}

export async function registerAdminPushToken(
  uid: string,
  deviceId: string,
  token: string,
  platform: string
): Promise<void> {
  if (!uid || !deviceId || !token) return;
  const db = getFirebaseDb();
  const safeDeviceId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'device';
  await set(ref(db, `adminTokens/${uid}/${safeDeviceId}`), {
    token,
    platform,
    updatedAt: Date.now(),
  });
}

export async function unregisterAdminPushToken(
  uid: string,
  deviceId: string
): Promise<void> {
  if (!uid || !deviceId) return;
  const db = getFirebaseDb();
  const safeDeviceId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'device';
  await remove(ref(db, `adminTokens/${uid}/${safeDeviceId}`));
}
