import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  BusTelemetry,
  DailyBusAnalytics,
  DriverProfile,
  getCalculatedBusStatus,
  StudentProfile,
  TripRecord,
} from '@jce/common-services';
import {
  EmptyState,
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
  MetricCard,
} from '@jce/shared-ui';
import { exportCsvFile } from '../services/csvExport';
import {
  buildDailyTrendSummary,
  buildPerBusAnalyticsBreakdown,
  buildStudentBusDemand,
  generateDailyAnalyticsCsv,
  generateFleetRosterCsv,
  generateStudentsCsv,
  generateTripsCsv,
  getRecentIstDateKeys,
} from '../utils/analyticsReports';

interface AnalyticsExportScreenProps {
  buses: BusTelemetry[];
  drivers: DriverProfile[];
  students: StudentProfile[];
  weeklyAnalytics: DailyBusAnalytics[];
  recentTrips: TripRecord[];
  onRefresh: () => Promise<void>;
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
}

export const AnalyticsExportScreen: React.FC<AnalyticsExportScreenProps> = ({
  buses,
  drivers,
  students,
  weeklyAnalytics,
  recentTrips,
  onRefresh,
  onLogAction,
}) => {
  const [exporting, setExporting] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const dateKeys = getRecentIstDateKeys(7);
  const dailyTrend = buildDailyTrendSummary(dateKeys, weeklyAnalytics);
  const perBus = buildPerBusAnalyticsBreakdown(buses, weeklyAnalytics);
  const studentDemand = buildStudentBusDemand(buses, students);

  const hasAnyRecordedTrips = weeklyAnalytics.some((a) => a.tripCount > 0);
  const total7dTrips = dailyTrend.reduce((acc, d) => acc + d.tripCount, 0);
  const total7dDistKm = Number(
    dailyTrend.reduce((acc, d) => acc + d.totalDistanceKm, 0).toFixed(1)
  );
  const peakSpeed7d = Math.max(
    0,
    ...perBus.map((b) => b.maxSpeedKmh),
    ...recentTrips.map((t) => t.maxSpeedKmh || 0)
  );
  const avgDistPerTrip =
    total7dTrips > 0 ? (total7dDistKm / total7dTrips).toFixed(1) : '0.0';
  const approvedStudentsCount = students.filter(
    (s) => s.active && s.approvalStatus !== 'pending' && s.approvalStatus !== 'rejected'
  ).length;
  const pendingCount =
    students.filter((s) => s.approvalStatus === 'pending').length +
    drivers.filter((d) => d.approvalStatus === 'pending').length;

  const nowMs = Date.now();
  const liveBusCount = buses.filter(
    (b) => getCalculatedBusStatus(b, nowMs) === 'live'
  ).length;
  const delayedBusCount = buses.filter(
    (b) => getCalculatedBusStatus(b, nowMs) === 'stale'
  ).length;
  const offlineBusCount = Math.max(
    0,
    buses.length - liveBusCount - delayedBusCount
  );

  const maxDailyDistance = Math.max(
    1,
    ...dailyTrend.map((d) => d.totalDistanceKm)
  );
  const maxDailyTrips = Math.max(1, ...dailyTrend.map((d) => d.tripCount));
  const maxBusDistance = Math.max(1, ...perBus.map((b) => b.totalDistanceKm));
  const maxStudentDemand = Math.max(
    1,
    ...studentDemand.map((d) => d.studentCount)
  );

  const runExport = async (
    label: string,
    filename: string,
    content: string,
    rowCount: number
  ) => {
    setExporting(label);
    setStatusMsg(null);
    try {
      const uri = await exportCsvFile(filename, content);
      await onLogAction('REPORT_EXPORTED', filename, `${rowCount} rows`);
      setStatusMsg(`Exported ${filename} (${rowCount} rows). Saved to: ${uri}`);
    } catch (err) {
      Alert.alert('Export Failed', (err as Error).message);
    } finally {
      setExporting(null);
    }
  };

  return (
    <View style={styles.root}>
      {statusMsg ? <ErrorBanner message={statusMsg} tone="warning" /> : null}

      {/* Top KPI Numbers Grid */}
      <View style={styles.kpiGrid}>
        <MetricCard
          badge="7D TRIPS"
          value={total7dTrips}
          subtext={`Avg ${avgDistPerTrip} km/trip`}
          tone="navy"
        />
        <MetricCard
          badge="7D DISTANCE"
          value={`${total7dDistKm}`}
          subtext="Total km tracked"
          tone="live"
        />
        <MetricCard
          badge="PEAK SPEED"
          value={peakSpeed7d}
          subtext="km/h across fleet"
          tone="stale"
        />
        <MetricCard
          badge="STUDENTS"
          value={approvedStudentsCount}
          subtext={`${pendingCount} pending approvals`}
          tone="blue"
        />
      </View>

      {/* Live Fleet Composition Stacked Meter */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>LIVE FLEET STATUS BREAKDOWN</Text>
        <View style={styles.stackedBar}>
          {liveBusCount > 0 ? (
            <View
              style={{
                flex: liveBusCount,
                backgroundColor: JCE_COLORS.live,
                height: '100%',
              }}
            />
          ) : null}
          {delayedBusCount > 0 ? (
            <View
              style={{
                flex: delayedBusCount,
                backgroundColor: JCE_COLORS.stale,
                height: '100%',
              }}
            />
          ) : null}
          {offlineBusCount > 0 ? (
            <View
              style={{
                flex: offlineBusCount,
                backgroundColor: JCE_COLORS.offline,
                height: '100%',
              }}
            />
          ) : null}
        </View>
        <View style={styles.legendRow}>
          <Text style={[styles.legendItem, { color: JCE_COLORS.liveText }]}>
            ● Live: {liveBusCount}
          </Text>
          <Text style={[styles.legendItem, { color: JCE_COLORS.staleText }]}>
            ● Delayed: {delayedBusCount}
          </Text>
          <Text style={[styles.legendItem, { color: JCE_COLORS.offlineText }]}>
            ● Offline: {offlineBusCount}
          </Text>
        </View>
      </View>

      {/* 7-Day Vertical Bar Chart */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>7-DAY TRIPS &amp; DISTANCE CHART (IST)</Text>
        <Text style={styles.sub}>
          Real daily trip volume &amp; distance rollups recorded in Firebase.
        </Text>

        {!hasAnyRecordedTrips ? (
          <EmptyState
            title="No Recorded Trips in Last 7 Days"
            subtitle="As drivers start & stop trips, daily bar graphs populate automatically."
          />
        ) : (
          <View style={styles.chartColumnsWrap}>
            {[...dailyTrend].reverse().map((day) => {
              const barPct = Math.max(
                8,
                Math.round(
                  ((day.totalDistanceKm > 0
                    ? day.totalDistanceKm / maxDailyDistance
                    : day.tripCount / maxDailyTrips) *
                    100)
                )
              );
              return (
                <View key={day.date} style={styles.chartCol}>
                  <Text style={styles.chartTopVal}>
                    {day.totalDistanceKm > 0
                      ? `${day.totalDistanceKm}k`
                      : `${day.tripCount}`}
                  </Text>
                  <View style={styles.chartBarTrack}>
                    <View
                      style={[
                        styles.chartBarFill,
                        { height: `${barPct}%` },
                      ]}
                    />
                  </View>
                  <Text style={styles.chartDate}>{day.date.slice(5)}</Text>
                  <Text style={styles.chartTrips}>{day.tripCount}t</Text>
                </View>
              );
            })}
          </View>
        )}

        <JceButton
          title="Refresh Real Analytics"
          onPress={onRefresh}
          variant="outline"
        />
      </View>

      {/* Per-Bus Horizontal Bar Graph */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>PER-BUS DISTANCE GRAPH (7 DAYS)</Text>
        {perBus.map((row) => {
          const pct = Math.max(
            4,
            Math.round((row.totalDistanceKm / maxBusDistance) * 100)
          );
          return (
            <View key={row.busId} style={styles.barMetricRow}>
              <View style={styles.barMetricTop}>
                <Text style={styles.rowPrimary}>
                  {row.busName} • {row.route}
                </Text>
                <Text style={styles.rowCount}>
                  {row.totalDistanceKm} km ({row.tripCount} trips)
                </Text>
              </View>
              <View style={styles.hBarTrack}>
                <View
                  style={[
                    styles.hBarFillGold,
                    { width: row.totalDistanceKm > 0 ? `${pct}%` : '2%' },
                  ]}
                />
              </View>
              <Text style={styles.rowMeta}>
                Avg: {row.avgDistancePerTripKm} km/trip • Peak Speed:{' '}
                {row.maxSpeedKmh} km/h
              </Text>
            </View>
          );
        })}
      </View>

      {/* Registered Student Demand Bar Chart */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>STUDENT DEMAND PER BUS ROUTE</Text>
        {studentDemand.map((d) => {
          const pct = Math.max(
            4,
            Math.round((d.studentCount / maxStudentDemand) * 100)
          );
          return (
            <View key={d.busId} style={styles.barMetricRow}>
              <View style={styles.barMetricTop}>
                <Text style={styles.rowPrimary}>
                  {d.busId.replace('_', ' ')} ({d.route})
                </Text>
                <Text style={styles.rowCount}>{d.studentCount} students</Text>
              </View>
              <View style={styles.hBarTrack}>
                <View
                  style={[
                    styles.hBarFillBlue,
                    { width: d.studentCount > 0 ? `${pct}%` : '2%' },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>

      {/* CSV Exports */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>EXPORT REAL-DATA CSV REPORTS</Text>
        <Text style={styles.sub}>
          Generates RFC-4180 CSV files directly from Firebase data and opens
          Android Share / Save.
        </Text>

        <JceButton
          title={`Export Trips CSV (${recentTrips.length} rows)`}
          onPress={() =>
            runExport(
              'trips',
              `jce-trips-${dateKeys[0]}.csv`,
              generateTripsCsv(recentTrips),
              recentTrips.length
            )
          }
          loading={exporting === 'trips'}
          variant="primary"
        />

        <JceButton
          title={`Export 7-Day Fleet Analytics CSV (${weeklyAnalytics.length} rows)`}
          onPress={() =>
            runExport(
              'analytics',
              `jce-daily-analytics-${dateKeys[0]}.csv`,
              generateDailyAnalyticsCsv(weeklyAnalytics),
              weeklyAnalytics.length
            )
          }
          loading={exporting === 'analytics'}
          variant="gold"
        />

        <JceButton
          title={`Export Bus & Driver Roster CSV (${buses.length} buses)`}
          onPress={() =>
            runExport(
              'roster',
              `jce-fleet-roster-${dateKeys[0]}.csv`,
              generateFleetRosterCsv(buses, drivers),
              buses.length
            )
          }
          loading={exporting === 'roster'}
          variant="outline"
        />

        <JceButton
          title={`Export Registered Students CSV (${students.length} students)`}
          onPress={() =>
            runExport(
              'students',
              `jce-students-${dateKeys[0]}.csv`,
              generateStudentsCsv(students),
              students.length
            )
          }
          loading={exporting === 'students'}
          variant="outline"
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    gap: 12,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.navy,
    letterSpacing: 0.4,
  },
  sub: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    lineHeight: 17,
  },
  stackedBar: {
    flexDirection: 'row',
    height: 14,
    borderRadius: JCE_RADII.full,
    overflow: 'hidden',
    backgroundColor: JCE_COLORS.bgSubtle,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  legendItem: {
    fontSize: 12,
    fontWeight: '800',
  },
  chartColumnsWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 150,
    paddingTop: 12,
    paddingHorizontal: 4,
    gap: 6,
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  chartTopVal: {
    fontSize: 9,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  chartBarTrack: {
    width: '72%',
    height: 84,
    backgroundColor: JCE_COLORS.bgSubtle,
    borderRadius: JCE_RADII.sm,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBarFill: {
    width: '100%',
    backgroundColor: JCE_COLORS.blueLight,
    borderRadius: JCE_RADII.sm,
  },
  chartDate: {
    fontSize: 10,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
  chartTrips: {
    fontSize: 9,
    fontWeight: '800',
    color: JCE_COLORS.textMuted,
  },
  barMetricRow: {
    gap: 4,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
  },
  barMetricTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hBarTrack: {
    height: 9,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.bgSubtle,
    overflow: 'hidden',
  },
  hBarFillGold: {
    height: '100%',
    backgroundColor: JCE_COLORS.gold,
    borderRadius: JCE_RADII.full,
  },
  hBarFillBlue: {
    height: '100%',
    backgroundColor: JCE_COLORS.blueLight,
    borderRadius: JCE_RADII.full,
  },
  rowPrimary: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
  },
  rowMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
  },
  rowCount: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
});
