import React, { useEffect, useState } from 'react';
import {
  Image,
  Linking,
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
  FeedbackEntry,
  INITIAL_BUSES,
  JCE_BRANCHES,
  JCE_SEMESTERS,
  RouteDefinition,
  StudentProfile,
  SystemConfig,
  trackAppEvent,
} from '@jce/common-services';
import {
  signOutUser,
  submitStudentFeedback,
  updateStudentProfile,
} from '@jce/firebase';
import {
  AboutDeveloperCard,
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';
import { AlertPreferences } from '../hooks/useStudentTransitData';

interface ProfileAlertsScreenProps {
  studentProfile: StudentProfile | null;
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  systemConfig: SystemConfig;
  userEmail: string | null;
  alertPrefs: AlertPreferences;
  locationEnabled: boolean;
  onToggleLocation: (enabled: boolean) => void;
  onUpdateAlertPrefs: (next: AlertPreferences) => void;
  onProfileSaved: (updated: Partial<StudentProfile>) => void;
}

export const ProfileAlertsScreen: React.FC<ProfileAlertsScreenProps> = ({
  studentProfile,
  buses,
  routesMap,
  systemConfig,
  userEmail,
  alertPrefs,
  locationEnabled,
  onToggleLocation,
  onUpdateAlertPrefs,
  onProfileSaved,
}) => {
  const [name, setName] = useState(studentProfile?.name || '');
  const [usn, setUsn] = useState(studentProfile?.usn || '');
  const [phone, setPhone] = useState(studentProfile?.phone || '');
  const [branch, setBranch] = useState(
    studentProfile?.department || studentProfile?.branch || JCE_BRANCHES[0]
  );
  const [semester, setSemester] = useState(studentProfile?.semester || '1st');
  const [photoUrl, setPhotoUrl] = useState(studentProfile?.photoUrl || '');
  const [preferredBusId, setPreferredBusId] = useState(
    studentProfile?.preferredBusId || alertPrefs.busId || 'BUS_01'
  );
  const [preferredStop, setPreferredStop] = useState(
    studentProfile?.preferredStop || ''
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<'warning' | 'error'>('warning');

  const [fbCategory, setFbCategory] =
    useState<FeedbackEntry['category']>('route');
  const [fbMessage, setFbMessage] = useState('');
  const [fbSending, setFbSending] = useState(false);
  const [fbNotice, setFbNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!studentProfile) return;
    setName(studentProfile.name || '');
    setUsn(studentProfile.usn || '');
    setPhone(studentProfile.phone || '');
    const rawBranch = studentProfile.department || studentProfile.branch || JCE_BRANCHES[0];
    const validBranch = (JCE_BRANCHES as readonly string[]).includes(rawBranch)
      ? rawBranch
      : JCE_BRANCHES[0];
    setBranch(validBranch);
    setSemester(studentProfile.semester || '1st');
    setPhotoUrl(studentProfile.photoUrl || '');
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
    const nextPrefs = { ...alertPrefs, enabled: val };
    onUpdateAlertPrefs(nextPrefs);
    if (studentProfile) {
      updateStudentProfile(studentProfile.uid, { alertEnabled: val }).catch(() => {});
      onProfileSaved({ alertEnabled: val });
    }
  };

  const handleSaveProfile = async () => {
    if (!studentProfile) return;
    if (!name.trim()) {
      setFeedbackTone('error');
      setFeedback('Full name cannot be empty.');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phone.trim() && phoneDigits.length < 10) {
      setFeedbackTone('error');
      setFeedback('Please enter a valid 10-digit mobile number.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    setFeedbackTone('warning');
    try {
      const updates: Partial<StudentProfile> = {
        name: name.trim(),
        usn: usn.trim().toUpperCase(),
        phone: phone.trim(),
        branch: branch.trim(),
        department: branch.trim(),
        semester: semester.trim(),
        photoUrl: photoUrl.trim(),
        preferredBusId,
        preferredStop: preferredStop.trim(),
        alertEnabled: alertPrefs.enabled,
        alertRadiusMeters: alertPrefs.radiusMeters,
      };
      await updateStudentProfile(studentProfile.uid, updates);
      onProfileSaved(updates);
      onUpdateAlertPrefs({ ...alertPrefs, busId: preferredBusId });
      trackAppEvent('student', 'profile_updated', '/profile');
      setFeedbackTone('warning');
      setFeedback('Student Transit Pass, Profile & Settings saved and synced to cloud.');
    } catch (err) {
      setFeedbackTone('error');
      setFeedback((err as Error).message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitFeedback = async () => {
    if (!studentProfile) return;
    if (!fbMessage.trim()) {
      setFbNotice('Please enter your feedback or route issue details.');
      return;
    }
    setFbSending(true);
    setFbNotice(null);
    try {
      await submitStudentFeedback({
        uid: studentProfile.uid,
        name: studentProfile.name,
        email: studentProfile.email || userEmail || undefined,
        usn: studentProfile.usn,
        busId: preferredBusId,
        category: fbCategory,
        message: fbMessage,
      });
      trackAppEvent('student', 'feedback_submitted', '/profile');
      setFbMessage('');
      setFbNotice('Feedback submitted to JCE Fleet Administration. Thank you!');
    } catch (err) {
      setFbNotice((err as Error).message || 'Could not submit feedback.');
    } finally {
      setFbSending(false);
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
      {studentProfile ? (
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            {photoUrl.trim().startsWith('http') ? (
              <Image
                source={{ uri: photoUrl.trim() }}
                style={styles.avatarImage}
              />
            ) : (
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>{initials || 'JS'}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.verifiedRow}>
                <View style={styles.verifiedPill}>
                  <Text style={styles.verifiedPillText}>
                    {studentProfile.active !== false ? 'VERIFIED PASS' : 'SUSPENDED'}
                  </Text>
                </View>
                {branch ? (
                  <View style={styles.branchPill}>
                    <Text style={styles.branchPillText}>
                      {branch} • {semester} Sem
                    </Text>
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
          <>
            {feedback ? <ErrorBanner message={feedback} tone={feedbackTone} /> : null}

            <Text style={styles.label}>FULL NAME</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Your full name"
            />

            <View style={styles.twoColRow}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>USN</Text>
                <TextInput
                  style={styles.input}
                  value={usn}
                  onChangeText={setUsn}
                  placeholder="Enter your USN"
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

            <Text style={styles.label}>SEMESTER</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {JCE_SEMESTERS.map((sem) => {
                const active = semester === sem;
                return (
                  <TouchableOpacity
                    key={sem}
                    onPress={() => setSemester(sem)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {sem}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>PROFILE PHOTO URL (OPTIONAL)</Text>
            <TextInput
              style={styles.input}
              value={photoUrl}
              onChangeText={setPhotoUrl}
              placeholder="https://... avatar image URL"
              autoCapitalize="none"
              keyboardType="url"
            />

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
              title="Save Profile & Sync Settings"
              onPress={handleSaveProfile}
              loading={saving}
              variant="primary"
              style={{ marginTop: 4 }}
            />
          </>
      </View>

      {/* Optional My Location & Smart Bus Arrival Alerts Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>LOCATION &amp; BUS ARRIVAL ALERTS</Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>My Location</Text>
            <Text style={styles.sectionSub}>
              Optional — stays on your phone only to compute bus proximity.
            </Text>
          </View>
          <Switch
            value={locationEnabled}
            onValueChange={onToggleLocation}
            trackColor={{ false: JCE_COLORS.borderStrong, true: JCE_COLORS.blue }}
          />
        </View>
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
                onPress={() => {
                  onUpdateAlertPrefs({ ...alertPrefs, busId: b.id });
                  if (studentProfile) {
                    updateStudentProfile(studentProfile.uid, { preferredBusId: b.id }).catch(() => {});
                    onProfileSaved({ preferredBusId: b.id });
                  }
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {b.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.label}>PROXIMITY ALERT RADIUS</Text>
        <View style={styles.radiusRow}>
          {[
            { value: 1000, label: '1 km' },
            { value: 2000, label: '2 km' },
            { value: 5000, label: '5 km' },
            { value: 0, label: 'Not Needed / Off' },
          ].map((opt) => {
            const active =
              opt.value === 0
                ? !alertPrefs.enabled
                : alertPrefs.enabled && alertPrefs.radiusMeters === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={async () => {
                  if (opt.value === 0) {
                    onUpdateAlertPrefs({ ...alertPrefs, enabled: false });
                    if (studentProfile) {
                      updateStudentProfile(studentProfile.uid, {
                        alertEnabled: false,
                      }).catch(() => {});
                      onProfileSaved({ alertEnabled: false });
                    }
                    return;
                  }
                  const { status } = await Notifications.requestPermissionsAsync();
                  if (status !== 'granted') {
                    setFeedbackTone('error');
                    setFeedback(
                      'Notification permission denied. Enable notifications in Android Settings.'
                    );
                    return;
                  }
                  onUpdateAlertPrefs({
                    ...alertPrefs,
                    enabled: true,
                    radiusMeters: opt.value,
                  });
                  if (studentProfile) {
                    updateStudentProfile(studentProfile.uid, {
                      alertEnabled: true,
                      alertRadiusMeters: opt.value,
                    }).catch(() => {});
                    onProfileSaved({
                      alertEnabled: true,
                      alertRadiusMeters: opt.value,
                    });
                  }
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Dynamic Feedback Form (Configured by Fleet Manager) */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>CAMPUS TRANSIT FEEDBACK</Text>
        <Text style={styles.sectionSub}>
          Share ratings and suggestions via the official JCE Transport Feedback Form.
        </Text>
        {systemConfig.feedbackFormUrl ? (
          <JceButton
            title="Open Feedback Form"
            onPress={() => {
              trackAppEvent('student', 'feedback_form_opened', '/profile');
              Linking.openURL(systemConfig.feedbackFormUrl as string).catch(() => {});
            }}
            variant="primary"
          />
        ) : (
          <Text style={styles.sectionSub}>
            Feedback form link is not configured yet by the Fleet Manager.
          </Text>
        )}
      </View>

      {/* Direct Issue / Complaint Reporting to Admin */}
      {studentProfile ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>REPORT ISSUE / COMPLAINT</Text>
          <Text style={styles.sectionSub}>
            Report bus delays, missed stops, or app complaints directly to the
            JCE Fleet Manager.
          </Text>
          {fbNotice ? <ErrorBanner message={fbNotice} tone="warning" /> : null}
          <Text style={styles.label}>CATEGORY</Text>
          <View style={styles.radiusRow}>
            {(
              [
                { id: 'route', label: 'Route' },
                { id: 'delay', label: 'Timing' },
                { id: 'app', label: 'App' },
                { id: 'other', label: 'Other' },
              ] as const
            ).map((cat) => {
              const active = fbCategory === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() => setFbCategory(cat.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.label}>ISSUE DETAILS</Text>
          <TextInput
            style={[styles.input, { minHeight: 84, textAlignVertical: 'top', paddingTop: 10 }]}
            multiline
            value={fbMessage}
            onChangeText={setFbMessage}
            placeholder="Describe the bus/route issue or complaint..."
          />
          <JceButton
            title="Submit Issue / Complaint"
            onPress={handleSubmitFeedback}
            loading={fbSending}
            variant="outline"
          />
        </View>
      ) : null}

      {/* Contact Us (Live Fleet Manager Phone, WhatsApp & Email) */}
      <View style={styles.contactCard}>
        <View style={styles.contactHeader}>
          <View style={styles.contactBadge}>
            <Text style={styles.contactBadgeText}>JCE TRANSPORT DESK</Text>
          </View>
          <Text style={styles.contactTitle}>Contact Fleet Manager</Text>
          <Text style={styles.contactSub}>
            Need help with bus passes, routes, schedule updates, or live support?
          </Text>
        </View>

        {systemConfig.adminContactPhone || systemConfig.adminContactEmail ? (
          <>
            <View style={styles.contactDetailsBox}>
              {systemConfig.adminContactPhone ? (
                <Text style={styles.contactDetailLine}>
                  Mobile: {systemConfig.adminContactPhone}
                </Text>
              ) : null}
              {systemConfig.adminContactEmail ? (
                <Text style={styles.contactDetailLine}>
                  Email: {systemConfig.adminContactEmail}
                </Text>
              ) : null}
            </View>

            <View style={styles.contactActionsRow}>
              {systemConfig.adminContactPhone ? (
                <>
                  <TouchableOpacity
                    style={[styles.contactActionBtn, styles.contactCallBtn]}
                    onPress={() =>
                      Linking.openURL(`tel:${systemConfig.adminContactPhone}`).catch(() => {})
                    }
                  >
                    <Text style={styles.contactCallText}>Call</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.contactActionBtn, styles.contactWaBtn]}
                    onPress={() => {
                      const digits = String(systemConfig.adminContactPhone).replace(/\D/g, '');
                      const waNum = digits.length === 10 ? `91${digits}` : digits;
                      Linking.openURL(`https://wa.me/${waNum}`).catch(() => {});
                    }}
                  >
                    <Text style={styles.contactWaText}>WhatsApp</Text>
                  </TouchableOpacity>
                </>
              ) : null}
              {systemConfig.adminContactEmail ? (
                <TouchableOpacity
                  style={[styles.contactActionBtn, styles.contactMailBtn]}
                  onPress={() =>
                    Linking.openURL(`mailto:${systemConfig.adminContactEmail}`).catch(() => {})
                  }
                >
                  <Text style={styles.contactMailText}>Email</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </>
        ) : (
          <Text style={styles.sectionSub}>
            Contact details are managed dynamically by the Fleet Manager.
          </Text>
        )}
      </View>

      <AboutDeveloperCard appLabel="JCE Student App" />

      <JceButton
        title="Sign Out of Student App"
        onPress={() => signOutUser()}
        variant="danger"
      />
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
  inputLocked: {
    backgroundColor: JCE_COLORS.bgSubtle,
    color: JCE_COLORS.textMuted,
  },
  avatarImage: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderColor: JCE_COLORS.gold,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  radiusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  contactCard: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    gap: 12,
  },
  contactHeader: {
    gap: 4,
  },
  contactBadge: {
    alignSelf: 'flex-start',
    backgroundColor: JCE_COLORS.blueSubtle,
    borderRadius: JCE_RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 2,
  },
  contactBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.blue,
    letterSpacing: 0.7,
  },
  contactTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  contactSub: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    lineHeight: 18,
  },
  contactDetailsBox: {
    backgroundColor: JCE_COLORS.bgPage,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    padding: 12,
    gap: 4,
  },
  contactDetailLine: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  contactActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  contactActionBtn: {
    flex: 1,
    minWidth: 92,
    paddingVertical: 11,
    borderRadius: JCE_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactCallBtn: {
    backgroundColor: JCE_COLORS.navy,
  },
  contactCallText: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.gold,
  },
  contactWaBtn: {
    backgroundColor: '#16A34A',
  },
  contactWaText: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  contactMailBtn: {
    backgroundColor: JCE_COLORS.blueSubtle,
    borderWidth: 1,
    borderColor: JCE_COLORS.blue,
  },
  contactMailText: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.blue,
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
