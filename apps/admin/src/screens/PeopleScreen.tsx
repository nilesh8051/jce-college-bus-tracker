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
  JCE_BRANCHES,
  JCE_SEMESTERS,
  StudentProfile,
  trackAppEvent,
} from '@jce/common-services';
import {
  createStudentByAdmin,
  deleteDriverRecordByAdmin,
  deleteStudentRecordByAdmin,
  setDriverActiveStatus,
  setDriverApprovalStatus,
  setStudentActiveStatus,
  setStudentApprovalStatus,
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
  adminUid: string;
  buses: BusTelemetry[];
  drivers: DriverProfile[];
  students: StudentProfile[];
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'suspended';

export const PeopleScreen: React.FC<PeopleScreenProps> = ({
  adminUid,
  buses,
  drivers,
  students,
  onLogAction,
}) => {
  const [subTab, setSubTab] = useState<'students' | 'drivers'>('students');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingUid, setTogglingUid] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    kind: 'student' | 'driver';
    uid: string;
    name: string;
    email: string;
    reason: string;
  } | null>(null);
  const [detailUser, setDetailUser] = useState<{
    kind: 'student' | 'driver';
    record: StudentProfile | DriverProfile;
  } | null>(null);

  const [addingStudent, setAddingStudent] = useState<{
    name: string;
    usn: string;
    phone: string;
    branch: string;
    semester: string;
    preferredBusId: string;
    email: string;
    password: string;
  } | null>(null);

  const matchesStatusFilter = (
    approvalStatus: 'pending' | 'approved' | 'rejected' | undefined,
    active: boolean
  ) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending') return approvalStatus === 'pending';
    if (statusFilter === 'rejected') return approvalStatus === 'rejected';
    if (statusFilter === 'suspended') {
      return approvalStatus !== 'pending' && approvalStatus !== 'rejected' && !active;
    }
    return approvalStatus !== 'pending' && approvalStatus !== 'rejected' && active;
  };

  const filteredDrivers = drivers.filter((d) => {
    if (!matchesStatusFilter(d.approvalStatus, d.active)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.email.toLowerCase().includes(q) ||
      (d.busId || '').toLowerCase().includes(q) ||
      (d.phone || '').toLowerCase().includes(q) ||
      (d.licenseId || '').toLowerCase().includes(q)
    );
  });

  const pendingDrivers = filteredDrivers.filter((d) => d.approvalStatus === 'pending');
  const otherDrivers = filteredDrivers.filter((d) => d.approvalStatus !== 'pending');

  const filteredStudents = students.filter((s) => {
    if (!matchesStatusFilter(s.approvalStatus, s.active)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.usn || '').toLowerCase().includes(q) ||
      (s.branch || '').toLowerCase().includes(q) ||
      (s.department || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.preferredBusId || '').toLowerCase().includes(q)
    );
  });

  const pendingStudents = filteredStudents.filter(
    (s) => s.approvalStatus === 'pending'
  );
  const otherStudents = filteredStudents.filter(
    (s) => s.approvalStatus !== 'pending'
  );

  const handleAddStudent = async () => {
    if (!addingStudent) return;
    if (
      !addingStudent.name.trim() ||
      !addingStudent.email.trim() ||
      addingStudent.password.length < 6
    ) {
      Alert.alert(
        'Required Fields',
        'Student Name, College Email, and Password (min 6 characters) are required.'
      );
      return;
    }
    setSaving(true);
    try {
      const created = await createStudentByAdmin({
        ...addingStudent,
        adminUid,
      });
      await onLogAction('STUDENT_CREATED', created.uid, `${created.name} (${created.email})`);
      setFeedback(`Created & approved student account for ${created.name} (${created.email}).`);
      setAddingStudent(null);
    } catch (err) {
      Alert.alert('Add Student Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = (s: StudentProfile) => {
    Alert.alert(
      `Delete ${s.name}?`,
      `This deletes /students/${s.uid} and revokes Firebase RTDB access immediately via /deletedUsers. (On Firebase Spark, full Auth UID purge requires an Admin SDK/Apps Script job.)`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Student',
          style: 'destructive',
          onPress: async () => {
            setTogglingUid(s.uid);
            try {
              await deleteStudentRecordByAdmin(s.uid);
              await onLogAction('STUDENT_DELETED', s.uid, `${s.name} (${s.email})`);
              setFeedback(`Removed student ${s.name} (${s.email}) and revoked access.`);
            } catch (err) {
              Alert.alert('Delete Failed', (err as Error).message);
            } finally {
              setTogglingUid(null);
            }
          },
        },
      ]
    );
  };

  const handleDeleteDriver = (d: DriverProfile) => {
    Alert.alert(
      `Delete Driver ${d.name}?`,
      `This deletes /drivers/${d.uid} and revokes RTDB access immediately via /deletedUsers. (Full Auth UID deletion requires Admin SDK/Apps Script on Spark.)`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Driver',
          style: 'destructive',
          onPress: async () => {
            setTogglingUid(d.uid);
            try {
              await deleteDriverRecordByAdmin(d.uid);
              await onLogAction('DRIVER_DELETED', d.uid, `${d.name} (${d.email})`);
              setFeedback(`Removed driver ${d.name} (${d.email}) and revoked access.`);
            } catch (err) {
              Alert.alert('Delete Failed', (err as Error).message);
            } finally {
              setTogglingUid(null);
            }
          },
        },
      ]
    );
  };

  const renderStudentCard = (s: StudentProfile) => {
    const isBusy = togglingUid === s.uid;
    const isPending = s.approvalStatus === 'pending';
    const isRejected = s.approvalStatus === 'rejected';

    const statusBadge = isPending
      ? { bg: JCE_COLORS.staleBg, fg: JCE_COLORS.staleText, label: 'PENDING' }
      : isRejected
      ? { bg: JCE_COLORS.dangerBg, fg: JCE_COLORS.dangerText, label: 'REJECTED' }
      : s.active
      ? { bg: JCE_COLORS.liveBg, fg: JCE_COLORS.liveText, label: 'APPROVED • ACTIVE' }
      : { bg: JCE_COLORS.dangerBg, fg: JCE_COLORS.dangerText, label: 'SUSPENDED' };

    const runStudentAction = async (
      mode: 'approve' | 'reject' | 'toggle_active'
    ) => {
      setTogglingUid(s.uid);
      try {
        if (mode === 'approve') {
          await setStudentApprovalStatus(s.uid, 'approved', true, {
            name: s.name,
            email: s.email,
            adminUid,
          });
          trackAppEvent('admin', 'student_approved', '/people');
          await onLogAction('STUDENT_APPROVED', s.uid, `${s.name} (${s.usn || s.email})`);
          setFeedback(`Approved ${s.name} — student login & tracking enabled.`);
        } else if (mode === 'reject') {
          setRejectTarget({
            kind: 'student',
            uid: s.uid,
            name: s.name,
            email: s.email,
            reason: 'Not verified as an authorized JCE student.',
          });
          setTogglingUid(null);
          return;
        } else {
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
        }
      } catch (err) {
        Alert.alert('Student Action Failed', (err as Error).message);
      } finally {
        setTogglingUid(null);
      }
    };

    return (
      <View
        key={s.uid}
        style={[styles.card, isPending && styles.pendingCard]}
      >
        <View style={styles.rowTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{s.name}</Text>
            <Text style={styles.email}>{s.email}</Text>
            <Text style={styles.meta}>
              USN: {s.usn || '--'} • Branch: {s.branch || '--'}
            </Text>
            <Text style={styles.meta}>
              Mobile: {s.phone || '--'} • Bus: {s.preferredBusId || 'BUS_01'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setDetailUser({ kind: 'student', record: s })}>
            <View style={[styles.badge, { backgroundColor: statusBadge.bg }]}>
              <Text style={[styles.badgeText, { color: statusBadge.fg }]}>
                {statusBadge.label}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.btnRow}>
          {isPending || isRejected ? (
            <>
              <TouchableOpacity
                disabled={isBusy}
                onPress={() => runStudentAction('approve')}
                style={styles.smallBtnApprove}
              >
                <Text style={styles.smallBtnApproveText}>
                  {isBusy ? 'Saving...' : 'Approve Student'}
                </Text>
              </TouchableOpacity>
              {!isRejected ? (
                <TouchableOpacity
                  disabled={isBusy}
                  onPress={() => runStudentAction('reject')}
                  style={styles.smallBtnDanger}
                >
                  <Text style={styles.smallBtnDangerText}>Reject</Text>
                </TouchableOpacity>
              ) : null}
            </>
          ) : (
            <>
              <TouchableOpacity
                disabled={isBusy}
                onPress={() => runStudentAction('toggle_active')}
                style={s.active ? styles.smallBtnDanger : styles.smallBtnApprove}
              >
                <Text
                  style={
                    s.active
                      ? styles.smallBtnDangerText
                      : styles.smallBtnApproveText
                  }
                >
                  {isBusy
                    ? 'Updating...'
                    : s.active
                    ? 'Suspend Student'
                    : 'Activate Student'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isBusy}
                onPress={() => runStudentAction('reject')}
                style={styles.smallBtnNeutral}
              >
                <Text style={styles.smallBtnNeutralText}>Reject</Text>
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            disabled={isBusy}
            onPress={() => handleDeleteStudent(s)}
            style={styles.smallBtnDanger}
          >
            <Text style={styles.smallBtnDangerText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderDriverCard = (d: DriverProfile) => {
    const isBusy = togglingUid === d.uid;
    const isPending = d.approvalStatus === 'pending';
    const isRejected = d.approvalStatus === 'rejected';

    const statusBadge = isPending
      ? { bg: JCE_COLORS.staleBg, fg: JCE_COLORS.staleText, label: 'PENDING' }
      : isRejected
      ? { bg: JCE_COLORS.dangerBg, fg: JCE_COLORS.dangerText, label: 'REJECTED' }
      : d.active
      ? { bg: JCE_COLORS.liveBg, fg: JCE_COLORS.liveText, label: 'ACTIVE' }
      : { bg: JCE_COLORS.dangerBg, fg: JCE_COLORS.dangerText, label: 'INACTIVE' };

    return (
      <View
        key={d.uid}
        style={[styles.card, isPending && styles.pendingCard]}
      >
        <View style={styles.rowTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{d.name}</Text>
            <Text style={styles.email}>{d.email}</Text>
            <Text style={styles.meta}>
              Bus: {d.busId || 'Unassigned'} ({d.route || 'Default Route'})
            </Text>
            <Text style={styles.meta}>
              Mobile: {d.phone || '--'}
              {d.licenseId ? ` • ID: ${d.licenseId}` : ''}
            </Text>
            <Text style={styles.uid}>UID: {d.uid}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: statusBadge.bg }]}>
            <Text style={[styles.badgeText, { color: statusBadge.fg }]}>
              {statusBadge.label}
            </Text>
          </View>
        </View>

        <View style={styles.btnRow}>
          {isPending || isRejected ? (
            <>
              <TouchableOpacity
                disabled={isBusy}
                style={styles.smallBtnApprove}
                onPress={async () => {
                  setTogglingUid(d.uid);
                  try {
                    const targetBus = d.busId || buses[0]?.busId || 'BUS_01';
                    const busObj = buses.find((b) => b.busId === targetBus);
                    await setDriverApprovalStatus(d.uid, 'approved', true, {
                      busId: targetBus,
                      route: d.route || busObj?.route || '',
                      adminUid,
                      authorizedRoutes: d.authorizedRoutes || { [targetBus]: true },
                    });
                    trackAppEvent('admin', 'driver_approved', '/people');
                    await onLogAction(
                      'DRIVER_APPROVED',
                      d.uid,
                      `${d.name} -> ${targetBus}`
                    );
                    setFeedback(`Approved driver ${d.name} (${targetBus}).`);
                  } catch (err) {
                    Alert.alert('Approve Failed', (err as Error).message);
                  } finally {
                    setTogglingUid(null);
                  }
                }}
              >
                <Text style={styles.smallBtnApproveText}>
                  {isBusy ? 'Approving...' : 'Approve & Activate'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.smallBtnNeutral}
                onPress={() => setDetailUser({ kind: 'driver', record: d })}
              >
                <Text style={styles.smallBtnNeutralText}>Details</Text>
              </TouchableOpacity>
              {!isRejected ? (
                <TouchableOpacity
                  disabled={isBusy}
                  style={styles.smallBtnDanger}
                  onPress={() =>
                    setRejectTarget({
                      kind: 'driver',
                      uid: d.uid,
                      name: d.name,
                      email: d.email,
                      reason: 'Declined by Fleet Administrator.',
                    })
                  }
                >
                  <Text style={styles.smallBtnDangerText}>Reject</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                disabled={isBusy}
                style={styles.smallBtnDanger}
                onPress={() => handleDeleteDriver(d)}
              >
                <Text style={styles.smallBtnDangerText}>Delete</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={styles.smallBtnNeutral}
                onPress={() => setDetailUser({ kind: 'driver', record: d })}
              >
                <Text style={styles.smallBtnNeutralText}>Details</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={d.active ? styles.smallBtnDeactivate : styles.smallBtnApprove}
                disabled={isBusy}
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
                <Text
                  style={
                    d.active ? styles.smallBtnDeactivateText : styles.smallBtnApproveText
                  }
                >
                  {isBusy
                    ? 'Updating...'
                    : d.active
                    ? 'Deactivate'
                    : 'Activate'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isBusy}
                style={styles.smallBtnDanger}
                onPress={() => handleDeleteDriver(d)}
              >
                <Text style={styles.smallBtnDangerText}>Delete</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <View style={styles.subTabs}>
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
            {pendingStudents.length > 0 ? ` • ${pendingStudents.length} Pending` : ''}
          </Text>
        </TouchableOpacity>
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
            {pendingDrivers.length > 0 ? ` • ${pendingDrivers.length} Pending` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {feedback ? <ErrorBanner message={feedback} tone="warning" /> : null}

        <TextInput
          style={styles.searchInput}
          placeholder={
            subTab === 'students'
              ? 'Search student by name, USN, branch, phone, email, bus...'
              : 'Search driver by name, email, phone, bus, license...'
          }
          placeholderTextColor={JCE_COLORS.textMuted}
          value={search}
          onChangeText={setSearch}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'approved', label: 'Approved' },
              { id: 'rejected', label: 'Rejected' },
              { id: 'suspended', label: 'Suspended' },
            ] as const
          ).map((f) => {
            const active = statusFilter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setStatusFilter(f.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {subTab === 'students' ? (
          <>
            <JceButton
              title="+ Add New Student Account"
              onPress={() =>
                setAddingStudent({
                  name: '',
                  usn: '',
                  phone: '',
                  branch: JCE_BRANCHES[0],
                  semester: '1st',
                  preferredBusId: buses[0]?.busId || 'BUS_01',
                  email: '',
                  password: '',
                })
              }
              variant="primary"
            />

            {pendingStudents.length > 0 ? (
              <>
                <Text style={styles.groupHeader}>
                  PENDING STUDENT APPROVAL REQUESTS ({pendingStudents.length})
                </Text>
                {pendingStudents.map(renderStudentCard)}
              </>
            ) : null}

            <Text style={styles.groupHeader}>
              ALL REGISTERED STUDENTS ({otherStudents.length})
            </Text>
            {otherStudents.length === 0 && pendingStudents.length === 0 ? (
              <EmptyState
                title="No Students Found"
                subtitle="New student registration requests appear here automatically for approval."
              />
            ) : (
              otherStudents.map(renderStudentCard)
            )}
          </>
        ) : (
          <>
            <ErrorBanner
              message="Driver approvals & account controls live here. Assign drivers & routes inside the FLEET tab."
              tone="warning"
            />

            {pendingDrivers.length > 0 ? (
              <>
                <Text style={styles.groupHeader}>
                  PENDING DRIVER REQUESTS ({pendingDrivers.length})
                </Text>
                {pendingDrivers.map(renderDriverCard)}
              </>
            ) : null}

            <Text style={styles.groupHeader}>
              REGISTERED DRIVERS ({otherDrivers.length})
            </Text>
            {drivers.length === 0 ? (
              <EmptyState
                title="No Driver Records Found"
                subtitle="Drivers can register in the Driver app or be bound by UID above."
              />
            ) : (
              otherDrivers.map(renderDriverCard)
            )}
          </>
        )}
      </ScrollView>

      {/* Add Student Modal (Uses Secondary App Instance — Keeps Admin Logged In) */}
      <Modal visible={Boolean(addingStudent)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <Text style={styles.name}>Add Authorized Student</Text>
              <Text style={styles.hint}>
                Creates a pre-approved student account in Firebase Auth &amp; RTDB without
                signing you out.
              </Text>

              <Text style={styles.label}>FULL NAME *</Text>
              <TextInput
                style={styles.input}
                placeholder="Student full name"
                value={addingStudent?.name || ''}
                onChangeText={(v) =>
                  setAddingStudent((p) => (p ? { ...p, name: v } : p))
                }
              />
              <Text style={styles.label}>USN / COLLEGE ID</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter student USN"
                autoCapitalize="characters"
                value={addingStudent?.usn || ''}
                onChangeText={(v) =>
                  setAddingStudent((p) => (p ? { ...p, usn: v } : p))
                }
              />
              <Text style={styles.label}>MOBILE NUMBER</Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit phone"
                keyboardType="phone-pad"
                value={addingStudent?.phone || ''}
                onChangeText={(v) =>
                  setAddingStudent((p) => (p ? { ...p, phone: v } : p))
                }
              />
              <Text style={styles.label}>BRANCH</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                {JCE_BRANCHES.map((b) => (
                  <TouchableOpacity
                    key={b}
                    onPress={() => setAddingStudent((p) => (p ? { ...p, branch: b } : p))}
                    style={[styles.chip, addingStudent?.branch === b && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, addingStudent?.branch === b && styles.chipTextActive]}>{b}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>SEMESTER</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                {JCE_SEMESTERS.map((s) => (
                  <TouchableOpacity
                    key={s}
                    onPress={() => setAddingStudent((p) => (p ? { ...p, semester: s } : p))}
                    style={[styles.chip, addingStudent?.semester === s && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, addingStudent?.semester === s && styles.chipTextActive]}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>PREFERRED BUS</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                {buses.map((b) => (
                  <TouchableOpacity
                    key={b.busId}
                    onPress={() => setAddingStudent((p) => (p ? { ...p, preferredBusId: b.busId } : p))}
                    style={[styles.chip, addingStudent?.preferredBusId === b.busId && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, addingStudent?.preferredBusId === b.busId && styles.chipTextActive]}>
                      {b.busId.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>EMAIL ADDRESS *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter email address"
                autoCapitalize="none"
                keyboardType="email-address"
                value={addingStudent?.email || ''}
                onChangeText={(v) =>
                  setAddingStudent((p) => (p ? { ...p, email: v } : p))
                }
              />
              <Text style={styles.label}>INITIAL PASSWORD * (Min 6 chars)</Text>
              <TextInput
                style={styles.input}
                placeholder="Minimum 6 characters"
                secureTextEntry
                value={addingStudent?.password || ''}
                onChangeText={(v) =>
                  setAddingStudent((p) => (p ? { ...p, password: v } : p))
                }
              />

              <View style={styles.btnRow}>
                <JceButton
                  title="Cancel"
                  onPress={() => setAddingStudent(null)}
                  variant="outline"
                  style={{ flex: 1 }}
                />
                <JceButton
                  title="Create Student"
                  onPress={handleAddStudent}
                  loading={saving}
                  variant="primary"
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Rejection Reason Modal */}
      <Modal visible={Boolean(rejectTarget)} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { margin: 20 }]}>
            <Text style={styles.name}>Reject Registration</Text>
            <Text style={styles.hint}>
              Provide a clear reason shown to {rejectTarget?.name}.
            </Text>
            <TextInput
              style={styles.input}
              value={rejectTarget?.reason || ''}
              onChangeText={(v) =>
                setRejectTarget((p) => (p ? { ...p, reason: v } : p))
              }
              placeholder="Rejection reason"
            />
            <View style={styles.btnRow}>
              <JceButton
                title="Cancel"
                onPress={() => setRejectTarget(null)}
                variant="outline"
                style={{ flex: 1 }}
              />
              <JceButton
                title="Confirm Reject"
                variant="danger"
                style={{ flex: 1 }}
                onPress={async () => {
                  if (!rejectTarget) return;
                  setTogglingUid(rejectTarget.uid);
                  try {
                    if (rejectTarget.kind === 'student') {
                      await setStudentApprovalStatus(
                        rejectTarget.uid,
                        'rejected',
                        false,
                        {
                          name: rejectTarget.name,
                          email: rejectTarget.email,
                          rejectionReason: rejectTarget.reason.trim(),
                          adminUid,
                        }
                      );
                      trackAppEvent('admin', 'student_rejected', '/people');
                      await onLogAction(
                        'STUDENT_REJECTED',
                        rejectTarget.uid,
                        rejectTarget.reason.trim()
                      );
                    } else {
                      await setDriverApprovalStatus(
                        rejectTarget.uid,
                        'rejected',
                        false,
                        {
                          rejectionReason: rejectTarget.reason.trim(),
                          adminUid,
                        }
                      );
                      trackAppEvent('admin', 'driver_rejected', '/people');
                      await onLogAction(
                        'DRIVER_REJECTED',
                        rejectTarget.uid,
                        rejectTarget.reason.trim()
                      );
                    }
                    setFeedback(`Rejected ${rejectTarget.name}.`);
                    setRejectTarget(null);
                  } catch (err) {
                    Alert.alert('Reject Failed', (err as Error).message);
                  } finally {
                    setTogglingUid(null);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Detailed Audit Profile Modal */}
      <Modal visible={Boolean(detailUser)} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { margin: 20 }]}>
            <Text style={styles.name}>
              {detailUser?.record.name} ({detailUser?.kind.toUpperCase()})
            </Text>
            <Text style={styles.meta}>UID: {detailUser?.record.uid}</Text>
            <Text style={styles.meta}>Email: {detailUser?.record.email}</Text>
            <Text style={styles.meta}>Role: {detailUser?.record.role}</Text>
            <Text style={styles.meta}>
              Status: {detailUser?.record.approvalStatus || 'approved'} • Active:{' '}
              {detailUser?.record.active ? 'true' : 'false'}
            </Text>
            {detailUser?.record.createdAt ? (
              <Text style={styles.meta}>
                Registered: {new Date(detailUser.record.createdAt).toLocaleString()}
              </Text>
            ) : null}
            {detailUser?.record.approvedAt ? (
              <Text style={styles.meta}>
                Approved: {new Date(detailUser.record.approvedAt).toLocaleString()}
                {detailUser.record.approvedBy
                  ? ` by ${detailUser.record.approvedBy}`
                  : ''}
              </Text>
            ) : null}
            {detailUser?.record.rejectedAt ? (
              <Text style={styles.meta}>
                Rejected: {new Date(detailUser.record.rejectedAt).toLocaleString()}
              </Text>
            ) : null}
            <JceButton
              title="Close Details"
              onPress={() => setDetailUser(null)}
              variant="outline"
            />
          </View>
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
  groupHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.navy,
    letterSpacing: 0.7,
    marginTop: 4,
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
  pendingCard: {
    borderColor: JCE_COLORS.gold,
    borderWidth: 1.5,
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
  smallBtnApprove: {
    flex: 1,
    backgroundColor: JCE_COLORS.liveBg,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: JCE_COLORS.live,
  },
  smallBtnApproveText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.liveText,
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
  smallBtnDeactivate: {
    flex: 1,
    backgroundColor: '#F97316',
    borderWidth: 1,
    borderColor: '#EA580C',
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnDeactivateText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  smallBtnNeutral: {
    paddingHorizontal: 14,
    backgroundColor: JCE_COLORS.bgSubtle,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnNeutralText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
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
    minHeight: 44,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
    paddingHorizontal: 10,
    fontSize: 14,
    color: JCE_COLORS.textPrimary,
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
