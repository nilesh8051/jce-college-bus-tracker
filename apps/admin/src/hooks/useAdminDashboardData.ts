import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Vibration } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import {
  AdminProfile,
  AuditLogEntry,
  BusTelemetry,
  DailyBusAnalytics,
  DEFAULT_RUSH_DRIVING_SETTINGS,
  DriverProfile,
  FeedbackEntry,
  INITIAL_ROUTES,
  RouteDefinition,
  RushDrivingAlert,
  RushDrivingSettings,
  StudentProfile,
  SystemConfig,
  TripRecord,
} from '@jce/common-services';
import {
  appendAuditLog,
  buildDefaultBusMap,
  clearAllRushDrivingAlerts,
  DEFAULT_SYSTEM_CONFIG,
  fetchDailyAnalytics,
  fetchDailyAnalyticsRange,
  fetchTripsForBus,
  formatUtcDateKey,
  subscribeToAllDrivers,
  subscribeToAllFeedback,
  subscribeToAllStudents,
  subscribeToAuditLogs,
  subscribeToBuses,
  subscribeToConnectionState,
  subscribeToRoutes,
  subscribeToRushDrivingAlerts,
  subscribeToRushDrivingSettings,
  subscribeToSystemConfig,
} from '@jce/firebase';
import { getRecentIstDateKeys } from '../utils/analyticsReports';

