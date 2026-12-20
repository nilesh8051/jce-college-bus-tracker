import {
  ApprovalStatus,
  DriverProfile,
  DriverRegistrationStatus,
  INITIAL_BUSES,
} from '@jce/common-services';
import { get, onValue, ref, remove, set, update } from 'firebase/database';
import { createAuthAccount, signOutUser } from './authService';
import { getFirebaseDb } from './client';

export interface DriverLookupResult {
  registrationStatus: DriverRegistrationStatus;
  profile: DriverProfile | null;
  busName: string | null;
  route: string | null;
  errorMessage: string | null;
}

function evaluateDriverSnapshot(
  cleanUid: string,
  data: Partial<DriverProfile> | null
): DriverLookupResult {
  if (!data) {
    return {
      registrationStatus: 'NOT_REGISTERED',
      profile: null,
      busName: null,
      route: null,
      errorMessage: `Driver registration record not found under /drivers/${cleanUid}.`,
    };
  }

  const approvalStatus: ApprovalStatus =
    data.approvalStatus === 'pending' ||
    data.approvalStatus === 'approved' ||
    data.approvalStatus === 'rejected'
      ? data.approvalStatus
      : 'approved';

  const assignedBusId = String(data.busId || '').trim();
  const busCfg = INITIAL_BUSES.find((b) => b.id === assignedBusId);
  const resolvedRoute =
    data.route && String(data.route).trim() !== ''
      ? String(data.route).trim()
      : busCfg?.route ?? null;

  const profile: DriverProfile = {
    uid: cleanUid,
    name: data.name || busCfg?.driverName || 'Assigned Driver',
    email: data.email || '',
    busId: assignedBusId,
    route: resolvedRoute ?? undefined,
    phone: data.phone,
    licenseId: data.licenseId,
    vehicleNumber: data.vehicleNumber || busCfg?.vehicleNumber,
    authorizedRoutes: data.authorizedRoutes,
    allowedDirections: data.allowedDirections,
    role: 'driver',
    active: data.active !== false,
    approvalStatus,
    rejectionReason: data.rejectionReason,
    approvedBy: data.approvedBy,
    approvedAt: data.approvedAt,
    rejectedAt: data.rejectedAt,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };

  if (approvalStatus === 'pending') {
    return {
      registrationStatus: 'PENDING_APPROVAL',
      profile,
      busName: busCfg?.name ?? (assignedBusId || null),
      route: resolvedRoute,
      errorMessage:
        'Your driver registration is pending approval by the JCE Fleet Administrator.',
    };
  }

  if (approvalStatus === 'rejected') {
    return {
      registrationStatus: 'REJECTED_DRIVER',
      profile,
      busName: busCfg?.name ?? null,
      route: resolvedRoute,
      errorMessage:
        data.rejectionReason ||
        'Your driver registration request was declined by the Fleet Administrator.',
    };
  }

  if (data.active === false) {
    return {
      registrationStatus: 'INACTIVE_DRIVER',
      profile,
      busName: null,
      route: null,
      errorMessage: `Driver account for UID ${cleanUid} is deactivated by administrator.`,
    };
  }

  if (!assignedBusId) {
    return {
      registrationStatus: 'INVALID_MAPPING',
      profile,
      busName: null,
      route: null,
      errorMessage: `Driver record under /drivers/${cleanUid} is missing 'busId'.`,
    };
  }

  return {
    registrationStatus: 'REGISTERED',
    profile,
    busName: busCfg?.name ?? assignedBusId,
    route: resolvedRoute,
    errorMessage: null,
  };
}

