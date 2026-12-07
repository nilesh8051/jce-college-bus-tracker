import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BusTelemetry,
  DriverProfile,
  StudentProfile,
} from '@jce/common-services';
import {
  setDriverActiveStatus,
  setStudentActiveStatus,
  upsertBusMetadata,
  upsertDriverProfile,
} from '@jce/firebase';
import {
  EmptyState,
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';

interface PeopleScreenProps {
  buses: BusTelemetry[];
  drivers: DriverProfile[];
  students: StudentProfile[];
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
}

export const PeopleScreen: React.FC<PeopleScreenProps> = ({
  buses,
  drivers,
  students,
  onLogAction,
}) => {
  const [subTab, setSubTab] = useState<'drivers' | 'students'>('drivers');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingUid, setTogglingUid] = useState<string | null>(null);

  const [editingDriver, setEditingDriver] = useState<{
    uid: string;
    name: string;
    email: string;
    phone: string;
    busId: string;
    route: string;
    active: boolean;
  } | null>(null);

  const filteredStudents = students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.usn || '').toLowerCase().includes(q) ||
      (s.preferredBusId || '').toLowerCase().includes(q)
    );
  });

  const handleSaveDriver = async () => {
    if (!editingDriver) return;
    if (!editingDriver.uid.trim() || !editingDriver.email.trim() || !editingDriver.busId) {
      Alert.alert('Required Fields', 'Driver UID, Email, and Assigned Bus are required.');
      return;
    }

    setSaving(true);
    try {
      const busObj = buses.find((b) => b.busId === editingDriver.busId);
      const resolvedRoute = editingDriver.route.trim() || busObj?.route || '';

      await upsertDriverProfile({
        uid: editingDriver.uid.trim(),
        name: editingDriver.name.trim() || 'Driver',
        email: editingDriver.email.trim().toLowerCase(),
        phone: editingDriver.phone.trim(),
        busId: editingDriver.busId,
        route: resolvedRoute,
        vehicleNumber: busObj?.vehicleNumber,
        role: 'driver',
        active: editingDriver.active,
      });

      if (busObj) {
        await upsertBusMetadata({
          id: busObj.busId,
          name: busObj.name || busObj.busId,
          route: resolvedRoute || busObj.route || '',
          driverName: editingDriver.name.trim() || busObj.driverName || 'Driver',
          vehicleNumber: busObj.vehicleNumber || 'Pending',
          active: busObj.active ?? true,
        });
      }

      await onLogAction(
        'DRIVER_ASSIGNED',
        editingDriver.uid.trim(),
        `Bus: ${editingDriver.busId} (${editingDriver.email})`
      );
      setEditingDriver(null);
      setFeedback('Driver profile & bus assignment updated.');
    } catch (err) {
      Alert.alert('Error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.subTabs}>
        <TouchableOpacity
          style={[styles.subTab, subTab === 'drivers' && styles.subTabActive]}
          onPress={() => setSubTab('drivers')}
        >
          <Text
            style={[
              styles.subTabText,
              subTab === 'drivers' && styles.subTabTextActive,
            ]}
          >
            Drivers ({drivers.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.subTab, subTab === 'students' && styles.subTabActive]}
          onPress={() => setSubTab('students')}
        >
          <Text
            style={[
              styles.subTabText,
              subTab === 'students' && styles.subTabTextActive,
            ]}
          >
            Students ({students.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? <ErrorBanner message={feedback} tone="warning" /> : null}

        {subTab === 'drivers' ? (
          <>
            <JceButton
              title="+ Bind / Add Driver UID to Bus"
              onPress={() =>
                setEditingDriver({
                  uid: '',
                  name: '',
                  email: '',
                  phone: '',
                  busId: buses[0]?.busId || 'BUS_01',
                  route: buses[0]?.route || '',
                  active: true,
                })
              }
              variant="primary"
            />

            {drivers.length === 0 ? (
              <EmptyState
                title="No Driver Records Found"
                subtitle="Bind a Firebase Auth Driver UID to a bus above."
              />
            ) : (
              drivers.map((d) => (
                <View key={d.uid} style={styles.card}>
                  <View style={styles.rowTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{d.name}</Text>
                      <Text style={styles.email}>{d.email}</Text>
                      <Text style={styles.meta}>
                        Assigned: {d.busId} ({d.route || 'Default Route'})
                      </Text>
                      <Text style={styles.uid}>UID: {d.uid}</Text>
                    </View>
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor: d.active
                            ? JCE_COLORS.liveBg
                            : JCE_COLORS.dangerBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          {
                            color: d.active
                              ? JCE_COLORS.liveText
                              : JCE_COLORS.dangerText,
                          },
                        ]}
                      >
                        {d.active ? 'ACTIVE' : 'INACTIVE'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={() =>
                        setEditingDriver({
                          uid: d.uid,
                          name: d.name,
                          email: d.email,
                          phone: d.phone || '',
                          busId: d.busId || 'BUS_01',
                          route: d.route || '',
                          active: d.active,
                        })
                      }
                    >
                      <Text style={styles.smallBtnText}>Reassign / Edit</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.smallBtnDanger}
                      disabled={togglingUid === d.uid}
                      onPress={async () => {
                        setTogglingUid(d.uid);
                        try {
                          const nextActive = !d.active;
                          await setDriverActiveStatus(d.uid, nextActive);
                          await onLogAction(
                            nextActive ? 'DRIVER_ACTIVATED' : 'DRIVER_DEACTIVATED',
                            d.uid,
                            d.email
                          );
                          setFeedback(
                            `${d.name || d.email} ${nextActive ? 'activated' : 'deactivated'}.`
                          );
                        } catch (err) {
                          Alert.alert('Update Failed', (err as Error).message);
                        } finally {
                          setTogglingUid(null);
                        }
                      }}
                    >
                      <Text style={styles.smallBtnDangerText}>
                        {togglingUid === d.uid
                          ? 'Updating...'
                          : d.active
                          ? 'Deactivate'
                          : 'Activate'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </>
        ) : (
          <>
            <TextInput
              style={styles.searchInput}
              placeholder="Search student by name, email, USN, or bus..."
              placeholderTextColor={JCE_COLORS.textMuted}
              value={search}
              onChangeText={setSearch}
            />

            {filteredStudents.length === 0 ? (
              <EmptyState
                title="No Students Found"
                subtitle="Students appear here when they register via the Student app."
              />
            ) : (
              filteredStudents.map((s) => {
                const isBusy = togglingUid === s.uid;
                const handleToggleStudent = async () => {
                  setTogglingUid(s.uid);
                  try {
                    const nextActive = !s.active;
                    await setStudentActiveStatus(s.uid, nextActive, {
                      name: s.name,
                      email: s.email,
                    });
                    await onLogAction(
                      nextActive ? 'STUDENT_ACTIVATED' : 'STUDENT_DEACTIVATED',
                      s.uid,
                      s.email
                    );
                    setFeedback(
                      `Student ${s.name || s.email} is now ${nextActive ? 'ACTIVE' : 'SUSPENDED'}.`
                    );
                  } catch (err) {
                    Alert.alert('Student Status Update Failed', (err as Error).message);
                  } finally {
                    setTogglingUid(null);
                  }
                };

                return (
                  <View key={s.uid} style={styles.card}>
                    <View style={styles.rowTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name}>{s.name}</Text>
                        <Text style={styles.email}>{s.email}</Text>
                        <Text style={styles.meta}>
                          USN: {s.usn || '--'} • Preferred Bus: {s.preferredBusId || 'BUS_01'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: s.active
                              ? JCE_COLORS.liveBg
                              : JCE_COLORS.dangerBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            {
                              color: s.active
                                ? JCE_COLORS.liveText
                                : JCE_COLORS.dangerText,
                            },
                          ]}
                        >
                          {s.active ? 'ACTIVE' : 'SUSPENDED'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.btnRow}>
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={handleToggleStudent}
                        style={s.active ? styles.smallBtnDanger : styles.smallBtn}
                      >
                        <Text
                          style={
                            s.active ? styles.smallBtnDangerText : styles.smallBtnText
                          }
                        >
                          {isBusy
                            ? 'Updating...'
                            : s.active
                            ? 'Suspend Student'
                            : 'Activate Student'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <Modal visible={Boolean(editingDriver)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={styles.modalCard}>
              <Text style={styles.name}>Driver Assignment</Text>
              <Text style={styles.hint}>
                Create the driver's Email/Password in Firebase Console Auth first,
                then paste their User UID below to bind them to a bus.
              </Text>

              <Text style={styles.label}>FIREBASE AUTH UID</Text>
              <TextInput
                style={styles.input}
                placeholder="Paste Driver UID"
                value={editingDriver?.uid || ''}
                onChangeText={(v) =>
                  setEditingDriver((p) => (p ? { ...p, uid: v } : p))
                }
              />

              <Text style={styles.label}>DRIVER NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Balu"
                value={editingDriver?.name || ''}
                onChangeText={(v) =>
                  setEditingDriver((p) => (p ? { ...p, name: v } : p))
                }
              />

              <Text style={styles.label}>DRIVER EMAIL</Text>
              <TextInput
                style={styles.input}
                placeholder="driver01@jce.ac.in"
                autoCapitalize="none"
                keyboardType="email-address"
                value={editingDriver?.email || ''}
                onChangeText={(v) =>
                  setEditingDriver((p) => (p ? { ...p, email: v } : p))
                }
              />

              <Text style={styles.label}>ASSIGNED BUS</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {buses.map((b) => {
                  const selected = editingDriver?.busId === b.busId;
                  return (
                    <TouchableOpacity
                      key={b.busId}
                      onPress={() =>
                        setEditingDriver((p) =>
                          p
                            ? {
                                ...p,
                                busId: b.busId,
                                route: b.route || p.route,
                              }
                            : p
                        )
                      }
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {b.busId} ({b.route})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.btnRow}>
                <JceButton
                  title="Cancel"
                  onPress={() => setEditingDriver(null)}
                  variant="outline"
                  style={{ flex: 1 }}
                />
                <JceButton
                  title="Save Driver"
                  onPress={handleSaveDriver}
                  loading={saving}
                  variant="primary"
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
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
    fontSize: 13,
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
  searchInput: {
    minHeight: 44,
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  name: {
    fontSize: 16,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  email: {
    fontSize: 13,
    fontWeight: '600',
    color: JCE_COLORS.blue,
  },
  meta: {
    fontSize: 12,
    color: JCE_COLORS.textSecondary,
    marginTop: 2,
  },
  uid: {
    fontSize: 11,
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    flex: 1,
    backgroundColor: JCE_COLORS.blueSubtle,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
  smallBtnDanger: {
    flex: 1,
    backgroundColor: JCE_COLORS.dangerBg,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnDangerText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.dangerText,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 14, 30, 0.65)',
    justifyContent: 'center',
  },
  modalScroll: {
    padding: JCE_SPACING.lg,
    justifyContent: 'center',
    flexGrow: 1,
  },
  modalCard: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    gap: 8,
  },
  hint: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    lineHeight: 17,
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
  chipsRow: {
    gap: 8,
    paddingVertical: 4,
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
