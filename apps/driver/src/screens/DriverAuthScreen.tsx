import React, { useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BusTelemetry,
  INITIAL_BUSES,
  INITIAL_ROUTES,
  RouteDefinition,
  trackAppEvent,
} from '@jce/common-services';
import {
  formatFirebaseAuthError,
  registerDriverRequest,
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

interface PendingDriverSummary {
  name: string;
  phone: string;
  licenseId?: string;
  busId: string;
  email: string;
  registeredAt: number;
}

interface DriverAuthScreenProps {
  buses?: BusTelemetry[];
  routesMap?: Record<string, RouteDefinition>;
  adminContactEmail?: string;
  adminContactPhone?: string;
}

export const DriverAuthScreen: React.FC<DriverAuthScreenProps> = ({
  buses,
  routesMap,
  adminContactEmail,
  adminContactPhone,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [licenseId, setLicenseId] = useState('');
  const [busId, setBusId] = useState('BUS_01');
  const [selectedRouteName, setSelectedRouteName] = useState('Mahantesh Nagar');
  const [showBusDropdown, setShowBusDropdown] = useState(false);
  const [showRouteDropdown, setShowRouteDropdown] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pendingSummary, setPendingSummary] =
    useState<PendingDriverSummary | null>(null);

  const busOptions = useMemo(
    () =>
      buses && buses.length > 0
        ? buses.map((b) => ({
            id: b.busId,
            name: b.name || b.busId,
            vehicleNumber: b.vehicleNumber || 'JCE Fleet',
            route: b.route || routesMap?.[b.busId]?.routeName || 'Assigned Route',
          }))
        : INITIAL_BUSES.map((b) => ({
            id: b.id,
            name: b.name,
            vehicleNumber: b.vehicleNumber,
            route: b.route,
          })),
    [buses, routesMap]
  );

  const routeOptions = useMemo(() => {
    const src = routesMap && Object.keys(routesMap).length > 0 ? routesMap : INITIAL_ROUTES;
    return Object.values(src);
  }, [routesMap]);

  const currentBusOption =
    busOptions.find((b) => b.id === busId) || busOptions[0];

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);

    if (!email.trim()) {
      setError('Please enter your driver email address.');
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
        trackAppEvent('driver', 'login_success', '/auth');
      } else if (mode === 'register') {
        const selectedBus = busOptions.find((b) => b.id === busId);
        const created = await registerDriverRequest({
          name,
          email,
          password,
          phone,
          licenseId,
          busId,
          route: selectedRouteName || selectedBus?.route || '',
        });
        trackAppEvent('driver', 'registration_submitted', '/register');
        setPendingSummary({
          name: created.name,
          phone: created.phone || phone,
          licenseId: created.licenseId,
          busId: created.busId || busId,
          email: created.email,
          registeredAt: created.createdAt || Date.now(),
        });
      } else {
        await sendPasswordReset(email);
        trackAppEvent('driver', 'password_reset', '/auth');
        setInfo('Password reset instructions sent to your email.');
      }
    } catch (err) {
      if (mode === 'login') trackAppEvent('driver', 'login_failure', '/auth');
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckApproval = async () => {
    if (!pendingSummary || !password) {
      setPendingSummary(null);
      setMode('login');
      return;
    }
    setLoading(true);
    setError(null);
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
      <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
        <View style={styles.brandHeader}>
          <View style={styles.logoFrame}>
            <Image source={JCE_ASSETS.logo} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.title}>JCE COLLEGE BUS TRACKER</Text>
          <Text style={styles.tagline}>CONNECT • TRACK • ARRIVE</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.waitBadge}>WAITING FOR ADMIN APPROVAL</Text>
          <Text style={styles.cardTitle}>Registration Submitted Successfully!</Text>
          <Text style={styles.cardSub}>
            Your driver registration is pending approval from the JCE Fleet
            Administrator. You cannot start trips until approved and assigned to
            your authorized route(s).
          </Text>
          {error ? <ErrorBanner message={error} tone="error" /> : null}
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLine}>Driver Name: {pendingSummary.name}</Text>
            <Text style={styles.summaryLine}>Mobile: {pendingSummary.phone}</Text>
            {pendingSummary.licenseId ? (
              <Text style={styles.summaryLine}>License / ID: {pendingSummary.licenseId}</Text>
            ) : null}
            <Text style={styles.summaryLine}>Requested Bus: {pendingSummary.busId}</Text>
            <Text style={styles.summaryLine}>
              Submitted On: {new Date(pendingSummary.registeredAt).toLocaleString()}
            </Text>
          </View>
          {adminContactEmail || adminContactPhone ? (
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLine}>Fleet Manager Contact</Text>
              {adminContactPhone ? (
                <TouchableOpacity onPress={() => Linking.openURL(`tel:${adminContactPhone}`).catch(() => {})}>
                  <Text style={styles.summaryLine}>📞 {adminContactPhone}</Text>
                </TouchableOpacity>
              ) : null}
              {adminContactEmail ? (
                <TouchableOpacity onPress={() => Linking.openURL(`mailto:${adminContactEmail}`).catch(() => {})}>
                  <Text style={styles.summaryLine}>✉️ {adminContactEmail}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          <JceButton
            title="Check Approval Status"
            onPress={handleCheckApproval}
            loading={loading}
            variant="primary"
          />
          <JceButton
            title="Go to Driver Sign In"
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
                Driver Sign In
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
                Register Driver
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.cardTitle}>
            {mode === 'reset'
              ? 'RESET DRIVER PASSWORD'
              : mode === 'register'
              ? 'NEW DRIVER REGISTRATION'
              : 'DRIVER SIGN IN'}
          </Text>
          <Text style={styles.cardSub}>
            {mode === 'reset'
              ? 'Enter your authorized driver email to receive a reset link.'
              : mode === 'register'
              ? 'Submit your details for Fleet Admin approval & bus assignment.'
              : 'Sign in securely to select today’s route & broadcast live GPS.'}
          </Text>

          {error ? <ErrorBanner message={error} tone="error" /> : null}
          {info ? <ErrorBanner message={info} tone="warning" /> : null}

          {mode === 'register' ? (
            <>
              <Text style={styles.label}>DRIVER FULL NAME *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter full name"
                placeholderTextColor={JCE_COLORS.darkMuted}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>MOBILE NUMBER *</Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit mobile number"
                placeholderTextColor={JCE_COLORS.darkMuted}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />

              <Text style={styles.label}>LICENSE / EMPLOYEE ID (OPTIONAL)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. KA22-2023-0041"
                placeholderTextColor={JCE_COLORS.darkMuted}
                autoCapitalize="characters"
                value={licenseId}
                onChangeText={setLicenseId}
              />

              <Text style={styles.label}>SELECT BUS NUMBER * (FIXED VEHICLE)</Text>
              <TouchableOpacity
                style={styles.dropdownTrigger}
                onPress={() => setShowBusDropdown(true)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.dropdownTitle}>
                    {currentBusOption?.name} ({currentBusOption?.id})
                  </Text>
                  <Text style={styles.dropdownSub}>
                    Vehicle Plate: {currentBusOption?.vehicleNumber || 'Fixed Fleet Vehicle'}
                  </Text>
                </View>
                <Text style={styles.dropdownArrow}>▼</Text>
              </TouchableOpacity>

              <Text style={styles.label}>SELECT ROUTE *</Text>
              <TouchableOpacity
                style={styles.dropdownTrigger}
                onPress={() => setShowRouteDropdown(true)}
              >
                <Text style={[styles.dropdownTitle, { flex: 1 }]}>
                  {selectedRouteName || currentBusOption?.route}
                </Text>
                <Text style={styles.dropdownArrow}>▼</Text>
              </TouchableOpacity>

              <Modal visible={showBusDropdown} animationType="fade" transparent>
                <View style={styles.modalBackdrop}>
                  <View style={styles.modalSheet}>
                    <Text style={styles.modalTitle}>Choose Assigned Bus</Text>
                    <ScrollView style={{ maxHeight: 340 }}>
                      {busOptions.map((b) => (
                        <TouchableOpacity
                          key={b.id}
                          style={[
                            styles.modalOption,
                            busId === b.id && styles.modalOptionActive,
                          ]}
                          onPress={() => {
                            setBusId(b.id);
                            if (b.route) setSelectedRouteName(b.route);
                            setShowBusDropdown(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.modalOptionTitle,
                              busId === b.id && styles.modalOptionTitleActive,
                            ]}
                          >
                            {b.name} ({b.id}) • {b.vehicleNumber}
                          </Text>
                          <Text style={styles.modalOptionSub}>
                            Default Route: {b.route}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    <JceButton
                      title="Close"
                      onPress={() => setShowBusDropdown(false)}
                      variant="outline"
                    />
                  </View>
                </View>
              </Modal>

              <Modal visible={showRouteDropdown} animationType="fade" transparent>
                <View style={styles.modalBackdrop}>
                  <View style={styles.modalSheet}>
                    <Text style={styles.modalTitle}>Choose Route</Text>
                    <ScrollView style={{ maxHeight: 340 }}>
                      {routeOptions.map((r) => (
                        <TouchableOpacity
                          key={r.busId}
                          style={[
                            styles.modalOption,
                            selectedRouteName === r.routeName && styles.modalOptionActive,
                          ]}
                          onPress={() => {
                            setSelectedRouteName(r.routeName);
                            setShowRouteDropdown(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.modalOptionTitle,
                              selectedRouteName === r.routeName && styles.modalOptionTitleActive,
                            ]}
                          >
                            {r.routeName}
                          </Text>
                          <Text style={styles.modalOptionSub}>
                            {r.busId} • {r.stops.length} stops towards JCE
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    <JceButton
                      title="Close"
                      onPress={() => setShowRouteDropdown(false)}
                      variant="outline"
                    />
                  </View>
                </View>
              </Modal>
            </>
          ) : null}

          <Text style={styles.label}>DRIVER EMAIL *</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your email address"
            placeholderTextColor={JCE_COLORS.darkMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          {mode !== 'reset' ? (
            <>
              <Text style={styles.label}>PASSWORD *</Text>
              <View style={styles.pwRow}>
                <TextInput
                  style={styles.pwInput}
                  placeholder="Minimum 6 characters"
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

          {mode === 'login' ? (
            <TouchableOpacity
              onPress={() => {
                setMode('reset');
                setError(null);
                setInfo(null);
              }}
              style={styles.forgotLink}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          ) : mode === 'reset' ? (
            <TouchableOpacity
              onPress={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              style={styles.forgotLink}
            >
              <Text style={styles.forgotText}>Back to Sign In</Text>
            </TouchableOpacity>
          ) : null}

          <JceButton
            title={
              mode === 'reset'
                ? 'SEND RESET LINK'
                : mode === 'register'
                ? 'SUBMIT DRIVER REGISTRATION'
                : 'SIGN IN TO COCKPIT'
            }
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
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: JCE_COLORS.darkElevated,
    borderRadius: JCE_RADII.md,
    padding: 4,
    gap: 4,
    marginBottom: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: JCE_RADII.sm,
  },
  modeTabActive: {
    backgroundColor: JCE_COLORS.gold,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.darkMuted,
  },
  modeTabTextActive: {
    color: JCE_COLORS.navy,
  },
  cardTitle: {
    fontSize: 17,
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
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  busChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.darkElevated,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
  },
  busChipActive: {
    backgroundColor: JCE_COLORS.gold,
    borderColor: JCE_COLORS.gold,
  },
  busChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
  busChipTextActive: {
    color: JCE_COLORS.navy,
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
  waitBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(245, 169, 0, 0.2)',
    color: JCE_COLORS.goldBright,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
  },
  summaryBox: {
    backgroundColor: JCE_COLORS.darkElevated,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    gap: 4,
  },
  summaryLine: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  dropdownTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.white,
  },
  dropdownSub: {
    fontSize: 11,
    color: JCE_COLORS.darkMuted,
    marginTop: 2,
  },
  dropdownArrow: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 14, 30, 0.78)',
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  modalSheet: {
    backgroundColor: JCE_COLORS.darkCard,
    borderRadius: JCE_RADII.xl,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
    padding: JCE_SPACING.lg,
    gap: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  modalOption: {
    padding: 12,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
    backgroundColor: JCE_COLORS.darkElevated,
    marginBottom: 8,
  },
  modalOptionActive: {
    borderColor: JCE_COLORS.gold,
    backgroundColor: 'rgba(245, 169, 0, 0.16)',
  },
  modalOptionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  modalOptionTitleActive: {
    color: JCE_COLORS.goldBright,
  },
  modalOptionSub: {
    fontSize: 11,
    color: JCE_COLORS.darkMuted,
    marginTop: 2,
  },
});
