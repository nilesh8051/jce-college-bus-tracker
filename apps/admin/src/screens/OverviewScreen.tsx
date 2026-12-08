import React from 'react';
import {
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
  formatRelativeTime,
  getCalculatedBusStatus,
  StudentProfile,
  SystemConfig,
} from '@jce/common-services';
import {
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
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
  dailyAnalytics: DailyBusAnalytics[];
  selectedDateKey: string;
  systemConfig: SystemConfig;
  nowMs: number;
  onNavigateTab: (tab: 'map' | 'fleet' | 'people' | 'system') => void;
}

export const OverviewScreen: React.FC<OverviewScreenProps> = ({
  buses,
  drivers,
  students,
  dailyAnalytics,
  selectedDateKey,
  systemConfig,
  nowMs,
  onNavigateTab,
}) => {
  const counts = computeAdminOverviewCounts({
    buses,
    drivers,
    students,
    nowMs,
    liveThresholdMs: systemConfig.liveThresholdMs,
    staleThresholdMs: systemConfig.staleThresholdMs,
  });

  const todaySummary = summarizeDailyAnalytics(dailyAnalytics);
  const pendingStudentCount = students.filter(
    (s) => s.approvalStatus === 'pending'
  ).length;
  const pendingDriverCount = drivers.filter(
    (d) => d.approvalStatus === 'pending'
  ).length;
  const totalPending = pendingStudentCount + pendingDriverCount;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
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

      <Text style={styles.sectionTitle}>FLEET &amp; USER OVERVIEW</Text>
      <View style={styles.grid}>
        <MetricCard
          badge="TOTAL BUSES"
          value={counts.totalBuses}
          subtext={`${counts.enabledBuses} enabled in fleet`}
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
          subtext={`${counts.activeDrivers} active accounts`}
          tone="blue"
        />
        <MetricCard
          badge="STUDENTS"
          value={counts.totalStudents}
          subtext={`${counts.activeStudents} active accounts`}
          tone="stale"
        />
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
});
