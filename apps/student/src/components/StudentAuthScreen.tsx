import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BusTelemetry, INITIAL_BUSES } from '@jce/common-services';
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

interface StudentAuthScreenProps {
  buses?: BusTelemetry[];
  allowGuest: boolean;
  onContinueAsGuest: () => void;
}

export const StudentAuthScreen: React.FC<StudentAuthScreenProps> = ({
  buses,
  allowGuest,
  onContinueAsGuest,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [usn, setUsn] = useState('');
  const [phone, setPhone] = useState('');
  const [branch, setBranch] = useState('CSE');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredBusId, setPreferredBusId] = useState('BUS_01');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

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
      } else if (mode === 'register') {
        await registerStudentAccount({
          name,
          email,
          password,
          usn,
          phone,
          branch,
          preferredBusId,
        });
      } else {
        await sendPasswordReset(email);
        setInfo('Password reset link sent to your email.');
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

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
              <ErrorBanner
                message="Only authorized JCE students can access tracking. New registrations require Fleet Admin approval."
                tone="warning"
              />

              <Text style={styles.label}>FULL NAME *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter your full name"
                placeholderTextColor={JCE_COLORS.textMuted}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>USN / COLLEGE ID *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 2JI23CS045"
                placeholderTextColor={JCE_COLORS.textMuted}
                autoCapitalize="characters"
                value={usn}
                onChangeText={setUsn}
              />

              <Text style={styles.label}>MOBILE NUMBER *</Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit mobile number"
                placeholderTextColor={JCE_COLORS.textMuted}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />

              <Text style={styles.label}>BRANCH / DEPARTMENT *</Text>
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

              <Text style={styles.label}>PREFERRED BUS / ROUTE *</Text>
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

          <Text style={styles.label}>EMAIL ADDRESS</Text>
          <TextInput
            style={styles.input}
            placeholder="student@jce.ac.in"
            placeholderTextColor={JCE_COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          {mode !== 'reset' ? (
            <>
              <Text style={styles.label}>PASSWORD</Text>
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

          {allowGuest ? (
            <View style={styles.guestSection}>
              <Text style={styles.guestDivider}>OR</Text>
              <JceButton
                title="Continue as Guest (Quick Track)"
                onPress={onContinueAsGuest}
                variant="outline"
              />
            </View>
          ) : null}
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
});
