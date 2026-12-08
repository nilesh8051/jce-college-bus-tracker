import { ApprovalStatus, StudentProfile } from '@jce/common-services';
import { get, onValue, ref, set, update } from 'firebase/database';
import { createAuthAccount } from './authService';
import { getFirebaseDb } from './client';

export async function registerStudentAccount(input: {
  name: string;
  email: string;
  password: string;
  usn?: string;
  phone?: string;
  branch?: string;
  preferredBusId?: string;
  preferredStop?: string;
}): Promise<StudentProfile> {
  const user = await createAuthAccount(input.email, input.password);
  const now = Date.now();
  const profile: StudentProfile = {
    uid: user.uid,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    usn: input.usn?.trim().toUpperCase() || '',
    phone: input.phone?.trim() || '',
    branch: input.branch?.trim() || '',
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
    branch: profile.branch,
    preferredBusId: profile.preferredBusId,
    preferredStop: profile.preferredStop,
    role: 'student',
    active: false,
    approvalStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  });

  return profile;
}

function mapRawStudent(uid: string, val: Partial<StudentProfile>): StudentProfile {
  const rawStatus = val.approvalStatus;
  const resolvedApproval: ApprovalStatus =
    rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'rejected'
      ? rawStatus
      : 'approved';
  return {
    uid,
    name: val.name || 'JCE Student',
    email: val.email || '',
    usn: val.usn,
    phone: val.phone,
    branch: val.branch,
    preferredBusId: val.preferredBusId,
    preferredStop: val.preferredStop,
    role: 'student',
    active: val.active !== false,
    approvalStatus: resolvedApproval,
    rejectionReason: val.rejectionReason,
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
      'name' | 'usn' | 'phone' | 'branch' | 'preferredBusId' | 'preferredStop'
    >
  >
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `students/${uid}`), {
    ...updates,
    updatedAt: Date.now(),
  });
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
  fallback?: { name?: string; email?: string; rejectionReason?: string }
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
    approvalStatus,
    active,
    ...(fallback?.rejectionReason ? { rejectionReason: fallback.rejectionReason } : {}),
    updatedAt: Date.now(),
  });
}
