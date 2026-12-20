import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import {
  BusFreshnessStatus,
  BusTelemetry,
  Coordinates,
  formatDistance,
  getCalculatedBusStatus,
  INITIAL_ROUTES,
  RouteDefinition,
  SystemConfig,
} from '@jce/common-services';
import {
  buildDefaultBusMap,
  DEFAULT_SYSTEM_CONFIG,
  subscribeToBuses,
  subscribeToConnectionState,
  subscribeToRoutes,
  subscribeToSystemConfig,
} from '@jce/firebase';
import {
  shouldTriggerBusLiveAlert,
  shouldTriggerProximityAlert,
} from '../utils/studentAlerts';

const ROUTES_CACHE_KEY = 'jce_student_routes_cache_v1';

export interface AlertPreferences {
  enabled: boolean;
  busId: string;
  radiusMeters: number;
}

export function useStudentTransitData(
  studentCoords: Coordinates | null,
  alertPrefs: AlertPreferences
) {
  const [busMap, setBusMap] = useState<Record<string, BusTelemetry>>(buildDefaultBusMap);
  const [routesMap, setRoutesMap] = useState<Record<string, RouteDefinition>>(INITIAL_ROUTES);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState<boolean>(true);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [listenerVersion, setListenerVersion] = useState(0);

  const prevStatusRef = useRef<Record<string, BusFreshnessStatus>>({});
  const notifiedLiveRef = useRef<Record<string, boolean>>({});
  const notifiedNearbyRef = useRef<Record<string, boolean>>({});
  const lastNearbyNotifiedAtRef = useRef<Record<string, number>>({});

  // Load cached routes initially so cold-start feels instant before live onValue arrives
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(ROUTES_CACHE_KEY)
      .then((cached) => {
        if (cached && active) {
          const parsed = JSON.parse(cached) as Record<string, RouteDefinition>;
          if (parsed && Object.keys(parsed).length > 0) {
            setRoutesMap(parsed);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  // Network & Firebase .info/connected listeners
  useEffect(() => {
    const netUnsub = NetInfo.addEventListener((state) => {
      setIsNetworkOnline(Boolean(state.isConnected));
    });
    const fbUnsub = subscribeToConnectionState((connected) => {
      setIsFirebaseConnected(connected);
    });
    return () => {
      netUnsub();
      fbUnsub();
    };
  }, []);

  // Attach real-time /buses, /routes & /system listeners while app is in foreground
  useEffect(() => {
    let unsubBuses: (() => void) | null = null;
    let unsubRoutes: (() => void) | null = null;
    let unsubSystem: (() => void) | null = null;

    const attach = () => {
      if (!unsubBuses) {
        unsubBuses = subscribeToBuses(
          (merged) => {
            setBusMap(merged);
            setIsLoading(false);
            setErrorMessage(null);
            setLastSyncedAt(Date.now());
          },
          (err) => {
            setIsLoading(false);
            setErrorMessage(err.message || 'Unable to sync live buses from Firebase.');
          }
        );
      }
      if (!unsubRoutes) {
        unsubRoutes = subscribeToRoutes((freshRoutes) => {
          setRoutesMap(freshRoutes);
          setLastSyncedAt(Date.now());
          AsyncStorage.setItem(ROUTES_CACHE_KEY, JSON.stringify(freshRoutes)).catch(() => {});
        });
      }
      if (!unsubSystem) {
        unsubSystem = subscribeToSystemConfig((cfg) => {
          setSystemConfig(cfg);
          setLastSyncedAt(Date.now());
        });
      }
    };

    const detach = () => {
      if (unsubBuses) {
        unsubBuses();
        unsubBuses = null;
      }
      if (unsubRoutes) {
        unsubRoutes();
        unsubRoutes = null;
      }
      if (unsubSystem) {
        unsubSystem();
        unsubSystem = null;
      }
    };

    attach();

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setNowMs(Date.now());
        attach();
      } else {
        detach();
      }
    });

    return () => {
      appSub.remove();
      detach();
    };
  }, [listenerVersion]);

  // 1-second freshness ticker for LIVE -> DELAYED -> OFFLINE transitions
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Evaluate local notifications when preferred bus starts or approaches student
  useEffect(() => {
    if (!alertPrefs.enabled || !alertPrefs.busId) return;
    const bus = busMap[alertPrefs.busId];
    if (!bus) return;

    const nextStatus = getCalculatedBusStatus(
      bus,
      nowMs,
      systemConfig.liveThresholdMs,
      systemConfig.staleThresholdMs
    );
    const prevStatus = prevStatusRef.current[alertPrefs.busId];
    prevStatusRef.current[alertPrefs.busId] = nextStatus;

    if (nextStatus === 'offline') {
      notifiedLiveRef.current[alertPrefs.busId] = false;
      notifiedNearbyRef.current[alertPrefs.busId] = false;
      return;
    }

    if (
      shouldTriggerBusLiveAlert(
        prevStatus,
        nextStatus,
        Boolean(notifiedLiveRef.current[alertPrefs.busId])
      )
    ) {
      notifiedLiveRef.current[alertPrefs.busId] = true;
      Notifications.scheduleNotificationAsync({
        content: {
          title: `${bus.name || bus.busId} is LIVE`,
          body: `${bus.route || 'Your bus'} has started its trip.`,
        },
        trigger: null,
      }).catch(() => {});
    }

    const prox = shouldTriggerProximityAlert({
      studentCoords,
      bus,
      busStatus: nextStatus,
      radiusMeters: alertPrefs.radiusMeters,
      alreadyNotifiedNearby: Boolean(notifiedNearbyRef.current[alertPrefs.busId]),
      lastNotifiedAt: lastNearbyNotifiedAtRef.current[alertPrefs.busId] || null,
      nowMs,
    });

    if (!prox.insideRadius && alertPrefs.radiusMeters > 0) {
      // Allow a fresh alert if the bus moves away and approaches again later
      notifiedNearbyRef.current[alertPrefs.busId] = false;
    }

    if (prox.trigger && prox.distanceMeters !== null) {
      notifiedNearbyRef.current[alertPrefs.busId] = true;
      lastNearbyNotifiedAtRef.current[alertPrefs.busId] = nowMs;
      Notifications.scheduleNotificationAsync({
        content: {
          title: `${bus.name || bus.busId} is Approaching!`,
          body: `${bus.name || bus.busId} (${bus.route || 'your route'}) is ${formatDistance(prox.distanceMeters)} away.`,
        },
        trigger: null,
      }).catch(() => {});
    }
  }, [busMap, nowMs, studentCoords, alertPrefs, systemConfig]);

  const retryConnection = useCallback(() => {
    setIsLoading(true);
    setErrorMessage(null);
    setListenerVersion((v) => v + 1);
  }, []);

  return {
    busMap,
    buses: Object.values(busMap),
    routesMap,
    systemConfig,
    isConnected: isNetworkOnline && isFirebaseConnected,
    isLoading,
    errorMessage,
    lastSyncedAt,
    nowMs,
    retryConnection,
  };
}
