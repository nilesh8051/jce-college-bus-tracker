import React, { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { User } from 'firebase/auth';
import { registerGa4EventHandler, StudentProfile, trackAppEvent } from '@jce/common-services';
import {
  fetchStudentProfile,
  initFirebaseAuthForReactNative,
  signOutUser,
  subscribeToAuthState,
  subscribeToStudentProfile,
} from '@jce/firebase';
import {
  AppErrorBoundary,
  BrandedSplashOverlay,
  BrandHeader,
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
  LoadingState,
  OfflineBanner,
} from '@jce/shared-ui';
import { StudentAuthScreen } from './components/StudentAuthScreen';
import { useStudentLocation } from './hooks/useStudentLocation';
import {
  AlertPreferences,
  useStudentTransitData,
} from './hooks/useStudentTransitData';
import { BusesDirectoryScreen } from './screens/BusesDirectoryScreen';
import { LiveMapScreen } from './screens/LiveMapScreen';
import { ProfileAlertsScreen } from './screens/ProfileAlertsScreen';
import { RoutesDirectoryScreen } from './screens/RoutesDirectoryScreen';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type StudentTab = 'map' | 'buses' | 'routes' | 'profile';
const PROFILE_CACHE_PREFIX = 'jce_student_profile_cache_v1_';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [activeTab, setActiveTab] = useState<StudentTab>('map');
  const [selectedBusId, setSelectedBusId] = useState('BUS_01');
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>({
    enabled: false,
    busId: 'BUS_01',
    radiusMeters: 1000,
  });
  const [isNetOnline, setIsNetOnline] = useState<boolean>(true);
  const lastStickyKeyRef = React.useRef<string>('');

  useEffect(() => {
    const netUnsub = NetInfo.addEventListener((state) => {
      setIsNetOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    });
    return () => netUnsub();
  }, []);

  useEffect(() => {
    const setupChannels = async () => {
      try {
        const NotificationsModule = await import('expo-notifications');
        const perm = await NotificationsModule.getPermissionsAsync();
        if (perm.status === 'undetermined') {
          await NotificationsModule.requestPermissionsAsync();
        }
        const { Platform } = await import('react-native');
        if (Platform.OS === 'android') {
          await NotificationsModule.setNotificationChannelAsync('student-bus-tracking', {
            name: 'Live Bus Tracking',
            importance: NotificationsModule.AndroidImportance.LOW,
            sound: null,
            enableVibrate: false,
            lockscreenVisibility: NotificationsModule.AndroidNotificationVisibility.PUBLIC,
          });
        }
      } catch {
        // Notification setup is optional
      }
    };
    setupChannels();
  }, []);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    initFirebaseAuthForReactNative(AsyncStorage);
    try {
      const { getAnalytics, logEvent } = require('@react-native-firebase/analytics');
      const analyticsInstance = getAnalytics();
      registerGa4EventHandler((eventName, params) => {
        Promise.resolve(logEvent(analyticsInstance, eventName, params)).catch(() => {});
      });
    } catch {
      // Optional native GA4 falls back cleanly to Umami when google-services.json is absent
    }
    trackAppEvent('student', 'app_opened', '/app');

    let unsubProfile: (() => void) | null = null;
    const unsubAuth = subscribeToAuthState((user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setAuthUser(user);
      if (user) {
        const cacheKey = `${PROFILE_CACHE_PREFIX}${user.uid}`;
        // Pre-load local cached profile/settings for offline resilience before live onValue sync
        AsyncStorage.getItem(cacheKey)
          .then((raw) => {
            if (!raw) return;
            const cached = JSON.parse(raw) as StudentProfile;
            setStudentProfile((prev) => prev || cached);
            if (cached?.preferredBusId) setSelectedBusId(cached.preferredBusId);
            setAlertPrefs((prev) => ({
              enabled:
                typeof cached.alertEnabled === 'boolean'
                  ? cached.alertEnabled
                  : prev.enabled,
              busId: cached.preferredBusId || prev.busId || 'BUS_01',
              radiusMeters: cached.alertRadiusMeters || prev.radiusMeters || 1000,
            }));
          })
          .catch(() => {});

        unsubProfile = subscribeToStudentProfile(
          user.uid,
          (profile) => {
            setStudentProfile(profile);
            if (profile) {
              AsyncStorage.setItem(cacheKey, JSON.stringify(profile)).catch(() => {});
              if (profile.preferredBusId) {
                setSelectedBusId(profile.preferredBusId);
              }
              setAlertPrefs({
                enabled: Boolean(profile.alertEnabled),
                busId: profile.preferredBusId || 'BUS_01',
                radiusMeters: profile.alertRadiusMeters || 1000,
              });
            }
            setAuthReady(true);
          },
          () => {
            setAuthReady(true);
          }
        );
      } else {
        setStudentProfile(null);
        setSelectedBusId('BUS_01');
        setAlertPrefs({ enabled: false, busId: 'BUS_01', radiusMeters: 1000 });
        setAuthReady(true);
      }
    });

    return () => {
      if (unsubProfile) unsubProfile();
      unsubAuth();
    };
  }, []);

  const studentLoc = useStudentLocation(
    Boolean(
      authUser &&
        studentProfile?.approvalStatus !== 'pending' &&
        studentProfile?.approvalStatus !== 'rejected' &&
        studentProfile?.active !== false
    )
  );
  const transit = useStudentTransitData(studentLoc.coords, alertPrefs);
  const canAccessTracker = Boolean(authUser);
  const isMaintenance = Boolean(transit.systemConfig.maintenanceMode);
  const isPendingApproval = Boolean(
    authUser && studentProfile && studentProfile.approvalStatus === 'pending'
  );
  const isRejected = Boolean(
    authUser && studentProfile && studentProfile.approvalStatus === 'rejected'
  );
  const isSuspended = Boolean(
    authUser &&
      studentProfile &&
      studentProfile.approvalStatus !== 'pending' &&
      studentProfile.approvalStatus !== 'rejected' &&
      studentProfile.active === false
  );

  const handleRefreshApproval = async () => {
    if (!authUser) return;
    setCheckingApproval(true);
    try {
      const fresh = await fetchStudentProfile(authUser.uid);
      setStudentProfile(fresh);
    } finally {
      setCheckingApproval(false);
    }
  };

  const handleSelectBus = (busId: string) => {
    setSelectedBusId(busId);
    trackAppEvent('student', 'bus_selected', '/map', { busId });
  };

  const handleSelectBusAndOpenMap = (busId: string) => {
    handleSelectBus(busId);
    setActiveTab('map');
  };

  useEffect(() => {
    const STICKY_ID = 'jce-student-active-tracking';
    const isActive = Boolean(
      authUser &&
        studentProfile &&
        studentProfile.approvalStatus !== 'pending' &&
        studentProfile.approvalStatus !== 'rejected' &&
        studentProfile.active !== false &&
        !isMaintenance &&
        selectedBusId
    );

    if (!isActive) {
      if (lastStickyKeyRef.current !== '') {
        lastStickyKeyRef.current = '';
        import('expo-notifications')
          .then((N) => N.dismissNotificationAsync(STICKY_ID))
          .catch(() => {});
      }
      return;
    }

    const activeBus = transit.busMap[selectedBusId];
    if (!activeBus) return;

    const liveMs = transit.systemConfig.liveThresholdMs ?? 30000;
    const staleMs = transit.systemConfig.staleThresholdMs ?? 120000;
    const status =
      activeBus.status === 'live' &&
      typeof activeBus.timestamp === 'number' &&
      transit.nowMs - activeBus.timestamp <= liveMs
        ? 'Live'
        : activeBus.status === 'live' &&
            typeof activeBus.timestamp === 'number' &&
            transit.nowMs - activeBus.timestamp <= staleMs
          ? 'Signal Delayed'
          : 'Offline';

    const busLabel = activeBus.name || selectedBusId.replace('_', ' ');
    const routeLabel = activeBus.route || 'Campus Route';
    const nextKey = `${selectedBusId}|${status}|${routeLabel}`;
    if (lastStickyKeyRef.current === nextKey) return;
    lastStickyKeyRef.current = nextKey;

    (async () => {
      try {
        const N = await import('expo-notifications');
        const { Platform } = await import('react-native');
        await N.scheduleNotificationAsync({
          identifier: STICKY_ID,
          content: {
            title: `Tracking ${busLabel} — ${status}`,
            body: routeLabel,
            sticky: true,
            autoDismiss: false,
            sound: false,
          },
          trigger: Platform.OS === 'android' ? { channelId: 'student-bus-tracking' } : null,
        });
      } catch {
        // Ignore on devices blocking notifications
      }
    })();
  }, [
    authUser,
    studentProfile,
    isMaintenance,
    selectedBusId,
    transit.busMap,
    transit.nowMs,
    transit.systemConfig.liveThresholdMs,
    transit.systemConfig.staleThresholdMs,
  ]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeTab !== 'map') {
        setActiveTab('map');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab]);

  return (
    <AppErrorBoundary appName="JCE Bus Tracker">
      <SafeAreaProvider>
      <SafeAreaView style={styles.safeRoot} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <OfflineBanner visible={!isNetOnline} />

        {!authReady ? (
          <LoadingState message="Connecting to JCE Transit..." />
        ) : isMaintenance ? (
          <View style={styles.lockScreen}>
            <View style={styles.lockCard}>
              <Text style={styles.lockBadge}>SCHEDULED MAINTENANCE</Text>
              <Text style={styles.lockTitle}>
                JCE Bus Tracker Under Maintenance
              </Text>
              <Text style={styles.lockBody}>
                Live bus tracking is temporarily paused by JCE Transport
                Administration. Access will resume automatically once
                maintenance is complete.
              </Text>
              {transit.systemConfig.announcement ? (
                <ErrorBanner
                  message={transit.systemConfig.announcement}
                  tone="warning"
                />
              ) : null}
            </View>
          </View>
        ) : isPendingApproval ? (
          <View style={styles.lockScreen}>
            <View style={styles.lockCard}>
              <Text style={styles.lockBadge}>PENDING ADMIN APPROVAL</Text>
              <Text style={styles.lockTitle}>
                Registration Request Submitted
              </Text>
              <Text style={styles.lockBody}>
                Your JCE Student account is waiting for verification by the
                Fleet Administrator. Access unlocks automatically once approved.
              </Text>
              <View style={styles.detailSummaryBox}>
                <Text style={styles.detailLine}>
                  Name: {studentProfile?.name}
                </Text>
                <Text style={styles.detailLine}>
                  USN: {studentProfile?.usn || '--'} • Branch:{' '}
                  {studentProfile?.branch || '--'}
                </Text>
                <Text style={styles.detailLine}>
                  Mobile: {studentProfile?.phone || '--'}
                </Text>
                <Text style={styles.detailLine}>
                  Preferred Bus: {studentProfile?.preferredBusId || 'BUS_01'}
                </Text>
                <Text style={styles.detailLine}>
                  Email: {studentProfile?.email || authUser?.email}
                </Text>
                {studentProfile?.createdAt ? (
                  <Text style={styles.detailLine}>
                    Registered On:{' '}
                    {new Date(studentProfile.createdAt).toLocaleString()}
                  </Text>
                ) : null}
              </View>
              {transit.systemConfig.adminContactEmail ||
              transit.systemConfig.adminContactPhone ? (
                <View style={styles.detailSummaryBox}>
                  <Text style={styles.detailLine}>
                    Admin Contact:{' '}
                    {[
                      transit.systemConfig.adminContactEmail,
                      transit.systemConfig.adminContactPhone,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </Text>
                </View>
              ) : null}
              <JceButton
                title="Refresh Approval Status"
                onPress={handleRefreshApproval}
                loading={checkingApproval}
                variant="primary"
              />
              <JceButton
                title="Sign Out"
                onPress={() => signOutUser()}
                variant="outline"
              />
            </View>
          </View>
        ) : isRejected ? (
          <View style={styles.lockScreen}>
            <View style={styles.lockCard}>
              <Text style={[styles.lockBadge, styles.lockBadgeDanger]}>
                REGISTRATION DECLINED
              </Text>
              <Text style={styles.lockTitle}>Account Not Authorized</Text>
              <Text style={styles.lockBody}>
                {studentProfile?.rejectionReason ||
                  'Your student registration could not be verified as an authorized JCE student. Please contact JCE Transport Office.'}
              </Text>
              <JceButton
                title="Sign Out"
                onPress={() => signOutUser()}
                variant="danger"
              />
            </View>
          </View>
        ) : isSuspended ? (
          <View style={styles.lockScreen}>
            <View style={styles.lockCard}>
              <Text style={[styles.lockBadge, styles.lockBadgeDanger]}>
                ACCOUNT SUSPENDED
              </Text>
              <Text style={styles.lockTitle}>Student Access Disabled</Text>
              <Text style={styles.lockBody}>
                Your account ({studentProfile?.email || authUser?.email}) has
                been temporarily suspended by JCE Transport Admin. Please
                contact the transport office to reactivate it.
              </Text>
              <JceButton
                title="Sign Out"
                onPress={() => signOutUser()}
                variant="danger"
              />
            </View>
          </View>
        ) : !canAccessTracker ? (
          <StudentAuthScreen
            buses={transit.buses}
            adminContactEmail={transit.systemConfig.adminContactEmail}
            adminContactPhone={transit.systemConfig.adminContactPhone}
          />
        ) : (
          <View style={styles.appContainer}>
            <BrandHeader
              title="JCE COLLEGE BUS TRACKER"
              subtitle="CONNECT • TRACK • ARRIVE"
              isConnected={transit.isConnected}
              lastSyncedAt={transit.lastSyncedAt}
            />

            <View style={styles.body}>
              {transit.isLoading ? (
                <LoadingState message="Loading live bus positions..." />
              ) : activeTab === 'map' ? (
                <LiveMapScreen
                  buses={transit.buses}
                  routesMap={transit.routesMap}
                  systemConfig={transit.systemConfig}
                  selectedBusId={selectedBusId}
                  onSelectBus={handleSelectBus}
                  studentCoords={studentLoc.coords}
                  locationEnabled={studentLoc.isLocationEnabled}
                  locationDenied={studentLoc.permissionStatus === 'denied'}
                  onRequestLocation={studentLoc.requestLocation}
                  onDisableLocation={studentLoc.disableLocation}
                  nowMs={transit.nowMs}
                  errorMessage={transit.errorMessage}
                  onRetry={transit.retryConnection}
                />
              ) : activeTab === 'buses' ? (
                <BusesDirectoryScreen
                  buses={transit.buses}
                  routesMap={transit.routesMap}
                  systemConfig={transit.systemConfig}
                  selectedBusId={selectedBusId}
                  studentCoords={studentLoc.coords}
                  nowMs={transit.nowMs}
                  onSelectBusAndOpenMap={handleSelectBusAndOpenMap}
                />
              ) : activeTab === 'routes' ? (
                <RoutesDirectoryScreen
                  buses={transit.buses}
                  routesMap={transit.routesMap}
                  systemConfig={transit.systemConfig}
                  nowMs={transit.nowMs}
                  onSelectBusAndOpenMap={handleSelectBusAndOpenMap}
                />
              ) : (
                <ProfileAlertsScreen
                  studentProfile={studentProfile}
                  buses={transit.buses}
                  routesMap={transit.routesMap}
                  systemConfig={transit.systemConfig}
                  userEmail={authUser?.email || null}
                  alertPrefs={alertPrefs}
                  locationEnabled={studentLoc.isLocationEnabled}
                  onToggleLocation={(next) =>
                    next ? studentLoc.requestLocation() : studentLoc.disableLocation()
                  }
                  onUpdateAlertPrefs={setAlertPrefs}
                  onProfileSaved={(updates) =>
                    setStudentProfile((prev) => {
                      const merged = prev ? { ...prev, ...updates } : prev;
                      if (merged && authUser) {
                        AsyncStorage.setItem(
                          `${PROFILE_CACHE_PREFIX}${authUser.uid}`,
                          JSON.stringify(merged)
                        ).catch(() => {});
                      }
                      return merged;
                    })
                  }
                />
              )}
            </View>

            <View style={styles.tabBar}>
              {(
                [
                  { id: 'map', label: 'MAP' },
                  { id: 'buses', label: 'BUSES' },
                  { id: 'routes', label: 'ROUTES' },
                  { id: 'profile', label: 'PROFILE' },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => setActiveTab(tab.id)}
                    style={[styles.tabItem, active && styles.tabItemActive]}
                  >
                    <Text
                      style={[
                        styles.tabLabel,
                        active && styles.tabLabelActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {showSplash ? (
          <BrandedSplashOverlay onFinish={() => setShowSplash(false)} />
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
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  tabItemActive: {
    backgroundColor: JCE_COLORS.blueSubtle,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: JCE_COLORS.textMuted,
  },
  tabLabelActive: {
    color: JCE_COLORS.blue,
  },
  lockScreen: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  lockCard: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    padding: JCE_SPACING.xl,
    gap: 12,
  },
  lockBadge: {
    alignSelf: 'flex-start',
    backgroundColor: JCE_COLORS.staleBg,
    color: JCE_COLORS.staleText,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
  },
  lockBadgeDanger: {
    backgroundColor: JCE_COLORS.dangerBg,
    color: JCE_COLORS.dangerText,
  },
  lockTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  lockBody: {
    fontSize: 13,
    lineHeight: 19,
    color: JCE_COLORS.textSecondary,
  },
  detailSummaryBox: {
    backgroundColor: JCE_COLORS.bgSubtle,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    gap: 4,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  detailLine: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.navy,
  },
});
