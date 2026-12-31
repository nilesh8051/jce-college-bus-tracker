import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { User } from 'firebase/auth';
import { AdminProfile, registerGa4EventHandler, trackAppEvent } from '@jce/common-services';
import {
  AdminVerificationResult,
  initFirebaseAuthForReactNative,
  registerAdminPushToken,
  subscribeToAuthState,
  unregisterAdminPushToken,
  verifyAdminAccess,
} from '@jce/firebase';
import {
  AppErrorBoundary,
  BrandedSplashOverlay,
  BrandHeader,
  ErrorBanner,
  JCE_COLORS,
  LoadingState,
  OfflineBanner,
} from '@jce/shared-ui';
import { useAdminDashboardData } from './hooks/useAdminDashboardData';
import { AdminAuthScreen } from './screens/AdminAuthScreen';
import { FleetMapScreen } from './screens/FleetMapScreen';
import { FleetRoutesScreen } from './screens/FleetRoutesScreen';
import { OverviewScreen } from './screens/OverviewScreen';
import { PeopleScreen } from './screens/PeopleScreen';
import { SystemLogsScreen } from './screens/SystemLogsScreen';

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
} catch {
  // Notification handler initialization is optional
}

type AdminTab = 'overview' | 'map' | 'fleet' | 'people' | 'system';
const ADMIN_DEVICE_ID_KEY = 'jce_admin_push_device_id_v1';
const ADMIN_MONITOR_STICKY_ID = 'jce-admin-fleet-monitor';

