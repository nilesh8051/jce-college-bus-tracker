import React, { useState } from 'react';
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
import { INITIAL_BUSES, StudentProfile } from '@jce/common-services';
import { signOutUser, updateStudentProfile } from '@jce/firebase';
import {
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';
import { AlertPreferences } from '../hooks/useStudentTransitData';

interface ProfileAlertsScreenProps {
  isGuest: boolean;
  studentProfile: StudentProfile | null;
  userEmail: string | null;
  alertPrefs: AlertPreferences;
  onUpdateAlertPrefs: (next: AlertPreferences) => void;
  onRequestSignIn: () => void;
  onProfileSaved: (updated: Partial<StudentProfile>) => void;
}

export const ProfileAlertsScreen: React.FC<ProfileAlertsScreenProps> = ({
  isGuest,
  studentProfile,
  userEmail,
  alertPrefs,
  onUpdateAlertPrefs,
  onRequestSignIn,
  onProfileSaved,
}) => {
  const [name, setName] = useState(studentProfile?.name || '');
  const [usn, setUsn] = useState(studentProfile?.usn || '');
  const [preferredBusId, setPreferredBusId] = useState(
    studentProfile?.preferredBusId || alertPrefs.busId || 'BUS_01'
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const toggleAlerts = async (val: boolean) => {
    if (val) {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') {
        setFeedback('Notification permission denied. Enable notifications in Android Settings.');
        return;
      }
    }
    onUpdateAlertPrefs({ ...alertPrefs, enabled: val });
  };

  const handleSaveProfile = async () => {
    if (!studentProfile) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateStudentProfile(studentProfile.uid, {
        name: name.trim() || studentProfile.name,
        usn: usn.trim(),
        preferredBusId,
      });
      onProfileSaved({
        name: name.trim() || studentProfile.name,
        usn: usn.trim(),
        preferredBusId,
      });
      onUpdateAlertPrefs({ ...alertPrefs, busId: preferredBusId });
      setFeedback('Student profile & preferred bus saved.');
    } catch (err) {
      setFeedback((err as Error).message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>LOCAL BUS ALERTS (FREE)</Text>
        <Text style={styles.sectionSub}>
          Receive a local phone notification when your watched bus goes LIVE or
          comes near your location while the app is open.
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
          {INITIAL_BUSES.map((b) => {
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
                onPress={() => onUpdateAlertPrefs({ ...alertPrefs, radiusMeters: r })}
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

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>STUDENT ACCOUNT</Text>
        {isGuest ? (
          <>
            <Text style={styles.sectionSub}>
              You are browsing in Guest Quick Track mode. Sign in or create a
              free student account to save your USN and preferred bus.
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
            <Text style={styles.label}>EMAIL</Text>
            <Text style={styles.readonlyVal}>{userEmail || studentProfile?.email}</Text>

            <Text style={styles.label}>FULL NAME</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Your name"
            />

            <Text style={styles.label}>USN / COLLEGE ID</Text>
            <TextInput
              style={styles.input}
              value={usn}
              onChangeText={setUsn}
              placeholder="e.g. 2JI23CV001"
              autoCapitalize="characters"
            />

            <Text style={styles.label}>PREFERRED BUS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {INITIAL_BUSES.map((b) => {
                const active = preferredBusId === b.id;
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => setPreferredBusId(b.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {b.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <JceButton
              title="Save Profile"
              onPress={handleSaveProfile}
              loading={saving}
              variant="primary"
            />
            <JceButton
              title="Sign Out"
              onPress={() => signOutUser()}
              variant="danger"
            />
          </>
        )}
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
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  sectionSub: {
    fontSize: 13,
    color: JCE_COLORS.textMuted,
    lineHeight: 19,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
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
    marginTop: 4,
  },
  readonlyVal: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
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
