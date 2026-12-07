import {
  DriverProfile,
  DriverRegistrationStatus,
  INITIAL_BUSES,
} from '@jce/common-services';
import { get, onValue, ref, set, update } from 'firebase/database';
import { getFirebaseDb } from './client';

export interface DriverLookupResult {
  registrationStatus: DriverRegistrationStatus;
  profile: DriverProfile | null;
  busName: string | null;
  route: string | null;
  errorMessage: string | null;
}

export async function fetchDriverProfile(
  uid: string
): Promise<DriverLookupResult> {
  const cleanUid = String(uid).trim();
  const db = getFirebaseDb();

  try {
    const snapshot = await get(ref(db, `drivers/${cleanUid}`));
    if (!snapshot.exists()) {
      return {
        registrationStatus: 'NOT_REGISTERED',
        profile: null,
        busName: null,
        route: null,
        errorMessage: `Driver registration record not found under /drivers/${cleanUid}.`,
      };
    }

    const data = snapshot.val() as Partial<DriverProfile>;
    if (data.active === false) {
      return {
        registrationStatus: 'INACTIVE_DRIVER',
        profile: {
          uid: cleanUid,
          name: data.name || 'Driver',
          email: data.email || '',
          busId: data.busId || '',
          role: 'driver',
          active: false,
        },
        busName: null,
        route: null,
        errorMessage: `Driver account for UID ${cleanUid} is deactivated by administrator.`,
      };
    }

    if (!data.busId || String(data.busId).trim() === '') {
      return {
        registrationStatus: 'INVALID_MAPPING',
        profile: null,
        busName: null,
        route: null,
        errorMessage: `Driver record under /drivers/${cleanUid} is missing 'busId'.`,
      };
    }

    const assignedBusId = String(data.busId).trim();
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
      vehicleNumber: data.vehicleNumber || busCfg?.vehicleNumber,
      role: 'driver',
      active: true,
      updatedAt: data.updatedAt,
    };

    return {
      registrationStatus: 'REGISTERED',
      profile,
      busName: busCfg?.name ?? assignedBusId,
      route: resolvedRoute,
      errorMessage: null,
    };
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
      const list: DriverProfile[] = Object.keys(raw).map((uid) => ({
        uid,
        name: raw[uid]?.name || 'Unnamed Driver',
        email: raw[uid]?.email || '',
        busId: raw[uid]?.busId || '',
        route: raw[uid]?.route,
        phone: raw[uid]?.phone,
        vehicleNumber: raw[uid]?.vehicleNumber,
        role: 'driver',
        active: raw[uid]?.active !== false,
        updatedAt: raw[uid]?.updatedAt,
      }));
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
    vehicleNumber: driver.vehicleNumber || '',
    role: 'driver',
    active: driver.active,
    updatedAt: Date.now(),
  });
}

export async function assignDriverToBus(
  uid: string,
  busId: string,
  routeName?: string
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `drivers/${uid}`), {
    busId,
    ...(routeName ? { route: routeName } : {}),
    updatedAt: Date.now(),
  });
}

export async function setDriverActiveStatus(
  uid: string,
  active: boolean
): Promise<void> {
  const db = getFirebaseDb();
  await update(ref(db, `drivers/${uid}`), {
    active,
    updatedAt: Date.now(),
  });
}
