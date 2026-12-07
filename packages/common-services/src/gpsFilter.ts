import { GPS_THRESHOLDS } from './constants';
import { calculateDistanceMeters, Coordinates, isValidCoordinate } from './geo';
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
