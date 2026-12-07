import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { User } from 'firebase/auth';
import { SystemConfig } from '@jce/common-services';
import {
  DEFAULT_SYSTEM_CONFIG,
  DriverLookupResult,
  fetchDriverProfile,
  initFirebaseAuthForReactNative,
  subscribeToAuthState,
  subscribeToSystemConfig,
} from '@jce/firebase';
import {
  AppErrorBoundary,
  BrandedSplashOverlay,
  BrandHeader,
  JCE_COLORS,
  LoadingState,
} from '@jce/shared-ui';
import { DriverAuthScreen } from './screens/DriverAuthScreen';
import { DriverCockpitScreen } from './screens/DriverCockpitScreen';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [lookup, setLookup] = useState<DriverLookupResult | null>(null);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    initFirebaseAuthForReactNative(AsyncStorage);
    const unsubAuth = subscribeToAuthState(async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const res = await fetchDriverProfile(currentUser.uid);
        setLookup(res);
      } else {
        setLookup(null);
      }
      setAuthReady(true);
    });
    const unsubSystem = subscribeToSystemConfig((cfg) => {
      setSystemConfig(cfg);
    });
    return () => {
      unsubAuth();
      unsubSystem();
    };
  }, []);

  return (
    <AppErrorBoundary appName="JCE Driver">
      <SafeAreaProvider>
      <SafeAreaView style={styles.safeRoot} edges={['top', 'bottom']}>
        <StatusBar style="light" />

        {!authReady ? (
          <LoadingState message="Verifying driver credentials..." dark />
        ) : !user || !lookup ? (
          <DriverAuthScreen />
        ) : (
          <>
            <BrandHeader
              title="JCE DRIVER CENTER"
              subtitle="CAMPUS TRANSIT UNIT"
              dark
            />
            <DriverCockpitScreen
              uid={user.uid}
              email={user.email || 'Driver Account'}
              lookup={lookup}
              maintenanceMode={Boolean(systemConfig.maintenanceMode)}
              announcement={systemConfig.announcement || ''}
            />
          </>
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
});
