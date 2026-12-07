import { INITIAL_ROUTES, RouteDefinition } from '@jce/common-services';
import { get, onValue, ref, set } from 'firebase/database';
import { getFirebaseDb } from './client';

export function mergeRoutesWithDefaults(
  rawRoutes: Record<string, RouteDefinition> | null
): Record<string, RouteDefinition> {
  if (!rawRoutes) return { ...INITIAL_ROUTES };
  return {
    ...INITIAL_ROUTES,
    ...rawRoutes,
  };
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
