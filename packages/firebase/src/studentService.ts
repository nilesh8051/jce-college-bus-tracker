import { ApprovalStatus, StudentProfile } from '@jce/common-services';
import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import { get, onValue, ref, remove, set, update } from 'firebase/database';
import { createAuthAccount, signOutUser } from './authService';
import { getFirebaseAuth, getFirebaseDb } from './client';
import { FIREBASE_CONFIG } from './config';

export async function registerStudentAccount(input: {
  name: string;
  email: string;
  password: string;
  usn?: string;
  phone?: string;
  department?: string;
  semester?: string;
  branch?: string;
  preferredBusId?: string;
  preferredStop?: string;
}): Promise<StudentProfile> {
  const user = await createAuthAccount(input.email, input.password);
  const now = Date.now();
  const cleanDept = input.department?.trim() || input.branch?.trim() || '';
  const profile: StudentProfile = {
    uid: user.uid,
    name: input.name.trim(),
    email: (user.email || input.email).trim().toLowerCase(),
    usn: input.usn?.trim().toUpperCase() || '',
    phone: input.phone?.trim() || '',
    department: cleanDept,
    semester: input.semester?.trim() || '',
    branch: cleanDept,
    preferredBusId: input.preferredBusId || 'BUS_01',
    preferredStop: input.preferredStop || '',
    role: 'student',
    active: false,
    approvalStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  };

  const db = getFirebaseDb();
  await set(ref(db, `students/${user.uid}`), {
    name: profile.name,
    email: profile.email,
    usn: profile.usn,
    phone: profile.phone,
    department: profile.department,
    semester: profile.semester,
    branch: profile.branch,
    preferredBusId: profile.preferredBusId,
    preferredStop: profile.preferredStop,
    role: 'student',
    active: false,
    approvalStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  });

  // Immediately sign out so pending students cannot retain an active session on protected screens
  await signOutUser().catch(() => {});

  return profile;
}

function mapRawStudent(uid: string, val: Partial<StudentProfile>): StudentProfile {
  const rawStatus = val.approvalStatus;
  const resolvedApproval: ApprovalStatus =
    rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'rejected'
      ? rawStatus
      : 'approved';
  const dept = val.department || val.branch || '';
  return {
    uid,
    name: val.name || 'JCE Student',
    email: val.email || '',
    usn: val.usn,
    phone: val.phone,
    department: dept,
    semester: val.semester || '',
    branch: val.branch || dept,
    photoUrl: val.photoUrl || '',
    preferredBusId: val.preferredBusId,
    preferredStop: val.preferredStop,
    alertEnabled: val.alertEnabled === true,
    alertRadiusMeters:
      typeof val.alertRadiusMeters === 'number' && val.alertRadiusMeters > 0
        ? val.alertRadiusMeters
        : 1000,
    role: 'student',
    active: val.active !== false,
    approvalStatus: resolvedApproval,
    rejectionReason: val.rejectionReason,
    approvedBy: val.approvedBy,
    approvedAt: val.approvedAt,
    rejectedAt: val.rejectedAt,
    createdAt: val.createdAt || 0,
    updatedAt: val.updatedAt,
  };
}

export async function fetchStudentProfile(
  uid: string
): Promise<StudentProfile | null> {
  const db = getFirebaseDb();
  const snapshot = await get(ref(db, `students/${uid}`));
  if (!snapshot.exists()) return null;
  return mapRawStudent(uid, snapshot.val() as Partial<StudentProfile>);
}

export async function updateStudentProfile(
  uid: string,
  updates: Partial<
    Pick<
      StudentProfile,
      | 'name'
      | 'usn'
      | 'phone'
      | 'department'
      | 'semester'
      | 'branch'
      | 'photoUrl'
      | 'preferredBusId'
      | 'preferredStop'
      | 'alertEnabled'
      | 'alertRadiusMeters'
    >
  >
): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Authentication session expired. Please sign in again to update your profile.');
  }

  const cleanPatch: Record<string, string | number | boolean> = {
    updatedAt: Date.now(),
  };

  if (typeof updates.name === 'string' && updates.name.trim()) {
    cleanPatch.name = updates.name.trim().slice(0, 120);
  }
  if (typeof updates.usn === 'string') {
    cleanPatch.usn = updates.usn.trim().toUpperCase().slice(0, 40);
  }
  if (typeof updates.phone === 'string') {
    cleanPatch.phone = updates.phone.trim().slice(0, 30);
  }
  if (typeof updates.department === 'string') {
    cleanPatch.department = updates.department.trim().slice(0, 60);
    cleanPatch.branch = updates.department.trim().slice(0, 60);
  } else if (typeof updates.branch === 'string') {
    cleanPatch.branch = updates.branch.trim().slice(0, 60);
    cleanPatch.department = updates.branch.trim().slice(0, 60);
  }
  if (typeof updates.semester === 'string') {
    cleanPatch.semester = updates.semester.trim().slice(0, 20);
  }
  if (typeof updates.photoUrl === 'string') {
    cleanPatch.photoUrl = updates.photoUrl.trim().slice(0, 400);
  }
  if (typeof updates.preferredBusId === 'string' && updates.preferredBusId.trim()) {
    cleanPatch.preferredBusId = updates.preferredBusId.trim().slice(0, 40);
  }
  if (typeof updates.preferredStop === 'string') {
    cleanPatch.preferredStop = updates.preferredStop.trim().slice(0, 100);
  }
  if (typeof updates.alertEnabled === 'boolean') {
    cleanPatch.alertEnabled = updates.alertEnabled;
  }
  if (
    typeof updates.alertRadiusMeters === 'number' &&
    !Number.isNaN(updates.alertRadiusMeters) &&
    updates.alertRadiusMeters >= 100 &&
    updates.alertRadiusMeters <= 20000
  ) {
    cleanPatch.alertRadiusMeters = Math.round(updates.alertRadiusMeters);
  }

  const db = getFirebaseDb();
  await update(ref(db, `students/${uid}`), cleanPatch);
}

