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
import {
  formatFirebaseAuthError,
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

export const DriverAuthScreen: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError('Please enter your driver email address.');
      return;
    }

    setLoading(true);
    try {
      if (resetMode) {
        await sendPasswordReset(email);
        setInfo('Password reset instructions sent to your email.');
      } else {
        await signInWithEmail(email, password);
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
        <View style={styles.brandHeader}>
          <View style={styles.logoFrame}>
            <Image source={JCE_ASSETS.logo} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.title}>JCE COLLEGE BUS TRACKER</Text>
          <Text style={styles.tagline}>CONNECT • TRACK • ARRIVE</Text>
          <View style={styles.portalPill}>
            <Text style={styles.portalPillText}>DRIVER PORTAL</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {resetMode ? 'RESET DRIVER PASSWORD' : 'DRIVER SIGN IN'}
          </Text>
          <Text style={styles.cardSub}>
            {resetMode
              ? 'Enter your authorized driver email to receive a reset link.'
              : 'Sign in securely to start live GPS broadcasting.'}
          </Text>

          {error ? <ErrorBanner message={error} tone="error" /> : null}
          {info ? <ErrorBanner message={info} tone="warning" /> : null}

          <Text style={styles.label}>DRIVER EMAIL</Text>
          <TextInput
            style={styles.input}
            placeholder="driver01@jce.ac.in"
            placeholderTextColor={JCE_COLORS.darkMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          {!resetMode ? (
            <>
              <Text style={styles.label}>PASSWORD</Text>
              <View style={styles.pwRow}>
                <TextInput
                  style={styles.pwInput}
                  placeholder="Enter password"
                  placeholderTextColor={JCE_COLORS.darkMuted}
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

          <TouchableOpacity
            onPress={() => {
              setResetMode((v) => !v);
              setError(null);
              setInfo(null);
            }}
            style={styles.forgotLink}
          >
            <Text style={styles.forgotText}>
              {resetMode ? 'Back to Sign In' : 'Forgot password?'}
            </Text>
          </TouchableOpacity>

          <JceButton
            title={resetMode ? 'SEND RESET LINK' : 'SIGN IN TO COCKPIT'}
            onPress={handleSubmit}
            loading={loading}
            variant="gold"
            style={{ marginTop: 8 }}
          />
        </View>

        <Text style={styles.securityNote}>
          Authorized JCE Transit Crew Only • Role-isolated RTDB security
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.darkBg,
  },
  scroll: {
    padding: JCE_SPACING.lg,
    paddingBottom: 40,
    gap: 18,
  },
  brandHeader: {
    alignItems: 'center',
    marginTop: 14,
    gap: 6,
  },
  logoFrame: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: JCE_COLORS.white,
    padding: 6,
    borderWidth: 2,
    borderColor: JCE_COLORS.gold,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: JCE_COLORS.white,
    marginTop: 4,
  },
  tagline: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.goldBright,
    letterSpacing: 1.5,
  },
  portalPill: {
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
    backgroundColor: 'rgba(245, 169, 0, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 169, 0, 0.5)',
  },
  portalPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
    letterSpacing: 0.9,
  },
  card: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    gap: 10,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  cardSub: {
    fontSize: 13,
    color: JCE_COLORS.darkMuted,
    marginBottom: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.darkMuted,
    letterSpacing: 0.6,
    marginTop: 4,
  },
  input: {
    minHeight: 48,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
    paddingHorizontal: 12,
    fontSize: 15,
    color: JCE_COLORS.white,
  },
  pwRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
  },
  pwInput: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 15,
    color: JCE_COLORS.white,
  },
  eyeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  eyeText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.goldBright,
  },
  forgotLink: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.goldBright,
  },
  securityNote: {
    textAlign: 'center',
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
  },
});
