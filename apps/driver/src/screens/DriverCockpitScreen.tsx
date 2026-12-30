import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import {
  buildAllBusRoutesMap,
  BusTelemetry,
  DriverRegistrationStatus,
  formatRelativeTime,
  INITIAL_BUSES,
  RouteDefinition,
  SystemConfig,
} from '@jce/common-services';
import {
  DriverLookupResult,
  getAuthorizedBusIdsForDriver,
  signOutUser,
  updateDriverOwnProfile,
} from '@jce/firebase';
import {
  AboutDeveloperCard,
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
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  systemConfig: SystemConfig;
  maintenanceMode?: boolean;
  announcement?: string;
}

export const DriverCockpitScreen: React.FC<DriverCockpitScreenProps> = ({
  uid,
  email,
  lookup,
  buses,
  routesMap,
  systemConfig,
  maintenanceMode = false,
  announcement = '',
}) => {
  useKeepAwake('jce-driver-cockpit-open');
  const isRegistered = lookup.registrationStatus === 'REGISTERED';
  const authorizedBusIds = useMemo(
    () => getAuthorizedBusIdsForDriver(lookup.profile),
    [lookup.profile]
  );

  const busDropdownOptions = useMemo(() => {
    const livePool: BusTelemetry[] =
      buses.length > 0
        ? buses
        : INITIAL_BUSES.map((b) => ({
            busId: b.id,
            name: b.name,
            route: b.route,
            driverName: b.driverName,
            vehicleNumber: b.vehicleNumber,
            latitude: null,
            longitude: null,
            accuracy: null,
            speed: null,
            heading: null,
            timestamp: null,
            status: 'offline',
          }));
    const defaultId = lookup.profile?.busId;
    return [...livePool].sort((a, b) => {
      if (a.busId === defaultId) return -1;
      if (b.busId === defaultId) return 1;
      return a.busId.localeCompare(b.busId, undefined, { numeric: true });
    });
  }, [buses, lookup.profile?.busId]);

  const mergedRoutesMap = useMemo(() => {
    const busMap: Record<string, BusTelemetry> = {};
    buses.forEach((b) => {
      busMap[b.busId] = b;
    });
    return buildAllBusRoutesMap(busMap, routesMap);
  }, [buses, routesMap]);

  const routeOptions = useMemo(
    () =>
      Object.values(mergedRoutesMap).sort((a, b) =>
        a.busId.localeCompare(b.busId, undefined, { numeric: true })
      ),
    [mergedRoutesMap]
  );

  const [selectedBusId, setSelectedBusId] = useState(
    lookup.profile?.busId || authorizedBusIds[0] || ''
  );
  const [devTapCount, setDevTapCount] = useState(0);
  const [showDevDiagnostics, setShowDevDiagnostics] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState(
    lookup.route || (selectedBusId && mergedRoutesMap[selectedBusId]?.routeName) || 'Assigned Route'
  );
  const [showBusPicker, setShowBusPicker] = useState(false);
  const [showRoutePicker, setShowRoutePicker] = useState(false);
  const [startStopName, setStartStopName] = useState('');
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [driverName, setDriverName] = useState(lookup.profile?.name || '');
  const [driverPhone, setDriverPhone] = useState(lookup.profile?.phone || '');
  const [driverLicense, setDriverLicense] = useState(lookup.profile?.licenseId || '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    const primaryId = lookup.profile?.busId || authorizedBusIds[0] || '';
    if (primaryId && !selectedBusId) {
      setSelectedBusId(primaryId);
    }
    setDriverName(lookup.profile?.name || '');
    setDriverPhone(lookup.profile?.phone || '');
    setDriverLicense(lookup.profile?.licenseId || '');
  }, [lookup.profile, authorizedBusIds, selectedBusId]);

  useEffect(() => {
    const rDef = selectedBusId ? mergedRoutesMap[selectedBusId] : undefined;
    if (rDef?.routeName) {
      setSelectedRoute(rDef.routeName);
    } else if (lookup.route) {
      setSelectedRoute(lookup.route);
    }
  }, [selectedBusId, mergedRoutesMap, lookup.route]);

  const activeBusMeta = useMemo(
    () =>
      buses.find((b) => b.busId === selectedBusId) ||
      INITIAL_BUSES.find((b) => b.id === selectedBusId),
    [buses, selectedBusId]
  );
  const fixedVehicleNumber =
    (activeBusMeta as { vehicleNumber?: string } | undefined)?.vehicleNumber ||
    lookup.profile?.vehicleNumber ||
    'Fixed Fleet Plate';

  const activeRouteDef = useMemo(() => {
    const bySelectedName = Object.values(mergedRoutesMap).find(
      (r) => r.routeName === selectedRoute
    );
    return bySelectedName || (selectedBusId ? mergedRoutesMap[selectedBusId] : undefined);
  }, [mergedRoutesMap, selectedRoute, selectedBusId]);

  const stopsList = useMemo(() => activeRouteDef?.stops || [], [activeRouteDef]);

  useEffect(() => {
    if (stopsList.length > 0 && (!startStopName || !stopsList.some((s) => s.name === startStopName))) {
      setStartStopName(stopsList[0].name);
    }
  }, [stopsList, startStopName]);

  const cockpit = useDriverCockpit({
    uid,
    email,
    name: lookup.profile?.name || null,
    busId: selectedBusId || lookup.profile?.busId || null,
    authorizedBusIds,
    route: selectedRoute,
    isRegistered,
  });

  const handleSaveDriverProfile = async () => {
    if (!driverName.trim()) {
      setProfileMsg('Name cannot be empty.');
      return;
    }
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await updateDriverOwnProfile(uid, {
        name: driverName,
        phone: driverPhone,
        licenseId: driverLicense,
      });
      setProfileMsg('Driver profile saved to Firebase.');
    } catch (err) {
      setProfileMsg((err as Error).message || 'Could not update driver profile.');
    } finally {
      setSavingProfile(false);
    }
  };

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
            {isRegistered && (selectedBusId || lookup.profile?.busId)
              ? `${selectedBusId || lookup.profile?.busId} • ${fixedVehicleNumber}`
              : 'UNREGISTERED DRIVER'}
          </Text>
          <Text style={styles.routeText}>
            {isRegistered
              ? `Active Route: ${displayedRoute}`
              : 'Awaiting Fleet Admin bus assignment'}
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

      {/* Authorized Bus & Route Dropdown Selection (One-way Towards JCE College) */}
      {isRegistered && (busDropdownOptions.length > 0 || routeOptions.length > 0) ? (
        <View style={styles.routePickerCard}>
          <Text style={styles.routePickerLabel}>
            {cockpit.isTracking
              ? `ACTIVE TRIP: ${selectedBusId} • ${displayedRoute} → JCE College`
              : 'SELECT BUS & ROUTE (TOWARDS JCE COLLEGE)'}
          </Text>

          <Text style={styles.subPickerLabel}>ASSIGNED BUS (FIXED VEHICLE PLATE)</Text>
          <TouchableOpacity
            disabled={cockpit.isTracking}
            onPress={() => setShowBusPicker(true)}
            style={[styles.dropdownField, cockpit.isTracking && { opacity: 0.65 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.dropdownVal}>
                {selectedBusId.replace('_', ' ')} ({selectedBusId})
              </Text>
              <Text style={styles.dropdownMeta}>Vehicle: {fixedVehicleNumber}</Text>
            </View>
            {!cockpit.isTracking ? <Text style={styles.dropdownCaret}>▼</Text> : null}
          </TouchableOpacity>

          <Text style={styles.subPickerLabel}>ROUTE (LIVE FROM FIREBASE)</Text>
          <TouchableOpacity
            disabled={cockpit.isTracking}
            onPress={() => setShowRoutePicker(true)}
            style={[styles.dropdownField, cockpit.isTracking && { opacity: 0.65 }]}
          >
            <Text style={[styles.dropdownVal, { flex: 1 }]}>
              {displayedRoute} → JCE Campus
            </Text>
            {!cockpit.isTracking ? <Text style={styles.dropdownCaret}>▼</Text> : null}
          </TouchableOpacity>

          <Modal visible={showBusPicker} animationType="fade" transparent>
            <View style={styles.pickerBackdrop}>
              <View style={styles.pickerCard}>
                <Text style={styles.pickerTitle}>Select Authorized Bus</Text>
                <ScrollView style={{ maxHeight: 320 }}>
                  {busDropdownOptions.map((b) => (
                    <TouchableOpacity
                      key={b.busId}
                      style={[
                        styles.pickerOption,
                        selectedBusId === b.busId && styles.pickerOptionActive,
                      ]}
                      onPress={() => {
                        setSelectedBusId(b.busId);
                        if (routesMap[b.busId]?.routeName) {
                          setSelectedRoute(routesMap[b.busId].routeName);
                        } else if (b.route) {
                          setSelectedRoute(b.route);
                        }
                        setShowBusPicker(false);
                      }}
                    >
                      <Text style={styles.pickerOptionTitle}>{b.name || b.busId} ({b.busId})</Text>
                      <Text style={styles.pickerOptionSub}>
                        {b.busId === lookup.profile?.busId ? 'Admin Assigned Default • ' : ''}
                        Vehicle: {b.vehicleNumber || 'Fixed Plate'} • Route: {b.route || '--'}
                        {b.status === 'live' && b.driverUid && b.driverUid !== uid
                          ? ` • ACTIVE NOW (${b.driverName || 'Other Driver'})`
                          : ''}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <JceButton
                  title="Close"
                  onPress={() => setShowBusPicker(false)}
                  variant="outline"
                />
              </View>
            </View>
          </Modal>

          <Modal visible={showRoutePicker} animationType="fade" transparent>
            <View style={styles.pickerBackdrop}>
              <View style={styles.pickerCard}>
                <Text style={styles.pickerTitle}>Select Authorized Route</Text>
                <ScrollView style={{ maxHeight: 320 }}>
                  {routeOptions.map((r) => (
                    <TouchableOpacity
                      key={r.busId}
                      style={[
                        styles.pickerOption,
                        displayedRoute === r.routeName && styles.pickerOptionActive,
                      ]}
                      onPress={() => {
                        setSelectedBusId(r.busId);
                        setSelectedRoute(r.routeName);
                        setShowRoutePicker(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.pickerOptionTitle,
                          displayedRoute === r.routeName && styles.pickerOptionTitleActive,
                        ]}
                      >
                        {r.routeName} → JCE College
                      </Text>
                      <Text style={styles.pickerOptionSub}>
                        {r.busId} • {r.stops.length} pickup stops
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <JceButton
                  title="Close"
                  onPress={() => setShowRoutePicker(false)}
                  variant="outline"
                />
              </View>
            </View>
          </Modal>

          {stopsList.length > 0 ? (
            <>
              <Text style={styles.subPickerLabel}>STARTING POINT</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.routeChipsRow}
              >
                {stopsList.map((st, idx) => {
                  const active = startStopName === st.name;
                  return (
                    <TouchableOpacity
                      key={`${selectedBusId}-${idx}-${st.name}`}
                      disabled={cockpit.isTracking}
                      onPress={() => setStartStopName(st.name)}
                      style={[styles.routeChip, active && styles.routeChipActive]}
                    >
                      <Text style={[styles.routeChipText, active && styles.routeChipTextActive]}>
                        {st.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}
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
            onPress={() =>
              cockpit.startTracking(
                selectedRoute,
                selectedBusId,
                'to_campus',
                startStopName
              )
            }
            variant="success"
            loading={cockpit.busy}
            disabled={!isRegistered || !selectedBusId}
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
      {cockpit.rushSettings.enabled &&
      cockpit.snapshot.lastSpeedKmh > cockpit.rushSettings.speedLimitKmh ? (
        <ErrorBanner
          message={`RUSH DRIVING ALERT: ${cockpit.snapshot.lastSpeedKmh} km/h exceeds campus safety limit (${cockpit.rushSettings.speedLimitKmh} km/h). Admin has been notified.`}
          tone="error"
        />
      ) : null}

      <View style={styles.hudCard}>
        <View style={styles.hudHeader}>
          <Text style={styles.hudTitle}>LIVE TELEMETRY HUD</Text>
          <Text style={styles.hudState}>
            {cockpit.snapshot.transmissionState}
          </Text>
        </View>
        {cockpit.rushSettings.enabled ? (
          <Text style={{ fontSize: 11, color: JCE_COLORS.darkMuted, fontWeight: '700' }}>
            Safety Speed Limit: {cockpit.rushSettings.speedLimitKmh} km/h • Lock-Screen WakeLock Active
          </Text>
        ) : null}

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
        {!showDevDiagnostics && cockpit.snapshot.lastError ? (
          <View style={styles.diagRow}>
            <Text style={styles.diagKey}>Sync Status:</Text>
            <Text style={[styles.diagVal, { color: JCE_COLORS.goldBright, flex: 1, textAlign: 'right' }]}>
              {cockpit.isOnline
                ? 'Retrying location upload automatically'
                : 'Offline — buffering points locally'}
            </Text>
          </View>
        ) : null}

        {showDevDiagnostics ? (
          <>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>Native WakeLock &amp; HTTP:</Text>
              <Text style={styles.diagVal}>
                {cockpit.snapshot.wakeLockHeld ? 'WAKELOCK HELD' : 'IDLE'} •{' '}
                {cockpit.snapshot.lastHttpCode ? `HTTP ${cockpit.snapshot.lastHttpCode}` : '--'}
              </Text>
            </View>
            {cockpit.snapshot.lastError ? (
              <View style={styles.diagRow}>
                <Text style={styles.diagKey}>Debug Status / Error:</Text>
                <Text style={[styles.diagVal, { color: '#FCA5A5', flex: 1, textAlign: 'right' }]}>
                  {cockpit.snapshot.lastError}
                </Text>
              </View>
            ) : null}
            {cockpit.snapshot.debugLog ? (
              <View style={{ marginTop: 8, backgroundColor: '#020617', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#1E293B' }}>
                <Text style={[styles.diagKey, { marginBottom: 4, color: JCE_COLORS.goldBright }]}>
                  NATIVE SERVICE LOG (RECENT EVENTS):
                </Text>
                <Text style={{ fontSize: 10, color: '#CBD5E1', lineHeight: 15 }}>
                  {cockpit.snapshot.debugLog}
                </Text>
              </View>
            ) : null}
          </>
        ) : null}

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

      {isRegistered ? (
        <View style={styles.routePickerCard}>
          <TouchableOpacity
            onPress={() => setShowProfileEdit((v) => !v)}
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Text style={styles.routePickerLabel}>DRIVER PROFILE DETAILS</Text>
            <Text style={{ color: JCE_COLORS.goldBright, fontWeight: '800', fontSize: 12 }}>
              {showProfileEdit ? 'Hide ▲' : 'Edit ▼'}
            </Text>
          </TouchableOpacity>
          {showProfileEdit ? (
            <View style={{ gap: 8, marginTop: 6 }}>
              {profileMsg ? <ErrorBanner message={profileMsg} tone="warning" /> : null}
              <Text style={styles.subPickerLabel}>FULL NAME</Text>
              <TextInput
                style={styles.profileInput}
                value={driverName}
                onChangeText={setDriverName}
                placeholder="Driver Name"
                placeholderTextColor={JCE_COLORS.darkMuted}
              />
              <Text style={styles.subPickerLabel}>MOBILE NUMBER</Text>
              <TextInput
                style={styles.profileInput}
                value={driverPhone}
                onChangeText={setDriverPhone}
                keyboardType="phone-pad"
                placeholder="10-digit mobile"
                placeholderTextColor={JCE_COLORS.darkMuted}
              />
              <Text style={styles.subPickerLabel}>LICENSE / EMPLOYEE ID</Text>
              <TextInput
                style={styles.profileInput}
                value={driverLicense}
                onChangeText={setDriverLicense}
                autoCapitalize="characters"
                placeholder="KA22-..."
                placeholderTextColor={JCE_COLORS.darkMuted}
              />
              <JceButton
                title="Save Driver Profile"
                onPress={handleSaveDriverProfile}
                loading={savingProfile}
                variant="primary"
              />
            </View>
          ) : (
            <Text style={{ fontSize: 12, color: JCE_COLORS.darkMuted }}>
              {lookup.profile?.name} • {lookup.profile?.phone || 'No mobile'} • Bus {lookup.profile?.busId}
            </Text>
          )}
        </View>
      ) : null}

      <View style={styles.routePickerCard}>
        <Text style={styles.routePickerLabel}>CONTACT FLEET MANAGER</Text>
        <Text style={{ fontSize: 12, color: JCE_COLORS.darkMuted }}>
          Need a route update, vehicle check, or emergency dispatch support?
        </Text>
        {systemConfig.adminContactPhone ? (
          <JceButton
            title={`Call ${systemConfig.adminContactPhone}`}
            onPress={() =>
              Linking.openURL(`tel:${systemConfig.adminContactPhone}`).catch(() => {})
            }
            variant="outline"
          />
        ) : null}
        {systemConfig.adminContactEmail ? (
          <JceButton
            title={`Email ${systemConfig.adminContactEmail}`}
            onPress={() =>
              Linking.openURL(`mailto:${systemConfig.adminContactEmail}`).catch(() => {})
            }
            variant="outline"
          />
        ) : null}
      </View>

      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => {
          setDevTapCount((prev) => {
            const next = prev + 1;
            if (next >= 5) {
              setShowDevDiagnostics((v) => !v);
              return 0;
            }
            return next;
          });
        }}
        style={{ alignItems: 'center', paddingVertical: 6 }}
      >
        <Text style={{ fontSize: 11, color: JCE_COLORS.darkMuted }}>
          JCE Driver v2.0.0{showDevDiagnostics ? ' • Diagnostics Unlocked' : ''}
        </Text>
      </TouchableOpacity>

      <AboutDeveloperCard dark appLabel="JCE Driver App" />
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
  subPickerLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.darkMuted,
    letterSpacing: 0.6,
    marginTop: 4,
  },
  directionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  profileInput: {
    minHeight: 42,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
    paddingHorizontal: 12,
    fontSize: 14,
    color: JCE_COLORS.white,
  },
  dropdownField: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  dropdownVal: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.white,
  },
  dropdownMeta: {
    fontSize: 11,
    color: JCE_COLORS.darkMuted,
    marginTop: 2,
  },
  dropdownCaret: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 14, 30, 0.8)',
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  pickerCard: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.xl,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
    padding: JCE_SPACING.lg,
    gap: 10,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  pickerOption: {
    padding: 12,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
    marginBottom: 8,
  },
  pickerOptionActive: {
    borderColor: JCE_COLORS.gold,
    backgroundColor: 'rgba(245, 169, 0, 0.16)',
  },
  pickerOptionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  pickerOptionTitleActive: {
    color: JCE_COLORS.goldBright,
  },
  pickerOptionSub: {
    fontSize: 11,
    color: JCE_COLORS.darkMuted,
    marginTop: 2,
  },
});