export function useAdminDashboardData(admin: AdminProfile | null) {
  const [busMap, setBusMap] = useState<Record<string, BusTelemetry>>(buildDefaultBusMap);
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [routesMap, setRoutesMap] = useState<Record<string, RouteDefinition>>(INITIAL_ROUTES);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>([]);
  const [dailyAnalytics, setDailyAnalytics] = useState<DailyBusAnalytics[]>([]);
  const [weeklyAnalytics, setWeeklyAnalytics] = useState<DailyBusAnalytics[]>([]);
  const [recentTrips, setRecentTrips] = useState<TripRecord[]>([]);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [rushSettings, setRushSettings] = useState<RushDrivingSettings>(
    DEFAULT_RUSH_DRIVING_SETTINGS
  );
  const [rushAlerts, setRushAlerts] = useState<RushDrivingAlert[]>([]);
  const seenRushIdsRef = useRef<Set<string>>(new Set());
  const rushInitRef = useRef<boolean>(false);
  const [isConnected, setIsConnected] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [selectedTripBusId, setSelectedTripBusId] = useState('ALL');
  const [selectedDateKey, setSelectedDateKey] = useState(formatUtcDateKey());

  const refreshAnalyticsAndTrips = useCallback(
    async (dateKey: string = selectedDateKey, busFilter: string = selectedTripBusId) => {
      try {
        const recentKeys = getRecentIstDateKeys(7);
        const [daily, weekly] = await Promise.all([
          fetchDailyAnalytics(dateKey),
          fetchDailyAnalyticsRange(recentKeys),
        ]);
        setDailyAnalytics(daily);
        setWeeklyAnalytics(weekly);

        if (busFilter === 'ALL') {
          const allBusIds = Object.keys(busMap);
          const tripArrays = await Promise.all(
            allBusIds.slice(0, 12).map((id) => fetchTripsForBus(id, 10))
          );
          const combined = tripArrays
            .flat()
            .sort((a, b) => b.startTime - a.startTime);
          setRecentTrips(combined);
        } else {
          const busTrips = await fetchTripsForBus(busFilter, 25);
          setRecentTrips(busTrips);
        }
      } catch (err) {
        setError((err as Error)?.message || 'Failed to load analytics/trips.');
      }
    },
    [busMap, selectedDateKey, selectedTripBusId]
  );

  useEffect(() => {
    if (!admin) return;

    let netOnline = true;
    let fbOnline = false;
    const syncConn = () => setIsConnected(netOnline && fbOnline);

    const netUnsub = NetInfo.addEventListener((s) => {
      netOnline = Boolean(s.isConnected);
      syncConn();
    });
    const fbUnsub = subscribeToConnectionState((c) => {
      fbOnline = c;
      syncConn();
    });

    let activeUnsubs: Array<() => void> = [];

    const attachAll = () => {
      if (activeUnsubs.length > 0) return;
      activeUnsubs = [
        subscribeToBuses(
          (merged) => {
            setBusMap(merged);
            setLastSyncedAt(Date.now());
            setLoading(false);
          },
          (err) => {
            setError(err.message);
            setLoading(false);
          }
        ),
        subscribeToAllDrivers(setDrivers, (err) => setError(err.message)),
        subscribeToAllStudents(setStudents, (err) => setError(err.message)),
        subscribeToAllFeedback(setFeedbackList, (err) => setError(err.message)),
        subscribeToRoutes(setRoutesMap, (err) => setError(err.message)),
        subscribeToAuditLogs(40, setAuditLogs, (err) => setError(err.message)),
        subscribeToSystemConfig(setSystemConfig, (err) => setError(err.message)),
        subscribeToRushDrivingSettings(setRushSettings, (err) => setError(err.message)),
        subscribeToRushDrivingAlerts(
          50,
          (alerts) => {
            setRushAlerts(alerts);
            if (!rushInitRef.current) {
              alerts.forEach((a) => seenRushIdsRef.current.add(a.id));
              rushInitRef.current = true;
              return;
            }
            const freshUnread = alerts.filter(
              (a) => a.status === 'unread' && !seenRushIdsRef.current.has(a.id)
            );
            if (freshUnread.length > 0) {
              freshUnread.forEach((a) => seenRushIdsRef.current.add(a.id));
              Vibration.vibrate([0, 300, 140, 300]);
              const latest = freshUnread[0];
              Notifications.scheduleNotificationAsync({
                content: {
                  title: `Rush Driving Alert: ${latest.busId.replace('_', ' ')}`,
                  body: `${latest.driverName} reached ${latest.speedKmh} km/h (limit ${latest.limitKmh} km/h).`,
                  sound: true,
                },
                trigger:
                  Platform.OS === 'android'
                    ? { channelId: 'rush-driving-alerts' }
                    : null,
              }).catch(() => {});
            }
          },
          (err) => setError(err.message)
        ),
      ];
    };

    const detachAll = () => {
      activeUnsubs.forEach((fn) => fn());
      activeUnsubs = [];
    };

    attachAll();

    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        setNowMs(Date.now());
        attachAll();
      } else {
        detachAll();
      }
    });

    return () => {
      appSub.remove();
      netUnsub();
      fbUnsub();
      detachAll();
    };
  }, [admin]);

  useEffect(() => {
    if (!admin) return;
    refreshAnalyticsAndTrips(selectedDateKey, selectedTripBusId);
  }, [admin, selectedDateKey, selectedTripBusId]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const clearAllRushAlerts = useCallback(async () => {
    const previous = rushAlerts;
    setRushAlerts([]);
    seenRushIdsRef.current.clear();
    try {
      await clearAllRushDrivingAlerts();
    } catch (err) {
      setRushAlerts(previous);
      previous.forEach((a) => seenRushIdsRef.current.add(a.id));
      throw err;
    }
  }, [rushAlerts]);

  const logAction = useCallback(
    async (action: string, target: string, details?: string) => {
      if (!admin) return;
      await appendAuditLog({
        actorUid: admin.uid,
        actorEmail: admin.email,
        action,
        target,
        details,
      }).catch(() => {});
    },
    [admin]
  );

  return {
    buses: Object.values(busMap).sort((a, b) =>
      a.busId.localeCompare(b.busId, undefined, { numeric: true })
    ),
    busMap,
    drivers,
    students,
    routesMap,
    auditLogs,
    feedbackList,
    dailyAnalytics,
    weeklyAnalytics,
    recentTrips,
    systemConfig,
    setSystemConfig,
    rushSettings,
    setRushSettings,
    rushAlerts,
    isConnected,
    lastSyncedAt,
    loading,
    error,
    nowMs,
    selectedTripBusId,
    setSelectedTripBusId,
    selectedDateKey,
    setSelectedDateKey,
    refreshAnalyticsAndTrips,
    clearAllRushAlerts,
    logAction,
  };
}
