import { StudentProfile } from '@jce/common-services';
import { get, onValue, ref, set, update } from 'firebase/database';
import { createAuthAccount } from './authService';
import { getFirebaseDb } from './client';

export async function registerStudentAccount(input: {
  name: string;
  email: string;
  password: string;
  usn?: string;
  phone?: string;
  preferredBusId?: string;
  preferredStop?: string;
}): Promise<StudentProfile> {
  const user = await createAuthAccount(input.email, input.password);
  const now = Date.now();
  const profile: StudentProfile = {
    uid: user.uid,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    usn: input.usn?.trim() || '',
    phone: input.phone?.trim() || '',
    preferredBusId: input.preferredBusId || 'BUS_01',
    preferredStop: input.preferredStop || '',
    role: 'student',
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  const db = getFirebaseDb();
  await set(ref(db, `students/${user.uid}`), {
    name: profile.name,
    email: profile.email,
    usn: profile.usn,
    phone: profile.phone,
    preferredBusId: profile.preferredBusId,
    preferredStop: profile.preferredStop,
    role: 'student',
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  return profile;
}

export async function fetchStudentProfile(
  uid: string
): Promise<StudentProfile | null> {
  const db = getFirebaseDb();
  const snapshot = await get(ref(db, `students/${uid}`));
  if (!snapshot.exists()) return null;
  const val = snapshot.val() as Partial<StudentProfile>;
  return {
    uid,
    name: val.name || 'JCE Student',
    email: val.email || '',
    usn: val.usn,
    phone: val.phone,
    preferredBusId: val.preferredBusId,
    preferredStop: val.preferredStop,
    role: 'student',
    active: val.active !== false,
    createdAt: val.createdAt || 0,
    updatedAt: val.updatedAt,
  };
}

export async function updateStudentProfile(
  uid: string,
  updates: Partial<Pick<StudentProfile, 'name' | 'usn' | 'phone' | 'preferredBusId' | 'preferredStop'>>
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
      const list: StudentProfile[] = Object.keys(raw).map((uid) => ({
        uid,
        name: raw[uid]?.name || 'Student',
        email: raw[uid]?.email || '',
        usn: raw[uid]?.usn,
        phone: raw[uid]?.phone,
        preferredBusId: raw[uid]?.preferredBusId,
        preferredStop: raw[uid]?.preferredStop,
        role: 'student',
        active: raw[uid]?.active !== false,
        createdAt: raw[uid]?.createdAt || 0,
        updatedAt: raw[uid]?.updatedAt,
      }));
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
      const val = snapshot.val() as Partial<StudentProfile>;
      onData({
        uid,
        name: val.name || 'JCE Student',
        email: val.email || '',
        usn: val.usn,
        phone: val.phone,
        preferredBusId: val.preferredBusId,
        preferredStop: val.preferredStop,
        role: 'student',
        active: val.active !== false,
        createdAt: val.createdAt || 0,
        updatedAt: val.updatedAt,
      });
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
    updatedAt: Date.now(),
  });
}
