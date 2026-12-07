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
  signOutUser,
} from '@jce/firebase';
import {
  ErrorBanner,
  JCE_ASSETS,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';

interface AdminAuthScreenProps {
  unauthorizedMessage?: string | null;
  signedInUid?: string | null;
  signedInEmail?: string | null;
}

export const AdminAuthScreen: React.FC<AdminAuthScreenProps> = ({
  unauthorizedMessage,
  signedInUid,
  signedInEmail,
}) => {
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
      setError('Enter Super Admin email address.');
      return;
    }

    setLoading(true);
    try {
      if (resetMode) {
        await sendPasswordReset(email);
        setInfo('Password reset link sent.');
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  if (unauthorizedMessage) {
    return (
      <View style={styles.blockedRoot}>
        <View style={styles.card}>
          <Text style={styles.blockedTitle}>SUPER ADMIN ACCESS REQUIRED</Text>
          <ErrorBanner message={unauthorizedMessage} tone="error" />
          <Text style={styles.blockedText}>
            Signed in as: {signedInEmail || 'Unknown'}
          </Text>
          <Text style={styles.uidBox}>UID: {signedInUid}</Text>
          <Text style={styles.blockedHint}>
            For security, admin privileges cannot be granted from this app.
            An existing owner must register this UID under /admins/{'{uid}'} in
            Firebase Console with role: "super_admin" and active: true.
          </Text>
          <JceButton
            title="Sign Out"
            onPress={() => signOutUser()}
            variant="danger"
          />
        </View>
      </View>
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
          <Text style={styles.title}>JCE FLEET ADMIN</Text>
          <Text style={styles.sub}>SUPER ADMIN CONTROL CENTER</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {resetMode ? 'RESET ADMIN PASSWORD' : 'SUPER ADMIN SIGN IN'}
          </Text>
          <Text style={styles.cardSub}>
            Restricted to authorized JCE Transport Administrators.
          </Text>

          {error ? <ErrorBanner message={error} tone="error" /> : null}
          {info ? <ErrorBanner message={info} tone="warning" /> : null}

          <Text style={styles.label}>ADMIN EMAIL</Text>
          <TextInput
            style={styles.input}
            placeholder="admin@jce.ac.in"
            placeholderTextColor={JCE_COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          {!resetMode ? (
            <>
              <Text style={styles.label}>PASSWORD</Text>
              <View style={styles.pwWrap}>
                <TextInput
                  style={styles.pwInput}
                  placeholder="Enter admin password"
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
            title={resetMode ? 'SEND RESET LINK' : 'SIGN IN AS SUPER ADMIN'}
            onPress={handleSubmit}
            loading={loading}
            variant="primary"
            style={{ marginTop: 8 }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  blockedRoot: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  scroll: {
    padding: JCE_SPACING.lg,
    gap: 18,
  },
  brandBlock: {
    alignItems: 'center',
    marginTop: 18,
    gap: 6,
  },
  logoFrame: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: JCE_COLORS.white,
    padding: 6,
    borderWidth: 2,
    borderColor: JCE_COLORS.navy,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: JCE_COLORS.navy,
    marginTop: 4,
  },
  sub: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.goldDark,
    letterSpacing: 1.2,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  cardSub: {
    fontSize: 13,
    color: JCE_COLORS.textMuted,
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
  pwWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
  },
  pwInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    fontSize: 15,
    color: JCE_COLORS.textPrimary,
  },
  eyeBtn: {
    paddingHorizontal: 12,
  },
  eyeText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  forgotLink: {
    alignSelf: 'flex-end',
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  blockedTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: JCE_COLORS.dangerText,
  },
  blockedText: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  uidBox: {
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: JCE_COLORS.bgSubtle,
    padding: 10,
    borderRadius: JCE_RADII.sm,
    color: JCE_COLORS.navy,
  },
  blockedHint: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    lineHeight: 18,
  },
});
