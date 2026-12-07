export interface Coordinates {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_M = 6371e3;

export function isValidCoordinate(
  latitude: unknown,
  longitude: unknown
): boolean {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return false;
  }
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return false;
  }
  if (latitude === 0 && longitude === 0) {
    return false;
  }
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

/**
 * Computes straight-line distance in meters using the Haversine formula.
 */
export function calculateDistanceMeters(
  p1: Coordinates | null | undefined,
  p2: Coordinates | null | undefined
): number {
  if (!p1 || !p2) return 0;
  if (
    !isValidCoordinate(p1.latitude, p1.longitude) ||
    !isValidCoordinate(p2.latitude, p2.longitude)
  ) {
    return 0;
  }

  const phi1 = (p1.latitude * Math.PI) / 180;
  const phi2 = (p2.latitude * Math.PI) / 180;
  const deltaPhi = ((p2.latitude - p1.latitude) * Math.PI) / 180;
  const deltaLambda = ((p2.longitude - p1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) *
      Math.cos(phi2) *
      Math.sin(deltaLambda / 2) *
      Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_M * c;
}

export function formatDistance(meters: number): string {
  if (typeof meters !== 'number' || Number.isNaN(meters) || meters < 0) {
    return '--';
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function calculatePathDistanceKm(points: Coordinates[]): number {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let totalMeters = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const step = calculateDistanceMeters(prev, curr);
    // Ignore obvious GPS teleport spikes > 2km between consecutive fixes
    if (step > 0 && step < 2000) {
      totalMeters += step;
    }
  }
  return Number((totalMeters / 1000).toFixed(3));
}

/**
 * Calculates initial compass bearing in degrees [0, 360) from point A to B.
 * Returns null if points are identical or within ~1.5m jitter radius.
 */
export function calculateBearingDegrees(
  from: Coordinates | null | undefined,
  to: Coordinates | null | undefined,
  minDistanceMeters = 1.5
): number | null {
  if (
    !from ||
    !to ||
    !isValidCoordinate(from.latitude, from.longitude) ||
    !isValidCoordinate(to.latitude, to.longitude)
  ) {
    return null;
  }
  if (calculateDistanceMeters(from, to) < minDistanceMeters) {
    return null;
  }

  const lat1 = (from.latitude * Math.PI) / 180;
  const lat2 = (to.latitude * Math.PI) / 180;
  const dLon = ((to.longitude - from.longitude) * Math.PI) / 180;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (Math.round(brng) + 360) % 360;
}