export async function registerDriverRequest(input: {
  name: string;
  email: string;
  password: string;
  phone: string;
  licenseId?: string;
  busId: string;
  route?: string;
}): Promise<DriverProfile> {
  const user = await createAuthAccount(input.email, input.password);
  const now = Date.now();
  const busCfg = INITIAL_BUSES.find((b) => b.id === input.busId);
  const cleanBusId = input.busId || 'BUS_01';
  const cleanRoute = input.route?.trim() || busCfg?.route || '';

  const profile: DriverProfile = {
    uid: user.uid,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    busId: cleanBusId,
    route: cleanRoute,
    phone: input.phone.trim(),
    licenseId: input.licenseId?.trim() || '',
    vehicleNumber: busCfg?.vehicleNumber || '',
    role: 'driver',
    active: false,
    approvalStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  };

  const db = getFirebaseDb();
  await set(ref(db, `drivers/${user.uid}`), {
    name: profile.name,
    email: profile.email,
    busId: profile.busId,
    route: profile.route || '',
    phone: profile.phone || '',
    licenseId: profile.licenseId || '',
    role: 'driver',
    active: false,
    approvalStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  });

  // Immediately sign out so a pending driver cannot enter protected screens
  await signOutUser();

  return profile;
}

export function getAuthorizedBusIdsForDriver(
  profile: DriverProfile | null | undefined
): string[] {
  if (!profile) return [];
  const ids = new Set<string>();
  if (profile.authorizedRoutes) {
    for (const [busId, allowed] of Object.entries(profile.authorizedRoutes)) {
      if (allowed === true && busId.trim()) {
        ids.add(busId.trim());
      }
    }
  }
  if (profile.busId && profile.busId.trim()) {
    ids.add(profile.busId.trim());
  }
  return Array.from(ids);
}

export async function fetchDriverProfile(
  uid: string
): Promise<DriverLookupResult> {
  const cleanUid = String(uid).trim();
  const db = getFirebaseDb();

  try {
    const snapshot = await get(ref(db, `drivers/${cleanUid}`));
    return evaluateDriverSnapshot(
      cleanUid,
      snapshot.exists() ? (snapshot.val() as Partial<DriverProfile>) : null
    );
  } catch (error) {
    const err = error as { message?: string };
    return {
      registrationStatus: 'READ_ERROR',
      profile: null,
      busName: null,
      route: null,
      errorMessage:
        err?.message || 'Failed to read driver record from Firebase.',
    };
  }
}

export function subscribeToDriverProfile(
  uid: string,
  onResult: (result: DriverLookupResult) => void
): () => void {
  const cleanUid = String(uid).trim();
  const db = getFirebaseDb();
  return onValue(
    ref(db, `drivers/${cleanUid}`),
    (snapshot) => {
      onResult(
        evaluateDriverSnapshot(
          cleanUid,
          snapshot.exists() ? (snapshot.val() as Partial<DriverProfile>) : null
        )
      );
    },
    (err) => {
      onResult({
        registrationStatus: 'READ_ERROR',
        profile: null,
        busName: null,
        route: null,
        errorMessage:
          err?.message || 'Failed to read driver record from Firebase.',
      });
    }
  );
}

