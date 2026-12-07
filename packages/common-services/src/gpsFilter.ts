import { GPS_THRESHOLDS } from './constants';
import {
  calculateBearingDegrees,
  calculateDistanceMeters,
  Coordinates,
  isValidCoordinate,
} from './geo';
import { GpsFixInput } from './types';

export interface GpsTransmissionDecision {
  shouldTransmit: boolean;
  reason:
    | 'INVALID_COORDS'
    | 'ACCURACY_EXCEEDED'
    | 'THROTTLED_INTERVAL'
    | 'INITIAL_FIX'
    | 'SIGNIFICANT_MOVEMENT'
    | 'HEARTBEAT'
    | 'STATIONARY_SKIP';
  accuracyThresholdM: number;
  distanceDeltaM: number;
}

/**
 * Filters stationary GPS drift, smooths medium-accuracy fixes, and derives
 * compass heading from movement when hardware heading is unavailable.
 */
export function stabilizeGpsFix(
  fix: GpsFixInput,
  state: {
    lastPosition: Coordinates | null;
    lastAccuracy: number | null;
    lastHeading: number | null;
  }
): GpsFixInput {
  if (!state.lastPosition || !isValidCoordinate(fix.latitude, fix.longitude)) {
    return fix;
  }

  const dist = calculateDistanceMeters(state.lastPosition, {
    latitude: fix.latitude,
    longitude: fix.longitude,
  });
  const speedMs =
    fix.speed !== null && fix.speed !== undefined && !Number.isNaN(fix.speed)
      ? Math.max(0, fix.speed)
      : 0;
  const anchorRadius = Math.max(4, Math.min(12, fix.accuracy * 0.4));
  const significantlySharper =
    state.lastAccuracy !== null && fix.accuracy <= state.lastAccuracy * 0.7;

  // Hold steady anchor when parked/stopped unless accuracy sharply improves
  if (speedMs < 0.8 && dist < anchorRadius && !significantlySharper) {
    return {
      ...fix,
      latitude: state.lastPosition.latitude,
      longitude: state.lastPosition.longitude,
      speed: 0,
      heading: state.lastHeading ?? fix.heading,
    };
  }

  // Subtle jitter damping when accuracy is noisy (>25m) on short moves
  let latitude = fix.latitude;
  let longitude = fix.longitude;
  if (fix.accuracy > 25 && dist < 50) {
    latitude = state.lastPosition.latitude * 0.25 + fix.latitude * 0.75;
    longitude = state.lastPosition.longitude * 0.25 + fix.longitude * 0.75;
  }

  const hasHardwareHeading =
    fix.heading !== null &&
    fix.heading !== undefined &&
    !Number.isNaN(fix.heading) &&
    fix.heading >= 0 &&
    speedMs >= 1.2;

  const computedHeading = calculateBearingDegrees(
    state.lastPosition,
    { latitude, longitude },
    2
  );

  const heading = hasHardwareHeading
    ? fix.heading
    : computedHeading ?? state.lastHeading ?? fix.heading;

  return {
    ...fix,
    latitude,
    longitude,
    heading,
  };
}

export function evaluateGpsTransmission(
  fix: GpsFixInput,
  state: {
    lastTransmitTime: number;
    lastPosition: Coordinates | null;
    transmitCount: number;
    indoorTestMode: boolean;
  }
): GpsTransmissionDecision {
  const accuracyThresholdM = state.indoorTestMode
    ? GPS_THRESHOLDS.MAX_ACCURACY_TEST_M
    : GPS_THRESHOLDS.MAX_ACCURACY_PRODUCTION_M;

  if (!isValidCoordinate(fix.latitude, fix.longitude)) {
    return {
      shouldTransmit: false,
      reason: 'INVALID_COORDS',
      accuracyThresholdM,
      distanceDeltaM: 0,
    };
  }

  if (fix.accuracy > accuracyThresholdM) {
    return {
      shouldTransmit: false,
      reason: 'ACCURACY_EXCEEDED',
      accuracyThresholdM,
      distanceDeltaM: 0,
    };
  }

  const timeElapsed = fix.timestamp - state.lastTransmitTime;
  if (state.transmitCount > 0 && timeElapsed < GPS_THRESHOLDS.MIN_UPDATE_INTERVAL_MS) {
    return {
      shouldTransmit: false,
      reason: 'THROTTLED_INTERVAL',
      accuracyThresholdM,
      distanceDeltaM: 0,
    };
  }

  if (state.transmitCount === 0 || !state.lastPosition) {
    return {
      shouldTransmit: true,
      reason: 'INITIAL_FIX',
      accuracyThresholdM,
      distanceDeltaM: 0,
    };
  }

  const distanceDeltaM = calculateDistanceMeters(state.lastPosition, {
    latitude: fix.latitude,
    longitude: fix.longitude,
  });

  // Reject impossible GPS teleport spikes (>160 km/h on jumps >150m)
  if (timeElapsed > 0 && timeElapsed < 60_000 && distanceDeltaM > 150) {
    const impliedKmh = (distanceDeltaM / (timeElapsed / 1000)) * 3.6;
    if (impliedKmh > GPS_THRESHOLDS.MAX_PLAUSIBLE_SPEED_KMH) {
      return {
        shouldTransmit: false,
        reason: 'INVALID_COORDS',
        accuracyThresholdM,
        distanceDeltaM,
      };
    }
  }

  if (distanceDeltaM >= GPS_THRESHOLDS.DISTANCE_DELTA_MIN_M) {
    return {
      shouldTransmit: true,
      reason: 'SIGNIFICANT_MOVEMENT',
      accuracyThresholdM,
      distanceDeltaM,
    };
  }

  if (timeElapsed >= GPS_THRESHOLDS.HEARTBEAT_INTERVAL_MS) {
    return {
      shouldTransmit: true,
      reason: 'HEARTBEAT',
      accuracyThresholdM,
      distanceDeltaM,
    };
  }

  return {
    shouldTransmit: false,
    reason: 'STATIONARY_SKIP',
    accuracyThresholdM,
    distanceDeltaM,
  };
}

export function speedMsToKmh(speedMs: number | null | undefined): number {
  if (speedMs === null || speedMs === undefined || Number.isNaN(speedMs) || speedMs <= 0) {
    return 0;
  }
  return Math.round(speedMs * 3.6);
}

export function buildBusTelemetryUpdate(params: {
  busId: string;
  fix: GpsFixInput;
  driverUid: string;
  driverEmail: string;
  indoorTest: boolean;
  isOfflineSync?: boolean;
}) {
  const { busId, fix, driverUid, driverEmail, indoorTest, isOfflineSync = false } = params;
  return {
    busId,
    latitude: Number(fix.latitude.toFixed(6)),
    longitude: Number(fix.longitude.toFixed(6)),
    accuracy: Math.round(fix.accuracy),
    speed: speedMsToKmh(fix.speed),
    heading:
      fix.heading !== null && fix.heading !== undefined && !Number.isNaN(fix.heading)
        ? Math.round(fix.heading)
        : null,
    timestamp: fix.timestamp,
    status: 'live' as const,
    active: true,
    driverUid,
    driverEmail,
    indoorTest,
    isOfflineSync,
  };
}