export function subscribeToAllStudents(
  onData: (students: StudentProfile[]) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(
    ref(db, 'students'),
    (snapshot) => {
      const raw = snapshot.val() as Record<string, Partial<StudentProfile>> | null;
      if (!raw) {
        onData([]);
        return;
      }
      const list: StudentProfile[] = Object.keys(raw)
        .filter((uid) => Boolean(raw[uid]))
        .map((uid) => mapRawStudent(uid, raw[uid] as Partial<StudentProfile>));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeToStudentProfile(
  uid: string,
  onData: (profile: StudentProfile | null) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(
    ref(db, `students/${uid}`),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(mapRawStudent(uid, snapshot.val() as Partial<StudentProfile>));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function setStudentActiveStatus(
  uid: string,
  active: boolean,
  fallback?: { name?: string; email?: string }
): Promise<void> {
  const db = getFirebaseDb();
  const targetRef = ref(db, `students/${uid}`);
  const snap = await get(targetRef);
  const existing = (snap.exists() ? snap.val() : {}) as Partial<StudentProfile>;

  const safeName =
    existing.name && String(existing.name).trim().length > 0
      ? String(existing.name).trim()
      : fallback?.name?.trim() || 'JCE Student';
  const safeEmail =
    existing.email && String(existing.email).trim().length > 0
      ? String(existing.email).trim()
      : fallback?.email?.trim() || 'student@jce.ac.in';

  await update(targetRef, {
    name: safeName,
    email: safeEmail,
    role: 'student',
    active,
    ...(active ? { approvalStatus: 'approved' } : {}),
    updatedAt: Date.now(),
  });
}

export async function setStudentApprovalStatus(
  uid: string,
  approvalStatus: ApprovalStatus,
  active: boolean,
  fallback?: {
    name?: string;
    email?: string;
    rejectionReason?: string;
    adminUid?: string;
  }
): Promise<void> {
  const db = getFirebaseDb();
  const targetRef = ref(db, `students/${uid}`);
  const snap = await get(targetRef);
  const existing = (snap.exists() ? snap.val() : {}) as Partial<StudentProfile>;

  const safeName =
    existing.name && String(existing.name).trim().length > 0
      ? String(existing.name).trim()
      : fallback?.name?.trim() || 'JCE Student';
  const safeEmail =
    existing.email && String(existing.email).trim().length > 0
      ? String(existing.email).trim()
      : fallback?.email?.trim() || 'student@jce.ac.in';

  const now = Date.now();
  await update(targetRef, {
    name: safeName,
    email: safeEmail,
    role: 'student',
    approvalStatus,
    active,
    ...(approvalStatus === 'approved'
      ? { approvedBy: fallback?.adminUid || '', approvedAt: now }
      : {}),
    ...(approvalStatus === 'rejected'
      ? {
          rejectedAt: now,
          rejectionReason:
            fallback?.rejectionReason ||
            'Not verified as an authorized JCE student.',
        }
      : {}),
    updatedAt: now,
  });
}

/**
 * Admin helper to create a new student Auth account + RTDB record using a
 * secondary Firebase App instance so the Admin stays signed in.
 */
export async function createStudentByAdmin(input: {
  name: string;
  email: string;
  password: string;
  usn?: string;
  phone?: string;
  branch?: string;
  semester?: string;
  preferredBusId?: string;
  adminUid?: string;
}): Promise<StudentProfile> {
  const appName = `admin-student-creator-${Date.now()}`;
  const secondaryApp = initializeApp(FIREBASE_CONFIG, appName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cleanEmail = input.email.trim().toLowerCase();
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      input.password
    );
    const uid = cred.user.uid;
    const now = Date.now();
    const cleanDept = input.branch?.trim() || 'CSE';
    const profile: StudentProfile = {
      uid,
      name: input.name.trim(),
      email: cleanEmail,
      usn: input.usn?.trim().toUpperCase() || '',
      phone: input.phone?.trim() || '',
      branch: cleanDept,
      department: cleanDept,
      semester: input.semester?.trim() || '1st',
      preferredBusId: input.preferredBusId || 'BUS_01',
      preferredStop: '',
      role: 'student',
      active: true,
      approvalStatus: 'approved',
      approvedBy: input.adminUid || '',
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const db = getFirebaseDb();
    await set(ref(db, `students/${uid}`), {
      name: profile.name,
      email: profile.email,
      usn: profile.usn,
      phone: profile.phone,
      branch: profile.branch,
      department: profile.department,
      semester: profile.semester,
      preferredBusId: profile.preferredBusId,
      preferredStop: '',
      alertEnabled: false,
      alertRadiusMeters: 1000,
      role: 'student',
      active: true,
      approvalStatus: 'approved',
      approvedBy: profile.approvedBy,
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await signOut(secondaryAuth).catch(() => {});
    return profile;
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

/**
 * Deletes a student's RTDB profile and flags /deletedUsers/{uid} so
 * security rules immediately revoke client read/write access on Spark.
 * Full Firebase Auth UID deletion requires Admin SDK / Apps Script.
 */
export async function deleteStudentRecordByAdmin(uid: string): Promise<void> {
  const db = getFirebaseDb();
  await set(ref(db, `deletedUsers/${uid}`), {
    role: 'student',
    deletedAt: Date.now(),
  });
  await remove(ref(db, `students/${uid}`));
}
