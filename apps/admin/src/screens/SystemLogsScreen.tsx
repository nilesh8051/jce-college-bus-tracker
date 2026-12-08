import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AuditLogEntry,
  BusTelemetry,
  DailyBusAnalytics,
  DriverProfile,
  FeedbackEntry,
  formatRelativeTime,
  StudentProfile,
  SystemConfig,
  trackAppEvent,
  TripRecord,
} from '@jce/common-services';
import {
  resolveFeedbackEntry,
  signOutUser,
  updateSystemConfig,
} from '@jce/firebase';
import {
  AboutDeveloperCard,
  EmptyState,
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';
import { summarizeTrips } from '../utils/adminMetrics';
import { AnalyticsExportScreen } from './AnalyticsExportScreen';

interface SystemLogsScreenProps {
  adminUid: string;
  buses: BusTelemetry[];
  drivers: DriverProfile[];
  students: StudentProfile[];
  recentTrips: TripRecord[];
  dailyAnalytics: DailyBusAnalytics[];
  weeklyAnalytics: DailyBusAnalytics[];
  auditLogs: AuditLogEntry[];
  feedbackList: FeedbackEntry[];
  systemConfig: SystemConfig;
  selectedTripBusId: string;
  onSelectTripBusId: (busId: string) => void;
  onRefreshTrips: () => Promise<void>;
  onUpdateSystemLocal: (next: SystemConfig) => void;
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
}

export const SystemLogsScreen: React.FC<SystemLogsScreenProps> = ({
  adminUid,
  buses,
  drivers,
  students,
  recentTrips,
  weeklyAnalytics,
  auditLogs,
  feedbackList,
  systemConfig,
  selectedTripBusId,
  onSelectTripBusId,
  onRefreshTrips,
  onUpdateSystemLocal,
  onLogAction,
}) => {
  const [subTab, setSubTab] = useState<'analytics' | 'trips' | 'feedback' | 'config' | 'logs'>('analytics');
  const [announcement, setAnnouncement] = useState(systemConfig.announcement || '');
  const [adminContactEmail, setAdminContactEmail] = useState(systemConfig.adminContactEmail || '');
  const [adminContactPhone, setAdminContactPhone] = useState(systemConfig.adminContactPhone || '');
  const [allowGuest, setAllowGuest] = useState(
    systemConfig.allowGuestStudentTracking !== false
  );
  const [maintenance, setMaintenance] = useState(
    Boolean(systemConfig.maintenanceMode)
  );
  const [liveSec, setLiveSec] = useState(
    String(Math.round((systemConfig.liveThresholdMs || 30000) / 1000))
  );
  const [staleSec, setStaleSec] = useState(
    String(Math.round((systemConfig.staleThresholdMs || 120000) / 1000))
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setAnnouncement(systemConfig.announcement || '');
    setAdminContactEmail(systemConfig.adminContactEmail || '');
    setAdminContactPhone(systemConfig.adminContactPhone || '');
    setAllowGuest(systemConfig.allowGuestStudentTracking !== false);
    setMaintenance(Boolean(systemConfig.maintenanceMode));
    setLiveSec(String(Math.round((systemConfig.liveThresholdMs || 30000) / 1000)));
    setStaleSec(String(Math.round((systemConfig.staleThresholdMs || 120000) / 1000)));
  }, [systemConfig]);

  const handleToggleSwitch = async (
    field: 'maintenanceMode' | 'allowGuestStudentTracking',
    nextValue: boolean
  ) => {
    if (field === 'maintenanceMode') {
      setMaintenance(nextValue);
    } else {
      setAllowGuest(nextValue);
    }

    try {
      const updates: Partial<SystemConfig> = { [field]: nextValue };
      await updateSystemConfig(updates);
      onUpdateSystemLocal({
        ...systemConfig,
        ...updates,
        lastUpdated: Date.now(),
      });
      await onLogAction(
        'SYSTEM_CONFIG_UPDATED',
        'system',
        `${field}=${nextValue}`
      );
      setFeedback(
        field === 'maintenanceMode'
          ? `Maintenance Mode ${nextValue ? 'ENABLED' : 'DISABLED'} live across Student & Driver apps.`
          : `Student Guest Tracking ${nextValue ? 'enabled' : 'disabled'}.`
      );
    } catch (err) {
      // Roll back switch on error
      if (field === 'maintenanceMode') {
        setMaintenance(!nextValue);
      } else {
        setAllowGuest(!nextValue);
      }
      Alert.alert('Update Failed', (err as Error).message);
    }
  };

  const tripSummary = summarizeTrips(recentTrips);

  const handleSaveSystem = async () => {
    const liveMs = Math.max(10, Number(liveSec) || 30) * 1000;
    const staleMs = Math.max(liveMs / 1000 + 15, Number(staleSec) || 120) * 1000;

    setSaving(true);
    try {
      const updates: Partial<SystemConfig> = {
        announcement: announcement.trim(),
        adminContactEmail: adminContactEmail.trim(),
        adminContactPhone: adminContactPhone.trim(),
        allowGuestStudentTracking: allowGuest,
        maintenanceMode: maintenance,
        liveThresholdMs: liveMs,
        staleThresholdMs: staleMs,
      };
      await updateSystemConfig(updates);
      onUpdateSystemLocal({ ...systemConfig, ...updates, lastUpdated: Date.now() });
      await onLogAction('SYSTEM_CONFIG_UPDATED', 'system', `Guest=${allowGuest}`);
      setFeedback('System configuration saved.');
    } catch (err) {
      Alert.alert('Save Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const openFeedbackCount = feedbackList.filter((f) => f.status === 'open').length;

  return (
    <View style={styles.root}>
      <View style={styles.subTabs}>
        {(
          [
            { id: 'analytics', label: 'Stats' },
            { id: 'trips', label: 'Trips' },
            {
              id: 'feedback',
              label: openFeedbackCount > 0 ? `Issues (${openFeedbackCount})` : 'Issues',
            },
            { id: 'config', label: 'Config' },
            { id: 'logs', label: 'Logs' },
          ] as const
        ).map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.subTab, subTab === t.id && styles.subTabActive]}
            onPress={() => setSubTab(t.id)}
          >
            <Text
              style={[
                styles.subTabText,
                subTab === t.id && styles.subTabTextActive,
              ]}
            >
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? <ErrorBanner message={feedback} tone="warning" /> : null}

        {subTab === 'analytics' ? (
          <AnalyticsExportScreen
            buses={buses}
            drivers={drivers}
            students={students}
            weeklyAnalytics={weeklyAnalytics}
            recentTrips={recentTrips}
            onRefresh={onRefreshTrips}
            onLogAction={onLogAction}
          />
        ) : subTab === 'trips' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {['ALL', ...buses.map((b) => b.busId)].map((id) => {
                const active = selectedTripBusId === id;
                return (
                  <TouchableOpacity
                    key={id}
                    onPress={() => onSelectTripBusId(id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {id === 'ALL' ? 'All Buses' : id.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>RECORDED TRIP SUMMARY</Text>
                <TouchableOpacity onPress={onRefreshTrips}>
                  <Text style={styles.refreshText}>Refresh</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.meta}>
                Trips: {tripSummary.totalTrips} • Total Distance:{' '}
                {tripSummary.totalDistanceKm.toFixed(2)} km • Peak Speed:{' '}
                {tripSummary.peakSpeedKmh} km/h
              </Text>
            </View>

            {recentTrips.length === 0 ? (
              <EmptyState
                title="No Trips Recorded Yet"
                subtitle="Real trip history appears automatically when drivers start and stop trips."
              />
            ) : (
              recentTrips.map((t) => (
                <View key={t.tripId} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {t.busId} • {t.routeName || 'Route'}
                    </Text>
                    <Text style={styles.statusText}>
                      {t.status.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.meta}>
                    Driver: {t.driverEmail || t.driverUid}
                  </Text>
                  <Text style={styles.meta}>
                    Distance: {t.distanceKm.toFixed(2)} km • Max Speed:{' '}
                    {t.maxSpeedKmh} km/h • Points: {t.pointsUploaded} (Offline
                    synced: {t.offlineSyncedCount})
                  </Text>
                  <Text style={styles.time}>
                    Started: {new Date(t.startTime).toLocaleString()}
                  </Text>
                </View>
              ))
            )}
          </>
        ) : subTab === 'feedback' ? (
          feedbackList.length === 0 ? (
            <EmptyState
              title="No Student Feedback Yet"
              subtitle="Route issues, timing complaints, and app suggestions submitted by students appear here."
            />
          ) : (
            feedbackList.map((item, idx) => (
              <View key={item.id || `${item.uid}-${idx}`} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    [{item.category}] {item.name}
                  </Text>
                  <Text style={styles.statusText}>
                    {item.status.toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {item.usn ? `USN: ${item.usn} • ` : ''}
                  {item.busId ? `Bus: ${item.busId} • ` : ''}
                  {item.email || ''}
                </Text>
                <Text style={[styles.meta, { color: JCE_COLORS.textPrimary, fontWeight: '600' }]}>
                  {item.message}
                </Text>
                <Text style={styles.time}>
                  Submitted {item.createdAt ? formatRelativeTime(item.createdAt) : 'recently'}
                </Text>
                {item.status === 'open' && item.id ? (
                  <JceButton
                    title="Mark Resolved"
                    variant="outline"
                    onPress={async () => {
                      if (!item.id) return;
                      await resolveFeedbackEntry(item.id, adminUid);
                      trackAppEvent('admin', 'complaint_resolved', '/feedback');
                      await onLogAction('FEEDBACK_RESOLVED', item.id, item.name);
                      setFeedback(`Marked feedback from ${item.name} as resolved.`);
                    }}
                  />
                ) : null}
              </View>
            ))
          )
        ) : subTab === 'config' ? (
          <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>SYSTEM CONFIGURATION</Text>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>
                Allow Student Guest Quick Track
              </Text>
              <Switch
                value={allowGuest}
                onValueChange={(val) =>
                  handleToggleSwitch('allowGuestStudentTracking', val)
                }
                trackColor={{ false: JCE_COLORS.borderStrong, true: JCE_COLORS.live }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Maintenance Mode</Text>
              <Switch
                value={maintenance}
                onValueChange={(val) =>
                  handleToggleSwitch('maintenanceMode', val)
                }
                trackColor={{ false: JCE_COLORS.borderStrong, true: JCE_COLORS.danger }}
              />
            </View>

            <Text style={styles.label}>CAMPUS ANNOUNCEMENT BANNER</Text>
            <TextInput
              style={styles.input}
              placeholder="Optional announcement shown in Student app"
              value={announcement}
              onChangeText={setAnnouncement}
            />

            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>ADMIN CONTACT EMAIL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="transport@jce.ac.in"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={adminContactEmail}
                  onChangeText={setAdminContactEmail}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>ADMIN HELPLINE PHONE</Text>
                <TextInput
                  style={styles.input}
                  placeholder="+91 831..."
                  keyboardType="phone-pad"
                  value={adminContactPhone}
                  onChangeText={setAdminContactPhone}
                />
              </View>
            </View>

            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>LIVE THRESHOLD (SEC)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={liveSec}
                  onChangeText={setLiveSec}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>STALE THRESHOLD (SEC)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={staleSec}
                  onChangeText={setStaleSec}
                />
              </View>
            </View>

            <JceButton
              title="Save System Configuration"
              onPress={handleSaveSystem}
              loading={saving}
              variant="primary"
            />
            <JceButton
              title="Sign Out of Admin App"
              onPress={() => signOutUser()}
              variant="danger"
            />
          </View>
          <AboutDeveloperCard appLabel="JCE Fleet Admin" />
          </>
        ) : auditLogs.length === 0 ? (
          <EmptyState
            title="No Audit Logs Yet"
            subtitle="Admin changes to buses, routes, drivers, and system config are logged here."
          />
        ) : (
          auditLogs.map((log, i) => (
            <View key={log.id || `${log.timestamp}-${i}`} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{log.action}</Text>
                <Text style={styles.time}>
                  {formatRelativeTime(log.timestamp)}
                </Text>
              </View>
              <Text style={styles.meta}>Target: {log.target}</Text>
              {log.details ? (
                <Text style={styles.meta}>Details: {log.details}</Text>
              ) : null}
              <Text style={styles.time}>
                By: {log.actorEmail || log.actorUid}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  subTabs: {
    flexDirection: 'row',
    backgroundColor: JCE_COLORS.white,
    padding: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
  },
  subTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    backgroundColor: JCE_COLORS.bgSubtle,
  },
  subTabActive: {
    backgroundColor: JCE_COLORS.navy,
  },
  subTabText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
  },
  subTabTextActive: {
    color: JCE_COLORS.gold,
  },
  content: {
    padding: JCE_SPACING.lg,
    gap: 12,
    paddingBottom: 28,
  },
  chipsRow: {
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.white,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  chipActive: {
    backgroundColor: JCE_COLORS.navy,
    borderColor: JCE_COLORS.navy,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
  chipTextActive: {
    color: JCE_COLORS.gold,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  refreshText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
  meta: {
    fontSize: 12,
    color: JCE_COLORS.textSecondary,
  },
  time: {
    fontSize: 11,
    color: JCE_COLORS.textMuted,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
    marginTop: 4,
  },
  input: {
    minHeight: 42,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
  },
});