const AdminDashboardShell: React.FC<{ admin: AdminProfile }> = ({ admin }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [systemInitialSubTab, setSystemInitialSubTab] = useState<'analytics' | 'alerts' | 'config'>('analytics');
  const data = useAdminDashboardData(admin);
  const pendingApprovals =
    data.students.filter((s) => s.approvalStatus === 'pending').length +
    data.drivers.filter((d) => d.approvalStatus === 'pending').length;
  const unreadRushAlerts = data.rushAlerts.filter((a) => a.status === 'unread').length;
  const liveBusCount = data.buses.filter(
    (b) =>
      b.status === 'live' &&
      typeof b.timestamp === 'number' &&
      data.nowMs - b.timestamp <= (data.systemConfig.liveThresholdMs ?? 30000)
  ).length;
  const lastMonitorNotifKeyRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    let registeredDeviceId: string | null = null;

    (async () => {
      try {
        if (Platform.OS === 'web') return;
        let deviceId = await AsyncStorage.getItem(ADMIN_DEVICE_ID_KEY);
        if (!deviceId) {
          deviceId = `admin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          await AsyncStorage.setItem(ADMIN_DEVICE_ID_KEY, deviceId);
        }
        registeredDeviceId = deviceId;

        if (typeof Notifications?.getPermissionsAsync !== 'function') return;
        const perm = await Notifications.getPermissionsAsync();
        if (perm.status !== 'granted') {
          if (typeof Notifications?.requestPermissionsAsync !== 'function') return;
          const nextPerm = await Notifications.requestPermissionsAsync();
          if (nextPerm.status !== 'granted') return;
        }

        if (typeof Notifications?.getExpoPushTokenAsync !== 'function') return;

        let projectId: string | undefined;
        try {
          const Constants = require('expo-constants')?.default;
          projectId =
            Constants?.expoConfig?.extra?.eas?.projectId ||
            Constants?.easConfig?.projectId ||
            undefined;
        } catch {
          projectId = undefined;
        }

        const tokenRes = await Notifications.getExpoPushTokenAsync(
          projectId ? { projectId } : undefined
        );
        if (active && tokenRes?.data) {
          await registerAdminPushToken(admin.uid, deviceId, tokenRes.data, Platform.OS);
        }
      } catch {
        // Optional remote push token gracefully falls back to in-app RTDB notifications
      }
    })();

    return () => {
      active = false;
      if (registeredDeviceId) {
        try {
          Promise.resolve(unregisterAdminPushToken(admin.uid, registeredDeviceId)).catch(() => { });
        } catch {
          // Ignore cleanup errors
        }
      }
      try {
        if (typeof Notifications?.dismissNotificationAsync === 'function') {
          Promise.resolve(Notifications.dismissNotificationAsync(ADMIN_MONITOR_STICKY_ID)).catch(() => { });
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [admin.uid]);

  useEffect(() => {
    const key = `${liveBusCount}|${unreadRushAlerts}|${data.isConnected}`;
    if (lastMonitorNotifKeyRef.current === key) return;
    lastMonitorNotifKeyRef.current = key;

    const title =
      unreadRushAlerts > 0
        ? `Fleet Monitor • ${unreadRushAlerts} Safety Alert${unreadRushAlerts === 1 ? '' : 's'}`
        : 'JCE Fleet Monitor Active';
    const body = data.isConnected
      ? `${liveBusCount} live bus${liveBusCount === 1 ? '' : 'es'} • Monitoring fleet safety`
      : 'Offline — waiting for network connection';

    try {
      if (typeof Notifications?.scheduleNotificationAsync === 'function') {
        Promise.resolve(
          Notifications.scheduleNotificationAsync({
            identifier: ADMIN_MONITOR_STICKY_ID,
            content: {
              title,
              body,
              sticky: true,
              autoDismiss: false,
              sound: false,
            },
            trigger: Platform.OS === 'android' ? { channelId: 'admin-fleet-monitor' } : null,
          })
        ).catch(() => { });
      }
    } catch {
      // Ignore sticky monitor notification errors
    }
  }, [liveBusCount, unreadRushAlerts, data.isConnected]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeTab !== 'overview') {
        setActiveTab('overview');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab]);

  return (
    <View style={styles.appContainer}>
      <BrandHeader
        title="JCE FLEET ADMIN"
        subtitle="SUPER ADMIN CONTROL CENTER"
        isConnected={data.isConnected}
        lastSyncedAt={data.lastSyncedAt}
      />

      {data.systemConfig.maintenanceMode ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 6 }}>
          <ErrorBanner
            message="MAINTENANCE MODE ACTIVE — Student & Driver apps are currently locked."
            tone="warning"
          />
        </View>
      ) : null}

      {data.error ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 6 }}>
          <ErrorBanner message={data.error} tone="error" />
        </View>
      ) : null}

      <View style={styles.body}>
        {data.loading ? (
          <LoadingState message="Loading live fleet & records..." />
        ) : activeTab === 'overview' ? (
          <OverviewScreen
            buses={data.buses}
            drivers={data.drivers}
            students={data.students}
            feedbackList={data.feedbackList}
            rushAlerts={data.rushAlerts}
            dailyAnalytics={data.dailyAnalytics}
            selectedDateKey={data.selectedDateKey}
            systemConfig={data.systemConfig}
            nowMs={data.nowMs}
            onLogAction={data.logAction}
            onNavigateTab={setActiveTab}
            onOpenRushAlerts={() => {
              setSystemInitialSubTab('alerts');
              setActiveTab('system');
            }}
          />
        ) : activeTab === 'map' ? (
          <FleetMapScreen
            buses={data.buses}
            systemConfig={data.systemConfig}
            nowMs={data.nowMs}
          />
        ) : activeTab === 'fleet' ? (
          <FleetRoutesScreen
            buses={data.buses}
            drivers={data.drivers}
            routesMap={data.routesMap}
            onLogAction={data.logAction}
          />
        ) : activeTab === 'people' ? (
          <PeopleScreen
            adminUid={admin.uid}
            buses={data.buses}
            drivers={data.drivers}
            students={data.students}
            onLogAction={data.logAction}
          />
        ) : (
          <SystemLogsScreen
            adminUid={admin.uid}
            buses={data.buses}
            drivers={data.drivers}
            students={data.students}
            recentTrips={data.recentTrips}
            dailyAnalytics={data.dailyAnalytics}
            weeklyAnalytics={data.weeklyAnalytics}
            auditLogs={data.auditLogs}
            feedbackList={data.feedbackList}
            systemConfig={data.systemConfig}
            rushSettings={data.rushSettings}
            rushAlerts={data.rushAlerts}
            initialSubTab={systemInitialSubTab}
            selectedTripBusId={data.selectedTripBusId}
            onSelectTripBusId={data.setSelectedTripBusId}
            onRefreshTrips={() => data.refreshAnalyticsAndTrips()}
            onUpdateSystemLocal={data.setSystemConfig}
            onUpdateRushSettingsLocal={data.setRushSettings}
            onClearAllRushAlerts={data.clearAllRushAlerts}
            onLogAction={data.logAction}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        {(
          [
            { id: 'overview', label: 'HOME' },
            { id: 'map', label: 'MAP' },
            { id: 'fleet', label: 'FLEET' },
            {
              id: 'people',
              label: pendingApprovals > 0 ? `USERS (${pendingApprovals})` : 'USERS',
            },
            {
              id: 'system',
              label: unreadRushAlerts > 0 ? `ALERTS (${unreadRushAlerts})` : 'ANALYTICS',
            },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => setActiveTab(tab.id)}
              style={[styles.tabItem, active && styles.tabItemActive]}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [adminCheck, setAdminCheck] = useState<AdminVerificationResult | null>(
    null
  );
  const [isNetOnline, setIsNetOnline] = useState<boolean>(true);

  useEffect(() => {
    const netUnsub = NetInfo.addEventListener((state) => {
      setIsNetOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    });
    return () => netUnsub();
  }, []);

  useEffect(() => {
    try {
      Promise.resolve(SplashScreen.hideAsync()).catch(() => { });
    } catch {
      // Splash hide fallback
    }
    (async () => {
      try {
        if (typeof Notifications?.requestPermissionsAsync === 'function') {
          await Notifications.requestPermissionsAsync();
        }
      } catch {
        // Permission request optional
      }
      if (Platform.OS === 'android' && typeof Notifications?.setNotificationChannelAsync === 'function') {
        try {
          await Notifications.setNotificationChannelAsync('rush-driving-alerts', {
            name: 'Rush Driving Safety Alerts',
            importance: Notifications.AndroidImportance.MAX,
            sound: 'default',
            enableVibrate: true,
            vibrationPattern: [0, 300, 140, 300],
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          });
        } catch {
          // Channel registration optional
        }
        try {
          await Notifications.setNotificationChannelAsync('admin-fleet-monitor', {
            name: 'Fleet Monitor Status',
            importance: Notifications.AndroidImportance.LOW,
            sound: null,
            enableVibrate: false,
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          });
        } catch {
          // Channel registration optional
        }
      }
    })();

    try {
      initFirebaseAuthForReactNative(AsyncStorage);
    } catch {
      // Handled by subscribeToAuthState error path
    }
    try {
      const { getAnalytics, logEvent } = require('@react-native-firebase/analytics');
      const analyticsInstance = getAnalytics();
      registerGa4EventHandler((eventName, params) => {
        Promise.resolve(logEvent(analyticsInstance, eventName, params)).catch(() => { });
      });
    } catch {
      // Optional native GA4 falls back cleanly to Umami when google-services.json is absent
    }
    try {
      trackAppEvent('admin', 'app_opened', '/app');
    } catch {
      // Analytics non-fatal
    }

    try {
      const unsub = subscribeToAuthState(async (currentUser) => {
        try {
          setUser(currentUser);
          if (currentUser) {
            const res = await verifyAdminAccess(currentUser.uid);
            setAdminCheck(res);
          } else {
            setAdminCheck(null);
          }
        } catch {
          setAdminCheck(null);
        } finally {
          setAuthReady(true);
        }
      });
      return unsub;
    } catch {
      setAuthReady(true);
      return undefined;
    }
  }, []);

  return (
    <AppErrorBoundary appName="JCE Fleet Admin">
      <SafeAreaProvider>
        <SafeAreaView style={styles.safeRoot} edges={['top', 'bottom']}>
          <StatusBar style="dark" />
          <OfflineBanner visible={!isNetOnline} />

          {!authReady ? (
            <LoadingState message="Verifying Super Admin authorization..." />
          ) : !user ? (
            <AdminAuthScreen />
          ) : !adminCheck?.isAuthorized || !adminCheck.profile ? (
            <AdminAuthScreen
              unauthorizedMessage={
                adminCheck?.errorMessage || 'Unauthorized account.'
              }
              signedInUid={user.uid}
              signedInEmail={user.email}
            />
          ) : (
            <AdminDashboardShell admin={adminCheck.profile} />
          )}

          {showSplash ? (
            <BrandedSplashOverlay
              subtitle="SUPER ADMIN • CONTROL CENTER"
              onFinish={() => setShowSplash(false)}
            />
          ) : null}
        </SafeAreaView>
      </SafeAreaProvider>
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: JCE_COLORS.white,
  },
  appContainer: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: JCE_COLORS.white,
    borderTopWidth: 1,
    borderTopColor: JCE_COLORS.borderLight,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  tabItem: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  tabItemActive: {
    backgroundColor: JCE_COLORS.navy,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: JCE_COLORS.textMuted,
  },
  tabLabelActive: {
    color: JCE_COLORS.gold,
  },
});
