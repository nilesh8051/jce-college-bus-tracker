import { INITIAL_ROUTES, RouteDefinition } from '@jce/common-services';
import { get, onValue, ref, remove, set } from 'firebase/database';
import { getFirebaseDb } from './client';

/**
 * Returns live Firebase /routes directly when present (allowing Admin to add,
 * edit, or delete routes cleanly), falling back to INITIAL_ROUTES only if
 * /routes has never been initialized (null).
 */
export function mergeRoutesWithDefaults(
  rawRoutes: Record<string, RouteDefinition> | null
): Record<string, RouteDefinition> {
  if (!rawRoutes) return { ...INITIAL_ROUTES };
  const liveRoutes: Record<string, RouteDefinition> = {};
  Object.keys(rawRoutes).forEach((busId) => {
    const r = rawRoutes[busId];
    if (!r || !r.routeName) return;
    liveRoutes[busId] = {
      busId: r.busId || busId,
      routeName: r.routeName,
      stops: Array.isArray(r.stops) ? r.stops : [],
    };
  });
  return liveRoutes;
}

/**
 * Reads /routes once to keep Firebase Spark simultaneous reads & bandwidth low.
 */
export async function fetchRoutesOnce(): Promise<Record<string, RouteDefinition>> {
  try {
    const db = getFirebaseDb();
    const snap = await get(ref(db, 'routes'));
    return mergeRoutesWithDefaults(
      snap.exists() ? (snap.val() as Record<string, RouteDefinition>) : null
    );
  } catch {
    return { ...INITIAL_ROUTES };
  }
}

export function subscribeToRoutes(
  onData: (routes: Record<string, RouteDefinition>) => void,
  onError?: (error: Error) => void
): () => void {
  const db = getFirebaseDb();
  return onValue(
    ref(db, 'routes'),
    (snap) => {
      onData(
        mergeRoutesWithDefaults(
          snap.exists() ? (snap.val() as Record<string, RouteDefinition>) : null
        )
      );
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function upsertRoute(route: RouteDefinition): Promise<void> {
  const db = getFirebaseDb();
  await set(ref(db, `routes/${route.busId}`), route);
}

export async function deleteRouteNode(busId: string): Promise<void> {
  const db = getFirebaseDb();
  await remove(ref(db, `routes/${busId}`));
}
