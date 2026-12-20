import React, { useState } from 'react';
import { Linking, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  BusTelemetry,
  INITIAL_BUSES,
  JCE_BRANCHES,
  JCE_SEMESTERS,
  trackAppEvent,
} from '@jce/common-services';
import {
  formatFirebaseAuthError,
  registerStudentAccount,
  sendPasswordReset,
  signInWithEmail,
} from '@jce/firebase';
import {
  ErrorBanner,
  JCE_ASSETS,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';

interface PendingRegistrationSummary {
  name: string;
  usn: string;
  branch: string;
  semester: string;
  preferredBusId: string;
  email: string;
  registeredAt: number;
}

interface StudentAuthScreenProps {
  buses?: BusTelemetry[];
  adminContactEmail?: string;
  adminContactPhone?: string;
}

export const StudentAuthScreen: React.FC<StudentAuthScreenProps> = ({
  buses,
  adminContactEmail,
  adminContactPhone,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [usn, setUsn] = useState('');
  const [phone, setPhone] = useState('');
  const [branch, setBranch] = useState<string>(JCE_BRANCHES[0]);
  const [semester, setSemester] = useState('1st');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredBusId, setPreferredBusId] = useState('BUS_01');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pendingSummary, setPendingSummary] =
    useState<PendingRegistrationSummary | null>(null);

  const busOptions =
    buses && buses.length > 0
      ? buses.map((b) => ({
          id: b.busId,
          name: b.name || b.busId,
          route: b.route || 'Assigned Route',
        }))
      : INITIAL_BUSES;

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!usn.trim()) {
        setError('Please enter your JCE USN / College ID.');
        return;
      }
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10) {
        setError('Please enter a valid 10-digit mobile number.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
        trackAppEvent('student', 'login_success', '/auth');
      } else if (mode === 'register') {
        const created = await registerStudentAccount({
          name,
          email,
          password,
          usn,
          phone,
          branch,
          department: branch,
          semester,
          preferredBusId,
        });
        trackAppEvent('student', 'registration_submitted', '/register');
        setPendingSummary({
          name: created.name,
          usn: created.usn || usn.trim().toUpperCase(),
          branch: created.branch || branch,
          semester,
          preferredBusId: created.preferredBusId || preferredBusId,
          email: created.email,
          registeredAt: created.createdAt || Date.now(),
        });
      } else {
        await sendPasswordReset(email);
        trackAppEvent('student', 'password_reset', '/auth');
        setInfo('Password reset link sent to your email.');
      }
    } catch (err) {
      if (mode === 'login') {
        trackAppEvent('student', 'login_failure', '/auth');
      }
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckApprovalStatus = async () => {
    if (!pendingSummary || !password) {
      setPendingSummary(null);
      setMode('login');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      await signInWithEmail(pendingSummary.email, password);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  if (pendingSummary) {
    return (
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.brandBlock}>
          <View style={styles.logoFrame}>
            <Image source={JCE_ASSETS.logo} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.brandTitle}>JCE COLLEGE BUS TRACKER</Text>
          <Text style={styles.brandSub}>CONNECT • TRACK • ARRIVE</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.pendingBadge}>
            <Text style={styles.pendingBadgeText}>STATUS: PENDING APPROVAL</Text>
          </View>
          <Text style={styles.pendingTitle}>
            Registration Submitted Successfully!
          </Text>
          <Text style={styles.pendingBody}>
            Your registration has been received and is currently awaiting
            approval from the JCE Transport Administrator. You will be able to
            access your account once your registration is approved.
          </Text>

          {error ? <ErrorBanner message={error} tone="error" /> : null}

          <View style={styles.summaryBox}>
            <Text style={styles.summaryLine}>Student Name: {pendingSummary.name}</Text>
            <Text style={styles.summaryLine}>USN: {pendingSummary.usn}</Text>
            <Text style={styles.summaryLine}>
              Department &amp; Sem: {pendingSummary.branch} • {pendingSummary.semester} Sem
            </Text>
            <Text style={styles.summaryLine}>
              Preferred Bus: {pendingSummary.preferredBusId}
            </Text>
            <Text style={styles.summaryLine}>
              Registered On:{' '}
              {new Date(pendingSummary.registeredAt).toLocaleString()}
            </Text>
          </View>

          {adminContactEmail || adminContactPhone ? (
            <View style={styles.contactBox}>
              <Text style={styles.contactTitle}>JCE Transport Administrator</Text>
              {adminContactPhone ? (
                <TouchableOpacity
                  onPress={() => Linking.openURL(`tel:${adminContactPhone}`).catch(() => {})}
                >
                  <Text style={styles.contactLine}>📞 Call: {adminContactPhone}</Text>
                </TouchableOpacity>
              ) : null}
              {adminContactEmail ? (
                <TouchableOpacity
                  onPress={() => Linking.openURL(`mailto:${adminContactEmail}`).catch(() => {})}
                >
                  <Text style={styles.contactLine}>✉️ Email: {adminContactEmail}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <JceButton
            title="Check Approval Status"
            onPress={handleCheckApprovalStatus}
            loading={loading}
            variant="primary"
          />
          <JceButton
            title="Go to Sign In"
            onPress={() => {
              setPendingSummary(null);
              setMode('login');
            }}
            variant="outline"
          />
        </View>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brandBlock}>
          <View style={styles.logoFrame}>
            <Image source={JCE_ASSETS.logo} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.brandTitle}>JCE COLLEGE BUS TRACKER</Text>
          <Text style={styles.brandSub}>CONNECT • TRACK • ARRIVE</Text>
          <View style={styles.pill}>
            <Text style={styles.pillText}>STUDENT PORTAL</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.modeTabs}>
            <TouchableOpacity
              style={[styles.modeTab, mode === 'login' && styles.modeTabActive]}
              onPress={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === 'login' && styles.modeTabTextActive,
                ]}
              >
                Sign In
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeTab, mode === 'register' && styles.modeTabActive]}
              onPress={() => {
                setMode('register');
                setError(null);
                setInfo(null);
              }}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === 'register' && styles.modeTabTextActive,
                ]}
              >
                Register
              </Text>
            </TouchableOpacity>
          </View>

          {error ? <ErrorBanner message={error} tone="error" /> : null}
          {info ? <ErrorBanner message={info} tone="warning" /> : null}

          {mode === 'register' ? (
            <>
              <Text style={styles.label}>
                FULL NAME <Text style={styles.reqStar}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Enter your full name"
                placeholderTextColor={JCE_COLORS.textMuted}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>
                USN / COLLEGE ID <Text style={styles.reqStar}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Enter your USN"
                placeholderTextColor={JCE_COLORS.textMuted}
                autoCapitalize="characters"
                value={usn}
                onChangeText={setUsn}
              />

              <Text style={styles.label}>
                MOBILE NUMBER <Text style={styles.reqStar}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit mobile number"
                placeholderTextColor={JCE_COLORS.textMuted}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />

              <Text style={styles.label}>
                BRANCH / DEPARTMENT <Text style={styles.reqStar}>*</Text>
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.busChipsRow}
              >
                {JCE_BRANCHES.map((br) => {
                  const active = branch === br;
                  return (
                    <TouchableOpacity
                      key={br}
                      onPress={() => setBranch(br)}
                      style={[styles.busChip, active && styles.busChipActive]}
                    >
                      <Text
                        style={[
                          styles.busChipText,
                          active && styles.busChipTextActive,
                        ]}
                      >
                        {br}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.label}>
                SEMESTER <Text style={styles.reqStar}>*</Text>
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.busChipsRow}
              >
                {JCE_SEMESTERS.map((sem) => {
                  const active = semester === sem;
                  return (
                    <TouchableOpacity
                      key={sem}
                      onPress={() => setSemester(sem)}
                      style={[styles.busChip, active && styles.busChipActive]}
                    >
                      <Text
                        style={[
                          styles.busChipText,
                          active && styles.busChipTextActive,
                        ]}
                      >
                        {sem}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.label}>
                PREFERRED BUS / ROUTE <Text style={styles.reqStar}>*</Text>
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.busChipsRow}
              >
                {busOptions.map((b) => {
                  const active = preferredBusId === b.id;
                  return (
                    <TouchableOpacity
                      key={b.id}
                      onPress={() => setPreferredBusId(b.id)}
                      style={[styles.busChip, active && styles.busChipActive]}
                    >
                      <Text
                        style={[
                          styles.busChipText,
                          active && styles.busChipTextActive,
                        ]}
                      >
                        {b.name} ({b.route})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          <Text style={styles.label}>
            EMAIL ADDRESS <Text style={styles.reqStar}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your email address"
            placeholderTextColor={JCE_COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          {mode !== 'reset' ? (
            <>
              <Text style={styles.label}>
                PASSWORD <Text style={styles.reqStar}>*</Text>
              </Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor={JCE_COLORS.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((v) => !v)}
                  style={styles.eyeBtn}
                >
                  <Text style={styles.eyeText}>
                    {showPassword ? 'Hide' : 'Show'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}

          {mode === 'login' ? (
            <TouchableOpacity
              onPress={() => setMode('reset')}
              style={styles.forgotLink}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          ) : mode === 'reset' ? (
            <TouchableOpacity
              onPress={() => setMode('login')}
              style={styles.forgotLink}
            >
              <Text style={styles.forgotText}>Back to Sign In</Text>
            </TouchableOpacity>
          ) : null}

          <JceButton
            title={
              mode === 'login'
                ? 'SIGN IN'
                : mode === 'register'
                ? 'SUBMIT REGISTRATION FOR APPROVAL'
                : 'SEND RESET LINK'
            }
            onPress={handleSubmit}
            loading={loading}
            variant="primary"
            style={{ marginTop: 10 }}
          />
        </View>

        <Text style={styles.footerText}>
          Jain College of Engineering • Belagavi
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  scroll: {
    padding: JCE_SPACING.lg,
    paddingBottom: 36,
    gap: 16,
  },
  brandBlock: {
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  logoFrame: {
    width: 70,
    height: 70,
    borderRadius: 18,
    backgroundColor: JCE_COLORS.white,
    padding: 6,
    borderWidth: 2,
    borderColor: JCE_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.navy,
    marginTop: 4,
  },
  brandSub: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.goldDark,
    letterSpacing: 1.4,
  },
  pill: {
    backgroundColor: JCE_COLORS.blueSubtle,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
    borderColor: JCE_COLORS.blueLight,
    marginTop: 4,
  },
  pillText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.blue,
    letterSpacing: 0.8,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: JCE_COLORS.bgSubtle,
    borderRadius: JCE_RADII.md,
    padding: 4,
    marginBottom: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: JCE_RADII.sm,
  },
  modeTabActive: {
    backgroundColor: JCE_COLORS.navy,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.textMuted,
  },
  modeTabTextActive: {
    color: JCE_COLORS.white,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
    letterSpacing: 0.6,
    marginTop: 4,
  },
  reqStar: {
    color: JCE_COLORS.danger,
    fontWeight: '800',
  },
  input: {
    minHeight: 46,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
    paddingHorizontal: 12,
    fontSize: 15,
    color: JCE_COLORS.textPrimary,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
  },
  passwordInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    fontSize: 15,
    color: JCE_COLORS.textPrimary,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  eyeText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  busChipsRow: {
    gap: 8,
    paddingVertical: 4,
  },
  busChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.bgSubtle,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  busChipActive: {
    backgroundColor: JCE_COLORS.navy,
    borderColor: JCE_COLORS.navy,
  },
  busChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
  busChipTextActive: {
    color: JCE_COLORS.gold,
  },
  forgotLink: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  guestSection: {
    marginTop: 8,
    gap: 8,
  },
  guestDivider: {
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.textMuted,
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
  },
  pendingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: JCE_COLORS.staleBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
  },
  pendingBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.staleText,
  },
  pendingTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  pendingBody: {
    fontSize: 13,
    lineHeight: 19,
    color: JCE_COLORS.textSecondary,
  },
  summaryBox: {
    backgroundColor: JCE_COLORS.bgSubtle,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    gap: 4,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  summaryLine: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.navy,
  },
  contactBox: {
    backgroundColor: JCE_COLORS.blueSubtle,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    gap: 3,
    borderWidth: 1,
    borderColor: 'rgba(30, 64, 175, 0.2)',
  },
  contactTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.blue,
    letterSpacing: 0.5,
  },
  contactLine: {
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.navy,
  },
});
