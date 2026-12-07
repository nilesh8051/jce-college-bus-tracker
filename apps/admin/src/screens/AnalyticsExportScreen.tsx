import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  BusTelemetry,
  DailyBusAnalytics,
  DriverProfile,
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

      <View style={styles.card}>
        <Text style={styles.cardTitle}>EXPORT REAL-DATA CSV REPORTS</Text>
        <Text style={styles.sub}>
          Generates RFC-4180 CSV files directly from recorded Firebase data and
          opens Android Share / Save.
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

      <View style={styles.card}>
        <Text style={styles.cardTitle}>7-DAY REAL FLEET TREND (IST)</Text>
        <Text style={styles.sub}>
          Pre-aggregated daily rollups from /analytics/daily (zero fake metrics).
        </Text>

        {!hasAnyRecordedTrips ? (
          <EmptyState
            title="No Recorded Trips in Last 7 Days"
            subtitle="Once drivers complete trips in the Driver app, real distance, duration, and trip counts appear here automatically."
          />
        ) : (
          dailyTrend.map((day) => (
            <View key={day.date} style={styles.row}>
              <Text style={styles.rowPrimary}>{day.date}</Text>
              <Text style={styles.rowMeta}>
                {day.tripCount} trips • {day.totalDistanceKm} km •{' '}
                {day.activeBusCount} buses
              </Text>
            </View>
          ))
        )}

        <JceButton
          title="Refresh Real Analytics"
          onPress={onRefresh}
          variant="outline"
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>PER-BUS 7-DAY PERFORMANCE</Text>
        {perBus.map((row) => (
          <View key={row.busId} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowPrimary}>
                {row.busName} • {row.route}
              </Text>
              <Text style={styles.rowMeta}>
                Trips: {row.tripCount} • Distance: {row.totalDistanceKm} km • Avg:{' '}
                {row.avgDistancePerTripKm} km/trip • Peak: {row.maxSpeedKmh} km/h
              </Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>REGISTERED STUDENT BUS DEMAND</Text>
        {studentDemand.map((d) => (
          <View key={d.busId} style={styles.row}>
            <Text style={styles.rowPrimary}>
              {d.busId.replace('_', ' ')} ({d.route})
            </Text>
            <Text style={styles.rowCount}>{d.studentCount} students</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    gap: 12,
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
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  sub: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    lineHeight: 17,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
    gap: 8,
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
    marginTop: 2,
  },
  rowCount: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
});
