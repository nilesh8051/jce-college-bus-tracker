import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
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
  DEFAULT_RUSH_DRIVING_SETTINGS,
  DriverProfile,
  FeedbackEntry,
  formatRelativeTime,
  RushDrivingAlert,
  RushDrivingSettings,
  StudentProfile,
  SystemConfig,
  trackAppEvent,
  TripRecord,
} from '@jce/common-services';
import {
  clearAllRushDrivingAlerts,
  deleteRushDrivingAlert,
  markRushDrivingAlertRead,
  resolveFeedbackEntry,
  signOutUser,
  updateRushDrivingSettings,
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
  rushSettings?: RushDrivingSettings;
  rushAlerts?: RushDrivingAlert[];
  initialSubTab?: 'analytics' | 'alerts' | 'config';
  selectedTripBusId: string;
  onSelectTripBusId: (busId: string) => void;
  onRefreshTrips: () => Promise<void>;
  onUpdateSystemLocal: (next: SystemConfig) => void;
  onUpdateRushSettingsLocal?: (next: RushDrivingSettings) => void;
  onClearAllRushAlerts?: () => Promise<void>;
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
  rushSettings = DEFAULT_RUSH_DRIVING_SETTINGS,
  rushAlerts = [],
  initialSubTab = 'analytics',
  selectedTripBusId,
  onSelectTripBusId,
  onRefreshTrips,
  onUpdateSystemLocal,
  onUpdateRushSettingsLocal,
  onClearAllRushAlerts,
  onLogAction,
}) => {
  const [subTab, setSubTab] = useState<'analytics' | 'alerts' | 'trips' | 'feedback' | 'config' | 'logs'>(initialSubTab);
  const [clearingAlerts, setClearingAlerts] = useState(false);
  const [rushEnabled, setRushEnabled] = useState(Boolean(rushSettings.enabled));
  const [rushLimitStr, setRushLimitStr] = useState(String(rushSettings.speedLimitKmh || 60));
  const [rushCooldownStr, setRushCooldownStr] = useState(String(rushSettings.cooldownSeconds || 60));
  const [rushDeltaStr, setRushDeltaStr] = useState(
    String(rushSettings.suddenAccelThresholdKmh ?? 25)
  );
  const [savingRush, setSavingRush] = useState(false);
  const [announcement, setAnnouncement] = useState(systemConfig.announcement || '');
  const [feedbackFormUrl, setFeedbackFormUrl] = useState(systemConfig.feedbackFormUrl || '');
  const [adminContactEmail, setAdminContactEmail] = useState(systemConfig.adminContactEmail || '');
  const [adminContactPhone, setAdminContactPhone] = useState(systemConfig.adminContactPhone || '');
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
    setFeedbackFormUrl(systemConfig.feedbackFormUrl || '');
    setAdminContactEmail(systemConfig.adminContactEmail || '');
    setAdminContactPhone(systemConfig.adminContactPhone || '');
    setMaintenance(Boolean(systemConfig.maintenanceMode));
    setLiveSec(String(Math.round((systemConfig.liveThresholdMs || 30000) / 1000)));
    setStaleSec(String(Math.round((systemConfig.staleThresholdMs || 120000) / 1000)));
  }, [systemConfig]);

  useEffect(() => {
    setRushEnabled(Boolean(rushSettings.enabled));
    setRushLimitStr(String(rushSettings.speedLimitKmh || 60));
    setRushCooldownStr(String(rushSettings.cooldownSeconds || 60));
    setRushDeltaStr(String(rushSettings.suddenAccelThresholdKmh ?? 25));
  }, [rushSettings]);

  useEffect(() => {
    if (initialSubTab === 'alerts') {
      setSubTab('alerts');
    }
  }, [initialSubTab]);

  const handleToggleSwitch = async (
    field: 'maintenanceMode',
    nextValue: boolean
  ) => {
    setMaintenance(nextValue);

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
      trackAppEvent('admin', 'admin_config_updated', '/system', { field });
      setFeedback(
        `Maintenance Mode ${nextValue ? 'ENABLED' : 'DISABLED'} live across Student & Driver apps.`
      );
    } catch (err) {
      setMaintenance(!nextValue);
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
        feedbackFormUrl: feedbackFormUrl.trim(),
        adminContactEmail: adminContactEmail.trim(),
        adminContactPhone: adminContactPhone.trim(),
        allowGuestStudentTracking: false,
        maintenanceMode: maintenance,
        liveThresholdMs: liveMs,
        staleThresholdMs: staleMs,
      };
      await updateSystemConfig(updates);
      onUpdateSystemLocal({ ...systemConfig, ...updates, lastUpdated: Date.now() });
      await onLogAction('SYSTEM_CONFIG_UPDATED', 'system', 'Updated contact & feedback config');
      trackAppEvent('admin', 'admin_config_updated', '/system', { section: 'system_config' });
      setFeedback('System configuration saved.');
    } catch (err) {
      Alert.alert('Save Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRushSettings = async () => {
    const speedLimitKmh = Math.min(200, Math.max(10, Number(rushLimitStr) || 60));
    const cooldownSeconds = Math.min(3600, Math.max(10, Number(rushCooldownStr) || 60));
    const deltaKmh = Math.min(100, Math.max(5, Number(rushDeltaStr) || 25));
    setSavingRush(true);
    try {
      const next: RushDrivingSettings = {
        enabled: rushEnabled,
        speedLimitKmh,
        cooldownSeconds,
        suddenAccelThresholdKmh: deltaKmh,
        harshBrakeThresholdKmh: deltaKmh,
        updatedAt: Date.now(),
        updatedBy: adminUid,
      };
      await updateRushDrivingSettings(next);
      onUpdateRushSettingsLocal?.(next);
      await onLogAction(
        'RUSH_DRIVING_LIMITS_UPDATED',
        'safety_settings',
        `enabled=${rushEnabled}, limit=${speedLimitKmh} km/h, cooldown=${cooldownSeconds}s`
      );
      trackAppEvent('admin', 'rush_limits_updated', '/system', { speedLimitKmh });
      setFeedback(`Safety limits updated: ${speedLimitKmh} km/h limit (${rushEnabled ? 'Active' : 'Disabled'}).`);
    } catch (err) {
      Alert.alert('Save Failed', (err as Error).message);
    } finally {
      setSavingRush(false);
    }
  };

  const openFeedbackCount = feedbackList.filter((f) => f.status === 'open').length;
  const unreadAlertCount = rushAlerts.filter((a) => a.status === 'unread').length;

  return (
    <View style={styles.root}>
      <View style={styles.subTabs}>
        {(
          [
            { id: 'analytics', label: 'Stats' },
            {
              id: 'alerts',
              label: unreadAlertCount > 0 ? `Alerts (${unreadAlertCount})` : 'Alerts',
            },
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
        ) : subTab === 'alerts' ? (
          <>
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>
                  RUSH DRIVING ALERTS ({rushAlerts.length})
                </Text>
                {rushAlerts.length > 0 ? (
                  <TouchableOpacity
                    disabled={clearingAlerts}
                    onPress={() => {
                      Alert.alert(
                        'Clear All Rush Driving Alerts?',
                        'This deletes all recorded overspeed & harsh driving alerts.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Clear All',
                            style: 'destructive',
                            onPress: async () => {
                              setClearingAlerts(true);
                              try {
                                if (onClearAllRushAlerts) {
                                  await onClearAllRushAlerts();
                                } else {
                                  await clearAllRushDrivingAlerts();
                                }
                                await onLogAction('RUSH_ALERTS_CLEARED', 'safety_alerts');
                                setFeedback('Cleared all safety alerts.');
                              } catch {
                                Alert.alert(
                                  'Clear Failed',
                                  'Could not clear safety alerts. Please check your internet connection and permissions.'
                                );
                              } finally {
                                setClearingAlerts(false);
                              }
                            },
                          },
                        ]
                      );
                    }}
                  >
                    <Text style={[styles.refreshText, { color: JCE_COLORS.danger, opacity: clearingAlerts ? 0.5 : 1 }]}>
                      {clearingAlerts ? 'Clearing...' : 'Clear All'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.meta}>
                Active Safety Limit: {rushSettings.speedLimitKmh} km/h • Cooldown: {rushSettings.cooldownSeconds}s • {rushSettings.enabled ? 'Monitoring Enabled' : 'Monitoring Paused'}
              </Text>
            </View>

            {rushAlerts.length === 0 ? (
              <EmptyState
                title="No Rush Driving Alerts"
                subtitle="Drivers are currently within configured campus speed limits."
              />
            ) : (
              rushAlerts.map((alert) => {
                const isUnread = alert.status === 'unread';
                const hasCoords =
                  typeof alert.lat === 'number' && typeof alert.lng === 'number';
                return (
                  <View
                    key={alert.id}
                    style={[
                      styles.card,
                      isUnread && {
                        borderColor: JCE_COLORS.danger,
                        borderLeftWidth: 4,
                        backgroundColor: '#FEF2F2',
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>
                        {alert.busId.replace('_', ' ')} • {alert.driverName}
                      </Text>
                      <Text
                        style={[
                          styles.statusText,
                          isUnread && { color: JCE_COLORS.danger },
                        ]}
                      >
                        {isUnread ? 'UNREAD' : 'READ'}
                      </Text>
                    </View>
                    <Text style={[styles.meta, { fontWeight: '800', color: JCE_COLORS.dangerText }]}>
                      Speed: {alert.speedKmh} km/h vs Limit {alert.limitKmh} km/h (
                      {(alert.alertType || 'overspeed').replace('_', ' ').toUpperCase()})
                    </Text>
                    <Text style={styles.time}>
                      {new Date(alert.timestamp).toLocaleString()} ({formatRelativeTime(alert.timestamp)})
                    </Text>
                    <View style={[styles.rowGap, { marginTop: 4 }]}>
                      {hasCoords ? (
                        <JceButton
                          title="Open Location"
                          variant="outline"
                          style={{ flex: 1 }}
                          onPress={() =>
                            Linking.openURL(
                              `https://www.google.com/maps/search/?api=1&query=${alert.lat},${alert.lng}`
                            ).catch(() => {})
                          }
                        />
                      ) : null}
                      {isUnread ? (
                        <JceButton
                          title="Mark Read"
                          variant="primary"
                          style={{ flex: 1 }}
                          onPress={async () => {
                            await markRushDrivingAlertRead(alert.id);
                          }}
                        />
                      ) : (
                        <JceButton
                          title="Clear"
                          variant="danger"
                          style={{ flex: 1 }}
                          onPress={async () => {
                            await deleteRushDrivingAlert(alert.id);
                          }}
                        />
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </>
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
            <Text style={styles.cardTitle}>SAFETY &amp; RUSH DRIVING LIMITS</Text>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Enable Rush Driving Alerts</Text>
              <Switch
                value={rushEnabled}
                onValueChange={setRushEnabled}
                trackColor={{ false: JCE_COLORS.borderStrong, true: JCE_COLORS.danger }}
              />
            </View>
            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>SPEED LIMIT (KM/H)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={rushLimitStr}
                  onChangeText={setRushLimitStr}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>COOLDOWN (SEC)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={rushCooldownStr}
                  onChangeText={setRushCooldownStr}
                />
              </View>
            </View>
            <Text style={styles.label}>HARSH BRAKE / ACCEL DELTA (KM/H PER FIX)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={rushDeltaStr}
              onChangeText={setRushDeltaStr}
            />
            <JceButton
              title="Save Safety Limits"
              onPress={handleSaveRushSettings}
              loading={savingRush}
              variant="primary"
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>SYSTEM CONFIGURATION</Text>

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

            <Text style={styles.label}>FEEDBACK GOOGLE FORM URL</Text>
            <TextInput
              style={styles.input}
              placeholder="https://docs.google.com/forms/..."
              autoCapitalize="none"
              keyboardType="url"
              value={feedbackFormUrl}
              onChangeText={setFeedbackFormUrl}
            />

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
