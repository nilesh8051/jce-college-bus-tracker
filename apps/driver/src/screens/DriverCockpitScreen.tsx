import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  DriverRegistrationStatus,
  formatRelativeTime,
  RouteDefinition,
} from '@jce/common-services';
import { DriverLookupResult, signOutUser } from '@jce/firebase';
import {
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';
import { useDriverCockpit } from '../hooks/useDriverCockpit';

interface DriverCockpitScreenProps {
  uid: string;
  email: string;
  lookup: DriverLookupResult;
  routesMap: Record<string, RouteDefinition>;
  maintenanceMode?: boolean;
  announcement?: string;
}

export const DriverCockpitScreen: React.FC<DriverCockpitScreenProps> = ({
  uid,
  email,
  lookup,
  routesMap,
  maintenanceMode = false,
  announcement = '',
}) => {
  const isRegistered = lookup.registrationStatus === 'REGISTERED';
  const busId = lookup.profile?.busId || null;
  const [selectedRoute, setSelectedRoute] = useState(
    lookup.route || (busId && routesMap[busId]?.routeName) || 'Assigned Route'
  );

  useEffect(() => {
    if (lookup.route) {
      setSelectedRoute(lookup.route);
    } else if (busId && routesMap[busId]?.routeName) {
      setSelectedRoute(routesMap[busId].routeName);
    }
  }, [lookup.route, busId, routesMap]);

  const routeOptions = Object.values(routesMap);
  const cockpit = useDriverCockpit({
    uid,
    email,
    busId,
    route: selectedRoute,
    isRegistered,
  });

  const displayedRoute = cockpit.session?.routeName || selectedRoute;

  const handleStopConfirm = () => {
    Alert.alert(
      'Stop Active Trip?',
      'Students will see this bus as OFFLINE and background GPS service will stop.',
      [
        { text: 'Keep Tracking', style: 'cancel' },
        {
          text: 'Stop Trip',
          style: 'destructive',
          onPress: () => cockpit.stopTracking(),
        },
      ]
    );
  };

  const handleLogout = () => {
    if (cockpit.isTracking) {
      Alert.alert(
        'Trip Still Running',
        'Please stop your active trip before signing out.'
      );
      return;
    }
    Alert.alert('Sign Out', 'Sign out of driver account?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => signOutUser() },
    ]);
  };

  const formatDuration = (startMs: number) => {
    if (!startMs) return '0m 00s';
    const sec = Math.max(0, Math.floor((cockpit.nowMs - startMs) / 1000));
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}m ${String(rem).padStart(2, '0')}s`;
  };

  const regBannerText = (status: DriverRegistrationStatus): string | null => {
    if (status === 'REGISTERED') return null;
    return (
      lookup.errorMessage ||
      `Driver UID (${uid}) is not authorized under /drivers.`
    );
  };

  const authWarn = regBannerText(lookup.registrationStatus);

  if (maintenanceMode && !cockpit.isTracking) {
    return (
      <View style={styles.maintenanceContainer}>
        <View style={styles.maintenanceCard}>
          <Text style={styles.maintenanceBadge}>SYSTEM MAINTENANCE</Text>
          <Text style={styles.maintenanceTitle}>
            JCE Driver Portal Paused
          </Text>
          <Text style={styles.maintenanceText}>
            The administrator has temporarily enabled Maintenance Mode. Starting
            new GPS trips is disabled until maintenance completes.
          </Text>
          {announcement ? (
            <ErrorBanner message={announcement} tone="warning" />
          ) : null}
          <Text style={styles.maintenanceHint}>
            Signed in as {email}. Access resumes automatically when Maintenance
            Mode is turned off.
          </Text>
          <JceButton
            title="Sign Out"
            onPress={() => signOutUser()}
            variant="outline"
          />
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
    >
      {maintenanceMode ? (
        <ErrorBanner
          message="Maintenance Mode enabled by Admin — please stop your active trip once passengers reach safely."
          tone="warning"
        />
      ) : null}
      {/* Assigned Bus Banner */}
      <View style={styles.banner}>
        <View style={styles.bannerLeft}>
          <Text style={styles.busBadge}>
            {isRegistered && busId
              ? `${lookup.busName || busId} (${busId})`
              : 'UNREGISTERED DRIVER'}
          </Text>
          <Text style={styles.routeText}>
            {isRegistered
              ? `Active Route: ${displayedRoute}`
              : `UID: ${uid}`}
          </Text>
          <Text style={styles.driverEmail}>{email}</Text>
        </View>
        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {authWarn ? <ErrorBanner message={authWarn} tone="error" /> : null}
      {cockpit.statusError ? (
        <ErrorBanner message={cockpit.statusError} tone="warning" />
      ) : null}

      {/* Route Selection Before Trip */}
      {isRegistered && routeOptions.length > 0 ? (
        <View style={styles.routePickerCard}>
          <Text style={styles.routePickerLabel}>
            {cockpit.isTracking
              ? `LOCKED ROUTE: ${displayedRoute}`
              : "SELECT TODAY'S ROUTE BEFORE STARTING TRIP"}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.routeChipsRow}
          >
            {routeOptions.map((r) => {
              const active = displayedRoute === r.routeName;
              return (
                <TouchableOpacity
                  key={r.busId}
                  disabled={cockpit.isTracking}
                  onPress={() => setSelectedRoute(r.routeName)}
                  style={[
                    styles.routeChip,
                    active && styles.routeChipActive,
                    cockpit.isTracking && { opacity: active ? 1 : 0.45 },
                  ]}
                >
                  <Text
                    style={[
                      styles.routeChipText,
                      active && styles.routeChipTextActive,
                    ]}
                  >
                    {r.routeName} ({r.busId.replace('_', ' ')})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Network & Foreground GPS Status Cards */}
      <View style={styles.statusRow}>
        <View
          style={[
            styles.statusCard,
            cockpit.isOnline && cockpit.isFirebaseConnected
              ? styles.borderLive
              : styles.borderErr,
          ]}
        >
          <Text style={styles.statusLabel}>NETWORK &amp; RTDB</Text>
          <Text style={styles.statusValue}>
            {cockpit.isFirebaseConnected
              ? 'CONNECTED'
              : cockpit.isOnline
              ? 'CONNECTING'
              : 'OFFLINE'}
          </Text>
        </View>

        <View
          style={[
            styles.statusCard,
            cockpit.isTracking ? styles.borderLive : styles.borderMuted,
          ]}
        >
          <Text style={styles.statusLabel}>BACKGROUND SERVICE</Text>
          <Text style={styles.statusValue}>
            {cockpit.isTracking ? 'ACTIVE (LOCK-SAFE)' : 'IDLE'}
          </Text>
        </View>
      </View>

      {/* Offline Queue Card */}
      <View style={styles.queueCard}>
        <View>
          <Text style={styles.queueTitle}>
            Offline Sync Queue: {cockpit.snapshot.queuedCount} point
            {cockpit.snapshot.queuedCount === 1 ? '' : 's'}
          </Text>
          <Text style={styles.queueSub}>
            {cockpit.snapshot.queuedCount > 0
              ? 'Stored safely on phone; auto-syncs when connection returns.'
              : 'All GPS updates synchronized with Firebase.'}
          </Text>
        </View>
        {cockpit.snapshot.queuedCount > 0 ? (
          <TouchableOpacity
            onPress={cockpit.flushOfflineNow}
            style={styles.syncNowBtn}
          >
            <Text style={styles.syncNowText}>Sync Now</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Big Vehicle-Mount Controls */}
      <View style={styles.controlsBox}>
        {!cockpit.isTracking ? (
          <JceButton
            title="START TRIP (BACKGROUND GPS)"
            onPress={() => cockpit.startTracking(selectedRoute)}
            variant="success"
            loading={cockpit.busy}
            disabled={!isRegistered}
            style={styles.bigActionBtn}
          />
        ) : (
          <JceButton
            title="STOP TRIP"
            onPress={handleStopConfirm}
            variant="danger"
            loading={cockpit.busy}
            style={styles.bigActionBtn}
          />
        )}
      </View>

      {/* Live Telemetry HUD */}
      <View style={styles.hudCard}>
        <View style={styles.hudHeader}>
          <Text style={styles.hudTitle}>LIVE TELEMETRY HUD</Text>
          <Text style={styles.hudState}>
            {cockpit.snapshot.transmissionState}
          </Text>
        </View>

        <View style={styles.hudGrid}>
          <View style={styles.hudCell}>
            <Text style={styles.hudLabel}>SPEED</Text>
            <Text style={styles.hudValGold}>
              {cockpit.snapshot.lastSpeedKmh} km/h
            </Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudLabel}>GPS ACCURACY</Text>
            <Text style={styles.hudVal}>
              {cockpit.snapshot.lastAccuracy !== null
                ? `±${cockpit.snapshot.lastAccuracy} m`
                : '-- m'}
            </Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudLabel}>LATITUDE</Text>
            <Text style={styles.hudVal}>
              {cockpit.snapshot.lastLatitude !== null
                ? cockpit.snapshot.lastLatitude.toFixed(5)
                : 'Waiting...'}
            </Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudLabel}>LONGITUDE</Text>
            <Text style={styles.hudVal}>
              {cockpit.snapshot.lastLongitude !== null
                ? cockpit.snapshot.lastLongitude.toFixed(5)
                : 'Waiting...'}
            </Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudLabel}>TRIP DISTANCE</Text>
            <Text style={styles.hudVal}>
              {cockpit.snapshot.totalTripDistanceKm.toFixed(2)} km
            </Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudLabel}>UPLOADS / TIME</Text>
            <Text style={styles.hudVal}>
              {cockpit.snapshot.transmitCount} •{' '}
              {cockpit.session
                ? formatDuration(cockpit.session.tripStartTime)
                : '0m 00s'}
            </Text>
          </View>
        </View>
      </View>

      {/* Diagnostics & Permissions Card */}
      <View style={styles.hudCard}>
        <View style={styles.hudHeader}>
          <Text style={styles.hudTitle}>DIAGNOSTICS &amp; PERMISSIONS</Text>
          <TouchableOpacity
            onPress={cockpit.toggleIndoorTestMode}
            style={[
              styles.testBadge,
              cockpit.indoorTestMode && styles.testBadgeActive,
            ]}
          >
            <Text style={styles.testBadgeText}>
              {cockpit.indoorTestMode ? 'TEST MODE ≤500m' : 'INDOOR TEST MODE'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.diagRow}>
          <Text style={styles.diagKey}>Foreground GPS:</Text>
          <Text style={styles.diagVal}>{cockpit.permissions.foreground.toUpperCase()}</Text>
        </View>
        <View style={styles.diagRow}>
          <Text style={styles.diagKey}>Background ("Allow all time"):</Text>
          <Text style={styles.diagVal}>{cockpit.permissions.background.toUpperCase()}</Text>
        </View>
        <View style={styles.diagRow}>
          <Text style={styles.diagKey}>Notifications (Foreground):</Text>
          <Text style={styles.diagVal}>{cockpit.permissions.notifications.toUpperCase()}</Text>
        </View>
        <View style={styles.diagRow}>
          <Text style={styles.diagKey}>Battery Mode (Lock-Screen):</Text>
          <Text
            style={[
              styles.diagVal,
              !cockpit.batteryUnrestricted && { color: JCE_COLORS.goldBright },
            ]}
          >
            {cockpit.batteryUnrestricted ? 'UNRESTRICTED' : 'RESTRICTED'}
          </Text>
        </View>
        <View style={styles.diagRow}>
          <Text style={styles.diagKey}>Last GPS Fix:</Text>
          <Text style={styles.diagVal}>
            {cockpit.snapshot.lastFixTime
              ? formatRelativeTime(cockpit.snapshot.lastFixTime, cockpit.nowMs)
              : 'Never'}
          </Text>
        </View>
        <View style={styles.diagRow}>
          <Text style={styles.diagKey}>Last Firebase Upload:</Text>
          <Text style={styles.diagVal}>
            {cockpit.snapshot.lastTransmitTime
              ? formatRelativeTime(cockpit.snapshot.lastTransmitTime, cockpit.nowMs)
              : 'Never'}
          </Text>
        </View>

        {!cockpit.batteryUnrestricted ? (
          <JceButton
            title="Allow Unrestricted Battery (Lock-Screen GPS)"
            onPress={cockpit.requestBatteryUnrestricted}
            variant="primary"
            style={{ marginTop: 8 }}
          />
        ) : null}

        {cockpit.permissions.background !== 'granted' ? (
          <JceButton
            title="Open App Permissions Settings"
            onPress={() => Linking.openSettings()}
            variant="outline"
            style={{ marginTop: 8 }}
          />
        ) : null}
      </View>

      <View style={styles.advisory}>
        <Text style={styles.advisoryTitle}>Android Background &amp; Battery Tip</Text>
        <Text style={styles.advisoryText}>
          • Keep Location set to "Allow all the time" for lock-screen tracking.{'\n'}
          • On Xiaomi/Realme/OnePlus/Samsung phones, set Battery Saver to "No restrictions" for JCE Driver.{'\n'}
          • Plug into vehicle USB charger on long routes.
        </Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.darkBg,
  },
  content: {
    padding: JCE_SPACING.lg,
    gap: 14,
    paddingBottom: 36,
  },
  banner: {
    backgroundColor: JCE_COLORS.navyCard,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: 'rgba(245, 169, 0, 0.35)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  bannerLeft: {
    flex: 1,
    gap: 4,
  },
  busBadge: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  routeText: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.white,
  },
  driverEmail: {
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
  },
  logoutBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1,
    borderColor: JCE_COLORS.danger,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: JCE_RADII.sm,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FCA5A5',
  },
  statusRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusCard: {
    flex: 1,
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1.5,
    gap: 4,
  },
  borderLive: {
    borderColor: JCE_COLORS.live,
  },
  borderErr: {
    borderColor: JCE_COLORS.danger,
  },
  borderMuted: {
    borderColor: JCE_COLORS.darkBorder,
  },
  statusLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.darkMuted,
    letterSpacing: 0.6,
  },
  statusValue: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  queueCard: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  queueTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  queueSub: {
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
    marginTop: 2,
  },
  syncNowBtn: {
    backgroundColor: JCE_COLORS.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
  },
  syncNowText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.navyDark,
  },
  controlsBox: {
    marginVertical: 2,
  },
  bigActionBtn: {
    minHeight: 62,
    borderRadius: JCE_RADII.lg,
  },
  hudCard: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    gap: 10,
  },
  hudHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  hudTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
    letterSpacing: 0.6,
  },
  hudState: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  hudGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hudCell: {
    width: '48%',
    backgroundColor: JCE_COLORS.darkElevated,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    gap: 4,
  },
  hudLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: JCE_COLORS.darkMuted,
  },
  hudVal: {
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  hudValGold: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  testBadge: {
    backgroundColor: JCE_COLORS.darkElevated,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: JCE_RADII.sm,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
  },
  testBadgeActive: {
    borderColor: JCE_COLORS.goldBright,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
  },
  testBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  diagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(51, 65, 85, 0.4)',
  },
  diagKey: {
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
  },
  diagVal: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.white,
  },
  advisory: {
    backgroundColor: 'rgba(30, 58, 138, 0.25)',
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    gap: 4,
  },
  advisoryTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  advisoryText: {
    fontSize: 12,
    color: JCE_COLORS.darkText,
    lineHeight: 18,
  },
  maintenanceContainer: {
    flex: 1,
    backgroundColor: JCE_COLORS.darkBg,
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  maintenanceCard: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.xl,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
    padding: JCE_SPACING.xl,
    gap: 12,
  },
  maintenanceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(245, 169, 0, 0.18)',
    color: JCE_COLORS.goldBright,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
  },
  maintenanceTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  maintenanceText: {
    fontSize: 13,
    lineHeight: 19,
    color: JCE_COLORS.darkText,
  },
  maintenanceHint: {
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
  },
  routePickerCard: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    gap: 8,
  },
  routePickerLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
    letterSpacing: 0.7,
  },
  routeChipsRow: {
    gap: 8,
  },
  routeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.darkElevated,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
  },
  routeChipActive: {
    backgroundColor: JCE_COLORS.gold,
    borderColor: JCE_COLORS.gold,
  },
  routeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
  routeChipTextActive: {
    color: JCE_COLORS.navy,
  },
});
