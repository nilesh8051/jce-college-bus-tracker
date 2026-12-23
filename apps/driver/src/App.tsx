import React, { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { User } from 'firebase/auth';
import {
  BusTelemetry,
  INITIAL_ROUTES,
  registerGa4EventHandler,
  RouteDefinition,
  SystemConfig,
  trackAppEvent,
} from '@jce/common-services';
import {
  buildDefaultBusMap,
  DEFAULT_SYSTEM_CONFIG,
  DriverLookupResult,
  initFirebaseAuthForReactNative,
  signOutUser,
  subscribeToAuthState,
  subscribeToBuses,
  subscribeToConnectionState,
  subscribeToDriverProfile,
  subscribeToRoutes,
  subscribeToSystemConfig,
} from '@jce/firebase';
import {
  AppErrorBoundary,
  BrandedSplashOverlay,
  BrandHeader,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
  LoadingState,
  OfflineBanner,
} from '@jce/shared-ui';
import { DriverAuthScreen } from './screens/DriverAuthScreen';
import { DriverCockpitScreen } from './screens/DriverCockpitScreen';
import { DriverFleetMapScreen } from './screens/DriverFleetMapScreen';

type DriverTab = 'cockpit' | 'map';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [lookup, setLookup] = useState<DriverLookupResult | null>(null);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [busMap, setBusMap] = useState<Record<string, BusTelemetry>>(buildDefaultBusMap);
  const [routesMap, setRoutesMap] = useState<Record<string, RouteDefinition>>(INITIAL_ROUTES);
  const [activeTab, setActiveTab] = useState<DriverTab>('cockpit');
  const [nowMs, setNowMs] = useState(Date.now());
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState<boolean>(true);
  const [isNetOnline, setIsNetOnline] = useState<boolean>(true);

  useEffect(() => {
    const netUnsub = NetInfo.addEventListener((state) => {
      setIsNetOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    });
    return () => netUnsub();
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
    trackAppEvent('driver', 'app_opened', '/app');

    let unsubDriver: (() => void) | null = null;
    const unsubAuth = subscribeToAuthState((currentUser) => {
      if (unsubDriver) {
        unsubDriver();
        unsubDriver = null;
      }
      setUser(currentUser);
      if (currentUser) {
        unsubDriver = subscribeToDriverProfile(currentUser.uid, (res) => {
          setLookup(res);
          setAuthReady(true);
        });
      } else {
        setLookup(null);
        setAuthReady(true);
      }
    });

    const unsubSystem = subscribeToSystemConfig((cfg) => {
      setSystemConfig(cfg);
    });
    const unsubConn = subscribeToConnectionState(setIsFirebaseConnected);
    const unsubBuses = subscribeToBuses((merged) => {
      setBusMap(merged);
      setLastSyncedAt(Date.now());
    });
    const unsubRoutes = subscribeToRoutes(setRoutesMap);

    return () => {
      if (unsubDriver) unsubDriver();
      unsubAuth();
      unsubSystem();
      unsubConn();
      unsubBuses();
      unsubRoutes();
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeTab !== 'cockpit') {
        setActiveTab('cockpit');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab]);

  const busesList = Object.values(busMap).sort((a, b) =>
    a.busId.localeCompare(b.busId, undefined, { numeric: true })
  );

  const isPending = lookup?.registrationStatus === 'PENDING_APPROVAL';
  const isRejected = lookup?.registrationStatus === 'REJECTED_DRIVER';

  return (
    <AppErrorBoundary appName="JCE Driver">
      <SafeAreaProvider>
      <SafeAreaView style={styles.safeRoot} edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <OfflineBanner visible={!isNetOnline} />

        {!authReady ? (
          <LoadingState message="Verifying driver credentials..." dark />
        ) : !user || !lookup ? (
          <DriverAuthScreen
            buses={busesList}
            routesMap={routesMap}
            adminContactEmail={systemConfig.adminContactEmail}
            adminContactPhone={systemConfig.adminContactPhone}
          />
        ) : isPending ? (
          <View style={styles.gateRoot}>
            <View style={styles.gateCard}>
              <Text style={styles.gateBadge}>PENDING ADMIN APPROVAL</Text>
              <Text style={styles.gateTitle}>
                Driver Registration Submitted
              </Text>
              <Text style={styles.gateText}>
                Your driver profile is waiting for Fleet Admin verification and
                bus assignment. Cockpit access unlocks automatically once
                approved.
              </Text>
              <View style={styles.gateMetaBox}>
                <Text style={styles.gateMeta}>
                  Driver: {lookup.profile?.name || 'Driver'}
                </Text>
                <Text style={styles.gateMeta}>
                  Requested Bus: {lookup.profile?.busId || '--'}
                </Text>
                <Text style={styles.gateMeta}>
                  Mobile: {lookup.profile?.phone || '--'}
                </Text>
                <Text style={styles.gateMeta}>
                  Email: {user.email}
                </Text>
              </View>
              <JceButton
                title="Sign Out"
                onPress={() => signOutUser()}
                variant="outline"
              />
            </View>
          </View>
        ) : isRejected ? (
          <View style={styles.gateRoot}>
            <View style={styles.gateCard}>
              <Text style={[styles.gateBadge, styles.gateBadgeDanger]}>
                APPLICATION DECLINED
              </Text>
              <Text style={styles.gateTitle}>Driver Access Not Approved</Text>
              <Text style={styles.gateText}>
                {lookup.errorMessage ||
                  'Your driver registration was declined by the Fleet Admin.'}
              </Text>
              <JceButton
                title="Sign Out"
                onPress={() => signOutUser()}
                variant="danger"
              />
            </View>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <BrandHeader
              title="JCE DRIVER CENTER"
              subtitle="CAMPUS TRANSIT UNIT"
              dark
              isConnected={isFirebaseConnected}
              lastSyncedAt={lastSyncedAt}
            />

            <View style={{ flex: 1 }}>
              {activeTab === 'cockpit' ? (
                <DriverCockpitScreen
                  uid={user.uid}
                  email={user.email || 'Driver Account'}
                  lookup={lookup}
                  buses={busesList}
                  routesMap={routesMap}
                  systemConfig={systemConfig}
                  maintenanceMode={Boolean(systemConfig.maintenanceMode)}
                  announcement={systemConfig.announcement || ''}
                />
              ) : (
                <DriverFleetMapScreen
                  ownBusId={lookup.profile?.busId || null}
                  buses={busesList}
                  systemConfig={systemConfig}
                  nowMs={nowMs}
                />
              )}
            </View>

            <View style={styles.tabBar}>
              <TouchableOpacity
                onPress={() => setActiveTab('cockpit')}
                style={[styles.tabItem, activeTab === 'cockpit' && styles.tabItemActive]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    activeTab === 'cockpit' && styles.tabLabelActive,
                  ]}
                >
                  COCKPIT
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setActiveTab('map')}
                style={[styles.tabItem, activeTab === 'map' && styles.tabItemActive]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    activeTab === 'map' && styles.tabLabelActive,
                  ]}
                >
                  FLEET MAP
                </Text>
              </TouchableOpacity>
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
    backgroundColor: JCE_COLORS.darkBg,
  },
  gateRoot: {
    flex: 1,
    backgroundColor: JCE_COLORS.darkBg,
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  gateCard: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.xl,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
    padding: JCE_SPACING.xl,
    gap: 12,
  },
  gateBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(245, 169, 0, 0.2)',
    color: JCE_COLORS.goldBright,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
  },
  gateBadgeDanger: {
    backgroundColor: JCE_COLORS.dangerBg,
    color: JCE_COLORS.dangerText,
  },
  gateTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  gateText: {
    fontSize: 13,
    lineHeight: 19,
    color: JCE_COLORS.darkText,
  },
  gateMetaBox: {
    backgroundColor: JCE_COLORS.darkElevated,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    gap: 4,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
  },
  gateMeta: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: JCE_COLORS.darkCard,
    borderTopWidth: 1,
    borderTopColor: JCE_COLORS.darkBorder,
    paddingVertical: 6,
    paddingHorizontal: 8,
    gap: 8,
  },
  tabItem: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  tabItemActive: {
    backgroundColor: JCE_COLORS.gold,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: JCE_COLORS.darkMuted,
  },
  tabLabelActive: {
    color: JCE_COLORS.navy,
  },
});
