import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { User } from 'firebase/auth';
import { StudentProfile } from '@jce/common-services';
import {
  fetchStudentProfile,
  initFirebaseAuthForReactNative,
  subscribeToAuthState,
} from '@jce/firebase';
import {
  AppErrorBoundary,
  BrandedSplashOverlay,
  BrandHeader,
  JCE_COLORS,
  LoadingState,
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

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [activeTab, setActiveTab] = useState<StudentTab>('map');
  const [selectedBusId, setSelectedBusId] = useState('BUS_01');
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>({
    enabled: false,
    busId: 'BUS_01',
    radiusMeters: 1000,
  });

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    initFirebaseAuthForReactNative(AsyncStorage);
    const unsub = subscribeToAuthState(async (user) => {
      setAuthUser(user);
      if (user) {
        setIsGuest(false);
        try {
          const profile = await fetchStudentProfile(user.uid);
          setStudentProfile(profile);
          if (profile?.preferredBusId) {
            setSelectedBusId(profile.preferredBusId);
            setAlertPrefs((prev) => ({
              ...prev,
              busId: profile.preferredBusId || 'BUS_01',
            }));
          }
        } catch {
          setStudentProfile(null);
        }
      } else {
        setStudentProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const canAccessTracker = Boolean(authUser || isGuest);
  const studentLoc = useStudentLocation(canAccessTracker);
  const transit = useStudentTransitData(studentLoc.coords, alertPrefs);

  const handleSelectBusAndOpenMap = (busId: string) => {
    setSelectedBusId(busId);
    setActiveTab('map');
  };

  return (
    <AppErrorBoundary appName="JCE Bus Tracker">
      <SafeAreaProvider>
      <SafeAreaView style={styles.safeRoot} edges={['top', 'bottom']}>
        <StatusBar style="dark" />

        {!authReady ? (
          <LoadingState message="Connecting to JCE Transit..." />
        ) : !canAccessTracker ? (
          <StudentAuthScreen
            allowGuest={transit.systemConfig.allowGuestStudentTracking !== false}
            onContinueAsGuest={() => setIsGuest(true)}
          />
        ) : (
          <View style={styles.appContainer}>
            <BrandHeader
              title="JCE COLLEGE BUS TRACKER"
              subtitle="CONNECT • TRACK • ARRIVE"
              isConnected={transit.isConnected}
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
                  onSelectBus={setSelectedBusId}
                  studentCoords={studentLoc.coords}
                  locationDenied={studentLoc.permissionStatus === 'denied'}
                  onRequestLocation={studentLoc.requestLocation}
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
                  isGuest={isGuest}
                  studentProfile={studentProfile}
                  userEmail={authUser?.email || null}
                  alertPrefs={alertPrefs}
                  onUpdateAlertPrefs={setAlertPrefs}
                  onRequestSignIn={() => setIsGuest(false)}
                  onProfileSaved={(updates) =>
                    setStudentProfile((prev) =>
                      prev ? { ...prev, ...updates } : prev
                    )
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
                  { id: 'profile', label: 'ALERTS' },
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
});
