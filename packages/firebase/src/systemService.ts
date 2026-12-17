import { FRESHNESS_THRESHOLDS, SystemConfig } from '@jce/common-services';
import { get, onValue, ref, update } from 'firebase/database';
import { getFirebaseDb } from './client';

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  appName: 'JCE College Bus Tracker',
  version: '2.0.0',
  lastUpdated: Date.now(),
  maintenanceMode: false,
  allowGuestStudentTracking: false,
  announcement: '',
  feedbackFormUrl: '',
  adminContactEmail: 'transport@jce.ac.in',
  adminContactPhone: '',
  liveThresholdMs: FRESHNESS_THRESHOLDS.STATUS_LIVE_THRESHOLD_MS,
  staleThresholdMs: FRESHNESS_THRESHOLDS.STATUS_STALE_THRESHOLD_MS,
};

export async function fetchSystemConfigOnce(): Promise<SystemConfig> {
  try {
    const db = getFirebaseDb();
    const snap = await get(ref(db, 'system'));
    if (!snap.exists()) return DEFAULT_SYSTEM_CONFIG;
    return {
      ...DEFAULT_SYSTEM_CONFIG,
      ...(snap.val() as Partial<SystemConfig>),
    };
  } catch {
    return DEFAULT_SYSTEM_CONFIG;
  }
}

export async function updateSystemConfig(
  updates: Partial<SystemConfig>
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, 'system'), {
    appName: updates.appName || DEFAULT_SYSTEM_CONFIG.appName,
    version: updates.version || DEFAULT_SYSTEM_CONFIG.version,
    ...updates,
    lastUpdated: Date.now(),
  });
}

export function subscribeToSystemConfig(
  onData: (config: SystemConfig) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(
    ref(db, 'system'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SYSTEM_CONFIG);
        return;
      }
      onData({
        ...DEFAULT_SYSTEM_CONFIG,
        ...(snap.val() as Partial<SystemConfig>),
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeToConnectionState(
  onChange: (connected: boolean) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(ref(db, '.info/connected'), (snap) => {
    onChange(snap.val() === true);
  });
}
