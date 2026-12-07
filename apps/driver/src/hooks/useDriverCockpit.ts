import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import {
  completeTripRecord,
  markBusOffline,
  startTripRecord,
  subscribeToConnectionState,
} from '@jce/firebase';
import {
  createInitialTelemetrySnapshot,
  DriverSessionState,
  DriverTelemetrySnapshot,
  flushQueuedPoints,
} from '../services/gpsEngine';
import {
  driverOfflineQueue,
  firebaseTransportAdapter,
  loadDriverSession,
  loadTelemetrySnapshot,
  saveDriverSession,
  saveTelemetrySnapshot,
} from '../services/sessionStorage';
import {
  DRIVER_BACKGROUND_LOCATION_TASK,
  enqueueDriverLocations,
  subscribeTelemetrySnapshotChanges,
} from '../tasks/backgroundLocationTask';

export interface PermissionSummary {
  foreground: 'granted' | 'denied' | 'undetermined';
  background: 'granted' | 'denied' | 'undetermined';
  notifications: 'granted' | 'denied' | 'undetermined';
}

export function useDriverCockpit(driver: {
  uid: string | null;
  email: string | null;
  busId: string | null;
  route: string | null;
  isRegistered: boolean;
}) {
  const [isTracking, setIsTracking] = useState(false);
  const [indoorTestMode, setIndoorTestMode] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState(false);
  const [snapshot, setSnapshot] = useState<DriverTelemetrySnapshot>(
    createInitialTelemetrySnapshot
  );
  const [session, setSession] = useState<DriverSessionState | null>(null);
  const [permissions, setPermissions] = useState<PermissionSummary>({
    foreground: 'undetermined',
    background: 'undetermined',
    notifications: 'undetermined',
  });
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const refreshPermissions = useCallback(async () => {
    const [fg, bg, notif] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
      Notifications.getPermissionsAsync(),
    ]);
    const summary: PermissionSummary = {
      foreground:
        fg.status === 'granted'
          ? 'granted'
          : fg.status === 'denied'
          ? 'denied'
          : 'undetermined',
      background:
        bg.status === 'granted'
          ? 'granted'
          : bg.status === 'denied'
          ? 'denied'
          : 'undetermined',
      notifications:
        notif.status === 'granted'
          ? 'granted'
          : notif.status === 'denied'
          ? 'denied'
          : 'undetermined',
    };
    setPermissions(summary);
    return summary;
  }, []);

  const syncTelemetryFromStorage = useCallback(async () => {
    const [storedSnap, qCount] = await Promise.all([
      loadTelemetrySnapshot(),
      driverOfflineQueue.count(),
    ]);
    setSnapshot({ ...storedSnap, queuedCount: qCount });
  }, []);

  // Restore any active foreground service session on app reopen
  useEffect(() => {
    let mounted = true;
    (async () => {
      await refreshPermissions();
      const [savedSession, started] = await Promise.all([
        loadDriverSession(),
        Location.hasStartedLocationUpdatesAsync(
          DRIVER_BACKGROUND_LOCATION_TASK
        ).catch(() => false),
      ]);

      if (!mounted) return;
      if (savedSession && savedSession.isTracking && started) {
        setSession(savedSession);
        setIsTracking(true);
        setIndoorTestMode(savedSession.indoorTestMode);
      }
      await syncTelemetryFromStorage();
    })();

    const unsubSnap = subscribeTelemetrySnapshotChanges(() => {
      syncTelemetryFromStorage();
    });

    return () => {
      mounted = false;
      unsubSnap();
    };
  }, [refreshPermissions, syncTelemetryFromStorage]);

  const flushOfflineNow = useCallback(async () => {
    const activeSession = session || (await loadDriverSession());
    if (!activeSession) return;
    const count = await driverOfflineQueue.count();
    if (count === 0) return;

    try {
      const summary = await flushQueuedPoints({
        queue: driverOfflineQueue,
        transport: firebaseTransportAdapter,
        session: activeSession,
      });
      const current = await loadTelemetrySnapshot();
      const updated: DriverTelemetrySnapshot = {
        ...current,
        queuedCount: 0,
        transmitCount: current.transmitCount + summary.flushedCount,
        totalTripDistanceKm: Number(
          (current.totalTripDistanceKm + summary.distanceKmAdded).toFixed(3)
        ),
        transmissionState: 'TRANSMITTING',
        lastError: null,
      };
      await saveTelemetrySnapshot(updated);
      setSnapshot(updated);
    } catch (err) {
      setStatusError(
        (err as Error)?.message || 'Waiting for stable network to sync queued points.'
      );
    }
  }, [session]);

  // Network + Firebase connection listeners + auto-flush on reconnect
  useEffect(() => {
    const netUnsub = NetInfo.addEventListener((state) => {
      const online = Boolean(
        state.isConnected && state.isInternetReachable !== false
      );
      setIsOnline(online);
      if (online) {
        flushOfflineNow();
      }
    });

    const fbUnsub = subscribeToConnectionState((connected) => {
      setIsFirebaseConnected(connected);
      if (connected) {
        flushOfflineNow();
      }
    });

    return () => {
      netUnsub();
      fbUnsub();
    };
  }, [flushOfflineNow]);

  // 1-second UI relative time & trip duration ticker (display only — never used for GPS!)
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Dual-lock high-frequency foreground watch + 3s safety pulse while tracking in foreground
  const lastFixTimeRef = useRef(0);
  useEffect(() => {
    lastFixTimeRef.current = snapshot.lastFixTime;
  }, [snapshot.lastFixTime]);

  useEffect(() => {
    if (!isTracking) return;

    let fgSub: Location.LocationSubscription | null = null;
    let pulseId: ReturnType<typeof setInterval> | null = null;
    let active = true;

    const startForegroundWatch = async () => {
      if (fgSub || !active) return;
      try {
        fgSub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 3000,
            distanceInterval: 0,
            mayShowUserSettingsDialog: true,
          },
          (loc) => {
            lastFixTimeRef.current = Date.now();
            enqueueDriverLocations([loc]);
          }
        );
      } catch {
        // Background TaskManager continues running even if watch fails
      }
    };

    const stopForegroundWatch = () => {
      if (fgSub) {
        fgSub.remove();
        fgSub = null;
      }
    };

    startForegroundWatch();

    pulseId = setInterval(async () => {
      if (!active || AppState.currentState !== 'active') return;
      if (Date.now() - lastFixTimeRef.current < 3500) return;
      try {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
        });
        lastFixTimeRef.current = Date.now();
        await enqueueDriverLocations([loc]);
      } catch {
        // Ignore transient timeout when GNSS signal is searching
      }
    }, 3200);

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        startForegroundWatch();
      } else {
        stopForegroundWatch();
      }
    });

    return () => {
      active = false;
      appSub.remove();
      stopForegroundWatch();
      if (pulseId) clearInterval(pulseId);
    };
  }, [isTracking]);

  const ensurePermissions = useCallback(async (): Promise<boolean> => {
    const notifRes = await Notifications.requestPermissionsAsync();
    const fgRes = await Location.requestForegroundPermissionsAsync();
    if (fgRes.status !== 'granted') {
      setStatusError(
        'Foreground location permission is required to start GPS tracking.'
      );
      await refreshPermissions();
      return false;
    }

    const bgRes = await Location.requestBackgroundPermissionsAsync();
    await refreshPermissions();

    if (bgRes.status !== 'granted') {
      Alert.alert(
        'Allow All The Time Required',
        'To keep broadcasting bus GPS when your phone screen is locked, please select "Allow all the time" for Location in Settings.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return false;
    }

    if (notifRes.status !== 'granted') {
      setStatusError(
        'Notification permission is recommended so Android shows the active foreground GPS service badge.'
      );
    }

    return true;
  }, [refreshPermissions]);

  const startTracking = useCallback(async () => {
    if (!driver.isRegistered || !driver.busId || !driver.uid) {
      setStatusError('Driver is not registered to a bus in Firebase /drivers.');
      return;
    }

    setBusy(true);
    setStatusError(null);

    try {
      const ok = await ensurePermissions();
      if (!ok) {
        setBusy(false);
        return;
      }

      const trip = await startTripRecord({
        busId: driver.busId,
        driverUid: driver.uid,
        driverEmail: driver.email || '',
        routeName: driver.route || '',
      }).catch(() => null);

      const newSession: DriverSessionState = {
        isTracking: true,
        tripId: trip?.tripId || `offline_trip_${Date.now()}`,
        tripStartTime: trip?.startTime || Date.now(),
        busId: driver.busId,
        routeName: driver.route || 'Assigned Route',
        driverUid: driver.uid,
        driverEmail: driver.email || '',
        indoorTestMode,
      };

      const freshSnap = createInitialTelemetrySnapshot();
      freshSnap.transmissionState = 'READY';

      await saveDriverSession(newSession);
      await saveTelemetrySnapshot(freshSnap);
      setSession(newSession);
      setSnapshot(freshSnap);

      await Location.startLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 3000,
        distanceInterval: 0,
        deferredUpdatesInterval: 0,
        deferredUpdatesDistance: 0,
        mayShowUserSettingsDialog: true,
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: `JCE Driver • ${driver.busId.replace('_', ' ')} LIVE`,
          notificationBody: `Broadcasting ${driver.route || 'route'} GPS every 3s (lock-screen safe)`,
          notificationColor: '#F5A900',
          killServiceOnDestroy: false,
        },
      });

      await activateKeepAwakeAsync('jce-driver-cockpit').catch(() => {});
      setIsTracking(true);
    } catch (err) {
      setStatusError(
        (err as Error)?.message || 'Failed to start native background GPS service.'
      );
    } finally {
      setBusy(false);
    }
  }, [driver, ensurePermissions, indoorTestMode]);

  const stopTracking = useCallback(async () => {
    setBusy(true);
    try {
      const running = await Location.hasStartedLocationUpdatesAsync(
        DRIVER_BACKGROUND_LOCATION_TASK
      ).catch(() => false);
      if (running) {
        await Location.stopLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK);
      }

      deactivateKeepAwake('jce-driver-cockpit');

      // Flush any offline points before finalizing trip
      await flushOfflineNow();

      const activeSession = session || (await loadDriverSession());
      const latestSnap = await loadTelemetrySnapshot();

      if (activeSession?.busId) {
        await markBusOffline(activeSession.busId).catch(() => {});
        if (
          activeSession.tripId &&
          !activeSession.tripId.startsWith('offline_trip_')
        ) {
          await completeTripRecord({
            busId: activeSession.busId,
            tripId: activeSession.tripId,
            startTime: activeSession.tripStartTime,
            distanceKm: latestSnap.totalTripDistanceKm,
            maxSpeedKmh: latestSnap.maxTripSpeedKmh,
          }).catch(() => {});
        }
      }

      await saveDriverSession(null);
      const stoppedSnap: DriverTelemetrySnapshot = {
        ...latestSnap,
        transmissionState: 'STOPPED',
      };
      await saveTelemetrySnapshot(stoppedSnap);
      setSnapshot(stoppedSnap);
      setSession(null);
      setIsTracking(false);
    } finally {
      setBusy(false);
    }
  }, [flushOfflineNow, session]);

  const toggleIndoorTestMode = useCallback(async () => {
    const next = !indoorTestMode;
    setIndoorTestMode(next);
    if (session) {
      const updated = { ...session, indoorTestMode: next };
      setSession(updated);
      await saveDriverSession(updated);
    }
  }, [indoorTestMode, session]);

  return {
    isTracking,
    indoorTestMode,
    isOnline,
    isFirebaseConnected,
    snapshot,
    session,
    permissions,
    statusError,
    busy,
    nowMs,
    startTracking,
    stopTracking,
    toggleIndoorTestMode,
    flushOfflineNow,
    refreshPermissions,
  };
}
