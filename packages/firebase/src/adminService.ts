import { AdminProfile, AuditLogEntry } from '@jce/common-services';
import {
  get,
  limitToLast,
  onValue,
  orderByChild,
  push,
  query,
  ref,
} from 'firebase/database';
import { getFirebaseDb } from './client';

export interface AdminVerificationResult {
  isAuthorized: boolean;
  status: 'AUTHORIZED' | 'NOT_ADMIN' | 'INACTIVE_ADMIN' | 'READ_ERROR';
  profile: AdminProfile | null;
  errorMessage: string | null;
}

/**
 * Verifies Super Admin role strictly from /admins/{uid}.
 * Client apps can never self-create /admins records (rules enforce .write: false).
 */
export async function verifyAdminAccess(
  uid: string
): Promise<AdminVerificationResult> {
  const db = getFirebaseDb();
  const cleanUid = String(uid).trim();

  try {
    const snap = await get(ref(db, `admins/${cleanUid}`));
    if (!snap.exists()) {
      return {
        isAuthorized: false,
        status: 'NOT_ADMIN',
        profile: null,
        errorMessage: `Account UID (${cleanUid}) is not authorized as a JCE Super Admin.`,
      };
    }

    const val = snap.val() as Partial<AdminProfile>;
    if (val.active !== true) {
      return {
        isAuthorized: false,
        status: 'INACTIVE_ADMIN',
        profile: null,
        errorMessage: 'This administrator account is currently deactivated.',
      };
    }

    return {
      isAuthorized: true,
      status: 'AUTHORIZED',
      profile: {
        uid: cleanUid,
        name: val.name || 'Super Admin',
        email: val.email || '',
        role: 'super_admin',
        active: true,
      },
      errorMessage: null,
    };
  } catch (error) {
    const err = error as { message?: string };
    return {
      isAuthorized: false,
      status: 'READ_ERROR',
      profile: null,
      errorMessage:
        err?.message || 'Unable to verify Super Admin authorization.',
    };
  }
}

export async function appendAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): Promise<void> {
  const db = getFirebaseDb();
  await push(ref(db, 'auditLogs'), {
    ...entry,
    timestamp: Date.now(),
  });
}

export function subscribeToAuditLogs(
  limit: number,
  onData: (logs: AuditLogEntry[]) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  const logsQuery = query(
    ref(db, 'auditLogs'),
    orderByChild('timestamp'),
    limitToLast(limit)
  );
  return onValue(
    logsQuery,
    (snapshot) => {
      const raw = snapshot.val() as Record<string, AuditLogEntry> | null;
      if (!raw) {
        onData([]);
        return;
      }
      const list = Object.keys(raw)
        .map((id) => ({ ...raw[id], id }))
        .sort((a, b) => b.timestamp - a.timestamp);
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}
