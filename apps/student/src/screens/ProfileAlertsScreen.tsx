import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  BusTelemetry,
  INITIAL_BUSES,
  RouteDefinition,
  StudentProfile,
} from '@jce/common-services';
import { signOutUser, updateStudentProfile } from '@jce/firebase';
import {
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';
import { AlertPreferences } from '../hooks/useStudentTransitData';

const JCE_BRANCHES = [
  'CSE',
  'ISE',
  'ECE',
  'AIML',
  'ME',
  'CIVIL',
  'MBA',
  'MCA',
  'OTHER',
];

interface ProfileAlertsScreenProps {
  isGuest: boolean;
  studentProfile: StudentProfile | null;
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  userEmail: string | null;
  alertPrefs: AlertPreferences;
  onUpdateAlertPrefs: (next: AlertPreferences) => void;
  onRequestSignIn: () => void;
  onProfileSaved: (updated: Partial<StudentProfile>) => void;
}

export const ProfileAlertsScreen: React.FC<ProfileAlertsScreenProps> = ({
  isGuest,
  studentProfile,
  buses,
  routesMap,
  userEmail,
  alertPrefs,
  onUpdateAlertPrefs,
  onRequestSignIn,
  onProfileSaved,
}) => {
  const [name, setName] = useState(studentProfile?.name || '');
  const [usn, setUsn] = useState(studentProfile?.usn || '');
  const [phone, setPhone] = useState(studentProfile?.phone || '');
  const [branch, setBranch] = useState(studentProfile?.branch || 'CSE');
  const [preferredBusId, setPreferredBusId] = useState(
    studentProfile?.preferredBusId || alertPrefs.busId || 'BUS_01'
  );
  const [preferredStop, setPreferredStop] = useState(
    studentProfile?.preferredStop || ''
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!studentProfile) return;
    setName(studentProfile.name || '');
    setUsn(studentProfile.usn || '');
    setPhone(studentProfile.phone || '');
    setBranch(studentProfile.branch || 'CSE');
    setPreferredBusId(studentProfile.preferredBusId || 'BUS_01');
    setPreferredStop(studentProfile.preferredStop || '');
  }, [studentProfile]);

  const busOptions =
    buses.length > 0
      ? buses.map((b) => ({
          id: b.busId,
          name: b.name || b.busId,
          route: b.route || 'Route',
        }))
      : INITIAL_BUSES;

  const selectedBusObj = busOptions.find((b) => b.id === preferredBusId);
  const availableStops = routesMap[preferredBusId]?.stops || [];

  const toggleAlerts = async (val: boolean) => {
    if (val) {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') {
        setFeedback(
          'Notification permission denied. Enable notifications in Android Settings.'
        );
        return;
      }
    }
    onUpdateAlertPrefs({ ...alertPrefs, enabled: val });
  };

  const handleSaveProfile = async () => {
    if (!studentProfile) return;
    if (!name.trim()) {
      setFeedback('Full name cannot be empty.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const updates: Partial<StudentProfile> = {
        name: name.trim(),
        usn: usn.trim().toUpperCase(),
        phone: phone.trim(),
        branch: branch.trim(),
        preferredBusId,
        preferredStop: preferredStop.trim(),
      };
      await updateStudentProfile(studentProfile.uid, updates);
      onProfileSaved(updates);
      onUpdateAlertPrefs({ ...alertPrefs, busId: preferredBusId });
      setFeedback('Student Transit Pass & profile details updated.');
    } catch (err) {
      setFeedback((err as Error).message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const initials = (studentProfile?.name || userEmail || 'JS')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const memberSince =
    studentProfile?.createdAt && studentProfile.createdAt > 0
      ? new Date(studentProfile.createdAt).toLocaleDateString()
      : 'Active Member';

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* SaaS Digital Student Transit Pass Hero */}
      {!isGuest && studentProfile ? (
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initials || 'JS'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.verifiedRow}>
                <View style={styles.verifiedPill}>
                  <Text style={styles.verifiedPillText}>
                    {studentProfile.active !== false ? 'VERIFIED PASS' : 'SUSPENDED'}
                  </Text>
                </View>
                {branch ? (
                  <View style={styles.branchPill}>
                    <Text style={styles.branchPillText}>{branch}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.heroName}>{studentProfile.name}</Text>
              <Text style={styles.heroEmail}>
                {studentProfile.email || userEmail}
              </Text>
            </View>
          </View>

          <View style={styles.heroStatsGrid}>
            <View style={styles.heroStatCell}>
              <Text style={styles.heroStatLabel}>USN / ID</Text>
              <Text style={styles.heroStatValue}>
                {studentProfile.usn || '--'}
              </Text>
            </View>
            <View style={styles.heroStatCell}>
              <Text style={styles.heroStatLabel}>ASSIGNED BUS</Text>
              <Text style={styles.heroStatValueGold}>
                {preferredBusId.replace('_', ' ')}
              </Text>
            </View>
            <View style={styles.heroStatCell}>
              <Text style={styles.heroStatLabel}>MOBILE</Text>
              <Text style={styles.heroStatValue}>
                {studentProfile.phone || '--'}
              </Text>
            </View>
          </View>

          <View style={styles.heroFooter}>
            <Text style={styles.heroFooterText}>
              Route: {selectedBusObj?.route || 'Campus Route'}
              {preferredStop ? ` • Stop: ${preferredStop}` : ''}
            </Text>
            <Text style={styles.heroFooterMeta}>Joined {memberSince}</Text>
          </View>
        </View>
      ) : null}

      {/* Student Details Form Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>STUDENT PROFILE &amp; TRANSIT SETTINGS</Text>
        {isGuest ? (
          <>
            <Text style={styles.sectionSub}>
              You are browsing in Guest Quick Track mode. Sign in or register a
              verified JCE student account to unlock your digital transit pass.
            </Text>
            <JceButton
              title="Sign In / Register Student Account"
              onPress={onRequestSignIn}
              variant="primary"
            />
          </>
        ) : (
          <>
            {feedback ? <ErrorBanner message={feedback} tone="warning" /> : null}

            <Text style={styles.label}>FULL NAME</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Your full name"
            />

            <View style={styles.twoColRow}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>USN / COLLEGE ID</Text>
                <TextInput
                  style={styles.input}
                  value={usn}
                  onChangeText={setUsn}
                  placeholder="e.g. 2JI23CS045"
                  autoCapitalize="characters"
                />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>MOBILE NUMBER</Text>
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="10-digit phone"
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            <Text style={styles.label}>BRANCH / DEPARTMENT</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {JCE_BRANCHES.map((br) => {
                const active = branch === br;
                return (
                  <TouchableOpacity
                    key={br}
                    onPress={() => setBranch(br)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {br}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>PREFERRED BUS &amp; ROUTE</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {busOptions.map((b) => {
                const active = preferredBusId === b.id;
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => {
                      setPreferredBusId(b.id);
                      setPreferredStop('');
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {b.name} ({b.route})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {availableStops.length > 0 ? (
              <>
                <Text style={styles.label}>BOARDING PICKUP STOP</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
                  {availableStops.map((st) => {
                    const active = preferredStop === st.name;
                    return (
                      <TouchableOpacity
                        key={`${preferredBusId}-${st.order}`}
                        onPress={() => setPreferredStop(st.name)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {st.order}. {st.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}

            <JceButton
              title="Save Transit Profile"
              onPress={handleSaveProfile}
              loading={saving}
              variant="primary"
              style={{ marginTop: 4 }}
            />
          </>
        )}
      </View>

      {/* Proximity & Arrival Alerts Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>SMART BUS ARRIVAL ALERTS</Text>
        <Text style={styles.sectionSub}>
          Receive instant phone notifications when your watched bus goes LIVE
          or enters your boarding radius.
        </Text>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Enable Bus Arrival Alerts</Text>
          <Switch
            value={alertPrefs.enabled}
            onValueChange={toggleAlerts}
            trackColor={{ false: JCE_COLORS.borderStrong, true: JCE_COLORS.live }}
          />
        </View>

        <Text style={styles.label}>WATCHED BUS</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {busOptions.map((b) => {
            const active = alertPrefs.busId === b.id;
            return (
              <TouchableOpacity
                key={b.id}
                onPress={() => onUpdateAlertPrefs({ ...alertPrefs, busId: b.id })}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {b.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.label}>PROXIMITY RADIUS</Text>
        <View style={styles.radiusRow}>
          {[500, 1000, 2000].map((r) => {
            const active = alertPrefs.radiusMeters === r;
            return (
              <TouchableOpacity
                key={r}
                onPress={() =>
                  onUpdateAlertPrefs({ ...alertPrefs, radiusMeters: r })
                }
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {r < 1000 ? `${r} m` : `${r / 1000} km`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {!isGuest ? (
        <JceButton
          title="Sign Out of Student App"
          onPress={() => signOutUser()}
          variant="danger"
        />
      ) : null}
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
  heroCard: {
    backgroundColor: JCE_COLORS.navy,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1.5,
    borderColor: JCE_COLORS.gold,
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: JCE_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  verifiedPill: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderRadius: JCE_RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: JCE_COLORS.live,
  },
  verifiedPillText: {
    color: JCE_COLORS.live,
    fontSize: 10,
    fontWeight: '800',
  },
  branchPill: {
    backgroundColor: 'rgba(245, 169, 0, 0.2)',
    borderRadius: JCE_RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  branchPillText: {
    color: JCE_COLORS.gold,
    fontSize: 10,
    fontWeight: '800',
  },
  heroName: {
    fontSize: 18,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  heroEmail: {
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
  },
  heroStatsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  heroStatCell: {
    flex: 1,
    backgroundColor: JCE_COLORS.navyCard,
    borderRadius: JCE_RADII.md,
    padding: 10,
    gap: 3,
  },
  heroStatLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: JCE_COLORS.darkMuted,
    letterSpacing: 0.6,
  },
  heroStatValue: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  heroStatValueGold: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.gold,
  },
  heroFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
    paddingTop: 10,
    gap: 8,
  },
  heroFooterText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
  heroFooterMeta: {
    fontSize: 10,
    color: JCE_COLORS.darkMuted,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  sectionSub: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    lineHeight: 18,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
    letterSpacing: 0.6,
  },
  input: {
    minHeight: 44,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
    paddingHorizontal: 12,
    fontSize: 14,
    color: JCE_COLORS.textPrimary,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  radiusRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.bgSubtle,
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
});