export function subscribeToAllDrivers(
  onData: (drivers: DriverProfile[]) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(
    ref(db, 'drivers'),
    (snapshot) => {
      const raw = snapshot.val() as Record<string, Partial<DriverProfile>> | null;
      if (!raw) {
        onData([]);
        return;
      }
      const list: DriverProfile[] = Object.keys(raw)
        .filter((uid) => Boolean(raw[uid]))
        .map((uid) => {
          const d = raw[uid] as Partial<DriverProfile>;
          const approvalStatus: ApprovalStatus =
            d.approvalStatus === 'pending' ||
            d.approvalStatus === 'approved' ||
            d.approvalStatus === 'rejected'
              ? d.approvalStatus
              : 'approved';
          return {
            uid,
            name: d.name || 'Unnamed Driver',
            email: d.email || '',
            busId: d.busId || '',
            route: d.route,
            phone: d.phone,
            licenseId: d.licenseId,
            vehicleNumber: d.vehicleNumber,
            authorizedRoutes: d.authorizedRoutes,
            allowedDirections: d.allowedDirections,
            role: 'driver',
            active: d.active !== false,
            approvalStatus,
            rejectionReason: d.rejectionReason,
            approvedBy: d.approvedBy,
            approvedAt: d.approvedAt,
            rejectedAt: d.rejectedAt,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };
        });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function upsertDriverProfile(
  driver: DriverProfile
): Promise<void> {
  const db = getFirebaseDb();
  await set(ref(db, `drivers/${driver.uid}`), {
    name: driver.name,
    email: driver.email.trim().toLowerCase(),
    busId: driver.busId,
    route: driver.route || '',
    phone: driver.phone || '',
    licenseId: driver.licenseId || '',
    vehicleNumber: driver.vehicleNumber || '',
    ...(driver.authorizedRoutes ? { authorizedRoutes: driver.authorizedRoutes } : {}),
    role: 'driver',
    active: driver.active,
    approvalStatus: driver.approvalStatus || (driver.active ? 'approved' : 'pending'),
    updatedAt: Date.now(),
  });
}

export async function assignDriverToBus(
  uid: string,
  busId: string,
  routeName?: string,
  authorizedRoutes?: Record<string, boolean>
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `drivers/${uid}`), {
    busId,
    ...(routeName ? { route: routeName } : {}),
    authorizedRoutes: authorizedRoutes ?? { [busId]: true },
    updatedAt: Date.now(),
  });
}

export async function updateDriverAuthorizedRoutes(
  uid: string,
  authorizedRoutes: Record<string, boolean>,
  primaryBusId?: string,
  routeName?: string
): Promise<void> {
  const db = getFirebaseDb();
  const payload: Record<string, unknown> = {
    authorizedRoutes,
    updatedAt: Date.now(),
  };
  if (primaryBusId) {
    payload.busId = primaryBusId;
  }
  if (routeName !== undefined) {
    payload.route = routeName;
  }
  await update(ref(db, `drivers/${uid}`), payload);
}

export async function updateDriverOwnProfile(
  uid: string,
  updates: { name?: string; phone?: string; licenseId?: string }
): Promise<void> {
  const db = getFirebaseDb();
  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.phone !== undefined) payload.phone = updates.phone.trim();
  if (updates.licenseId !== undefined) payload.licenseId = updates.licenseId.trim();
  await update(ref(db, `drivers/${uid}`), payload);
}

export async function setDriverActiveStatus(
  uid: string,
  active: boolean
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `drivers/${uid}`), {
    active,
    ...(active ? { approvalStatus: 'approved' } : {}),
    updatedAt: Date.now(),
  });
}

export async function setDriverApprovalStatus(
  uid: string,
  approvalStatus: ApprovalStatus,
  active: boolean,
  options?: {
    busId?: string;
    route?: string;
    rejectionReason?: string;
    adminUid?: string;
    authorizedRoutes?: Record<string, boolean>;
  }
): Promise<void> {
  const db = getFirebaseDb();
  const now = Date.now();
  const payload: Record<string, unknown> = {
    approvalStatus,
    active,
    updatedAt: now,
  };
  if (options?.busId) {
    payload.busId = options.busId;
    payload.authorizedRoutes = options.authorizedRoutes ?? { [options.busId]: true };
  } else if (options?.authorizedRoutes) {
    payload.authorizedRoutes = options.authorizedRoutes;
  }
  if (options?.route) payload.route = options.route;
  if (options?.rejectionReason !== undefined) {
    payload.rejectionReason = options.rejectionReason;
  }
  if (approvalStatus === 'approved') {
    if (options?.adminUid) payload.approvedBy = options.adminUid;
    payload.approvedAt = now;
  } else if (approvalStatus === 'rejected') {
    if (options?.adminUid) payload.approvedBy = options.adminUid;
    payload.rejectedAt = now;
  }
  await update(ref(db, `drivers/${uid}`), payload);
}

/**
 * Deletes a driver's RTDB record and revokes RTDB access via /deletedUsers/{uid}.
 * Note: deleting the Firebase Auth UID itself requires Admin SDK / server script.
 */
export async function deleteDriverRecordByAdmin(uid: string): Promise<void> {
  const db = getFirebaseDb();
  await set(ref(db, `deletedUsers/${uid}`), {
    role: 'driver',
    deletedAt: Date.now(),
  });
  await remove(ref(db, `drivers/${uid}`));
}
