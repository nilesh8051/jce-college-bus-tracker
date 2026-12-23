import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BusTelemetry,
  DailyBusAnalytics,
  DriverProfile,
  FeedbackEntry,
  formatRelativeTime,
  getCalculatedBusStatus,
  RushDrivingAlert,
  StudentProfile,
  SystemConfig,
  trackAppEvent,
} from '@jce/common-services';
import { resetTransientFleetStates } from '@jce/firebase';
import {
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
  MetricCard,
  StatusChip,
} from '@jce/shared-ui';
import {
  computeAdminOverviewCounts,
  getGpsQualityLabel,
  summarizeDailyAnalytics,
} from '../utils/adminMetrics';

interface OverviewScreenProps {
  buses: BusTelemetry[];
  drivers: DriverProfile[];
  students: StudentProfile[];
  feedbackList?: FeedbackEntry[];
  rushAlerts?: RushDrivingAlert[];
  dailyAnalytics: DailyBusAnalytics[];
  selectedDateKey: string;
  systemConfig: SystemConfig;
  nowMs: number;
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
  onNavigateTab: (tab: 'map' | 'fleet' | 'people' | 'system') => void;
  onOpenRushAlerts?: () => void;
}

export const OverviewScreen: React.FC<OverviewScreenProps> = ({
  buses,
  drivers,
  students,
  feedbackList = [],
  rushAlerts = [],
  dailyAnalytics,
  selectedDateKey,
  systemConfig,
  nowMs,
  onLogAction,
  onNavigateTab,
  onOpenRushAlerts,
}) => {
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);

  const counts = computeAdminOverviewCounts({
    buses,
    drivers,
    students,
    nowMs,
    liveThresholdMs: systemConfig.liveThresholdMs,
    staleThresholdMs: systemConfig.staleThresholdMs,
  });

  const todaySummary = summarizeDailyAnalytics(dailyAnalytics);
  const openFeedbackCount = feedbackList.filter((f) => f.status === 'open').length;
  const liveActiveBuses = buses.filter(
    (b) =>
      getCalculatedBusStatus(
        b,
        nowMs,
        systemConfig.liveThresholdMs,
        systemConfig.staleThresholdMs
      ) === 'live'
  );
  const activeDriversOnTrip = new Set(
    liveActiveBuses.map((b) => b.driverUid).filter(Boolean)
  ).size;
  const idleBusesCount = Math.max(0, counts.totalBuses - counts.liveBuses);

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await resetTransientFleetStates(buses.map((b) => b.busId));
      await onLogAction(
        'FLEET_TRANSIENT_RESET',
        'buses',
        `Reset ${buses.length} buses to offline/idle`
      );
      trackAppEvent('admin', 'fleet_transient_reset', '/overview');
      setShowResetModal(false);
      Alert.alert(
        'Fleet States Reset',
        'All live bus telemetry flags and stuck active trip states were cleared. Registered students, drivers, buses, and routes remain intact.'
      );
    } catch (err) {
      Alert.alert('Reset Failed', (err as Error).message);
    } finally {
      setResetting(false);
    }
  };
  const pendingStudentCount = students.filter(
    (s) => s.approvalStatus === 'pending'
  ).length;
  const pendingDriverCount = drivers.filter(
    (d) => d.approvalStatus === 'pending'
  ).length;
  const totalPending = pendingStudentCount + pendingDriverCount;
  const unreadRushAlerts = rushAlerts.filter((a) => a.status === 'unread');
  const latestUnreadRush = unreadRushAlerts[0];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {unreadRushAlerts.length > 0 && latestUnreadRush ? (
        <TouchableOpacity
          onPress={() => onOpenRushAlerts?.()}
          style={styles.rushBanner}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.rushTitle}>
              🚨 {unreadRushAlerts.length} RUSH DRIVING ALERT
              {unreadRushAlerts.length > 1 ? 'S' : ''}
            </Text>
            <Text style={styles.rushSub}>
              {latestUnreadRush.busId.replace('_', ' ')} ({latestUnreadRush.driverName}) hit{' '}
              {latestUnreadRush.speedKmh} km/h vs {latestUnreadRush.limitKmh} km/h limit
            </Text>
          </View>
          <Text style={styles.pendingCta}>Inspect →</Text>
        </TouchableOpacity>
      ) : null}

      {totalPending > 0 ? (
        <TouchableOpacity
          onPress={() => onNavigateTab('people')}
          style={styles.pendingBanner}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.pendingTitle}>
              {totalPending} PENDING APPROVAL REQUEST
              {totalPending > 1 ? 'S' : ''}
            </Text>
            <Text style={styles.pendingSub}>
              {pendingStudentCount} student(s) • {pendingDriverCount} driver(s) waiting for review
            </Text>
          </View>
          <Text style={styles.pendingCta}>Review →</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>REAL-TIME FLEET DASHBOARD</Text>
        <TouchableOpacity
          onPress={() => setShowResetModal(true)}
          style={styles.resetPill}
        >
          <Text style={styles.resetPillText}>Reset Live State</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.grid}>
        <MetricCard
          badge="TOTAL BUSES"
          value={counts.totalBuses}
          subtext={`${counts.liveBuses} active • ${idleBusesCount} idle`}
          tone="navy"
        />
        <MetricCard
          badge="LIVE BUSES"
          value={counts.liveBuses}
          subtext={`${counts.delayedBuses} delayed • ${counts.offlineBuses} offline`}
          tone="live"
        />
        <MetricCard
          badge="DRIVERS"
          value={counts.totalDrivers}
          subtext={`${activeDriversOnTrip || counts.liveBuses} on trip • ${counts.activeDrivers} approved`}
          tone="blue"
        />
        <MetricCard
          badge="STUDENTS & ISSUES"
          value={counts.totalStudents}
          subtext={`${counts.activeStudents} active • ${openFeedbackCount} open issues`}
          tone="stale"
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          ACTIVE BUSES &amp; DRIVERS NOW ({liveActiveBuses.length})
        </Text>
        {liveActiveBuses.length === 0 ? (
          <Text style={styles.cardSub}>
            No buses currently broadcasting live GPS. All {counts.totalBuses} buses are idle/offline.
          </Text>
        ) : (
          liveActiveBuses.map((b) => (
            <View key={`active-${b.busId}`} style={styles.busRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.busTitle}>
                  {b.name || b.busId} • {b.route || 'No Route'}
                </Text>
                <Text style={styles.busSub}>
                  Driver: {b.driverName || b.driverEmail || 'Driver'} •{' '}
                  {Math.round(b.speed || 0)} km/h
                </Text>
              </View>
              <StatusChip status="live" compact />
            </View>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          REAL TELEMETRY SUMMARY ({selectedDateKey})
        </Text>
        <Text style={styles.cardSub}>
          Computed strictly from recorded driver trips in Firebase.
        </Text>
        <View style={styles.kpiRow}>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiVal}>{todaySummary.totalTrips}</Text>
            <Text style={styles.kpiLabel}>Trips</Text>
          </View>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiVal}>
              {todaySummary.totalDistanceKm.toFixed(1)} km
            </Text>
            <Text style={styles.kpiLabel}>Distance</Text>
          </View>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiVal}>{todaySummary.peakSpeedKmh} km/h</Text>
            <Text style={styles.kpiLabel}>Peak Speed</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>QUICK ACTIONS</Text>
        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={() => onNavigateTab('map')}
            style={styles.actionPill}
          >
            <Text style={styles.actionText}>Live Fleet Map</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onNavigateTab('fleet')}
            style={styles.actionPill}
          >
            <Text style={styles.actionText}>Manage Buses &amp; Routes</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onNavigateTab('people')}
            style={styles.actionPill}
          >
            <Text style={styles.actionText}>Drivers &amp; Students</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onNavigateTab('system')}
            style={styles.actionPill}
          >
            <Text style={styles.actionText}>Analytics, Graphs &amp; System</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>FLEET GPS STATUS</Text>
        {buses.map((b) => {
          const st = getCalculatedBusStatus(
            b,
            nowMs,
            systemConfig.liveThresholdMs,
            systemConfig.staleThresholdMs
          );
          const quality = getGpsQualityLabel(b.accuracy);
          return (
            <View key={b.busId} style={styles.busRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.busTitle}>
                  {b.name || b.busId} • {b.route || 'No Route'}
                </Text>
                <Text style={styles.busSub}>
                  GPS: {quality}
                  {b.accuracy ? ` (±${Math.round(b.accuracy)}m)` : ''} •{' '}
                  {b.timestamp ? formatRelativeTime(b.timestamp, nowMs) : 'No fixes'}
                  {b.indoorTest ? ' • TEST MODE' : ''}
                </Text>
              </View>
              <StatusChip status={st} compact />
            </View>
          );
        })}
      </View>

      <Modal visible={showResetModal} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>Reset Transient Fleet State?</Text>
            <Text style={styles.cardSub}>
              This safely marks all buses offline and clears stuck active driver/trip
              telemetry flags in Firebase (/buses). Registered buses, routes, drivers,
              and students will NOT be deleted.
            </Text>
            <View style={styles.modalBtnRow}>
              <JceButton
                title="Cancel"
                onPress={() => setShowResetModal(false)}
                variant="outline"
                style={{ flex: 1 }}
              />
              <JceButton
                title="Confirm Reset"
                onPress={handleConfirmReset}
                loading={resetting}
                variant="danger"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  content: {
    padding: JCE_SPACING.lg,
    gap: 14,
    paddingBottom: 28,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  cardSub: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCell: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    alignItems: 'center',
  },
  kpiVal: {
    fontSize: 17,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionPill: {
    backgroundColor: JCE_COLORS.blueSubtle,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: 'rgba(37, 99, 235, 0.25)',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
  busRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
  },
  busTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
  },
  busSub: {
    fontSize: 11,
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  pendingBanner: {
    backgroundColor: JCE_COLORS.navy,
    borderRadius: JCE_RADII.lg,
    borderWidth: 1.5,
    borderColor: JCE_COLORS.gold,
    padding: JCE_SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pendingTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.gold,
  },
  pendingSub: {
    fontSize: 11,
    color: JCE_COLORS.darkText,
    marginTop: 2,
  },
  pendingCta: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  resetPill: {
    backgroundColor: JCE_COLORS.dangerBg,
    borderWidth: 1,
    borderColor: JCE_COLORS.danger,
    borderRadius: JCE_RADII.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  resetPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.dangerText,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 14, 30, 0.65)',
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  modalCard: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    gap: 10,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  rushBanner: {
    backgroundColor: '#991B1B',
    borderRadius: JCE_RADII.lg,
    borderWidth: 1.5,
    borderColor: '#EF4444',
    padding: JCE_SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rushTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  rushSub: {
    fontSize: 11,
    color: '#FEE2E2',
    marginTop: 2,
  },
});
