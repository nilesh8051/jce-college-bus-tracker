import { RushAlertType, RushDrivingSettings } from './types';

export const DEFAULT_RUSH_DRIVING_SETTINGS: RushDrivingSettings = {
  enabled: true,
  speedLimitKmh: 60,
  cooldownSeconds: 60,
  harshBrakeThresholdKmh: 25,
  suddenAccelThresholdKmh: 25,
};

export interface RushViolationResult {
  triggered: boolean;
  alertType: RushAlertType;
  speedKmh: number;
  limitKmh: number;
}

/**
 * Evaluates whether a telemetry fix violates configured speed or rapid-delta thresholds
 * and respects per-bus cooldown so Admin does not get spammed.
 */
export function evaluateRushDrivingViolation(params: {
  speedKmh: number;
  previousSpeedKmh?: number | null;
  elapsedSincePrevSec?: number | null;
  settings: RushDrivingSettings;
  lastAlertTimestampMs?: number | null;
  nowMs?: number;
}): RushViolationResult {
  const {
    speedKmh,
    previousSpeedKmh = null,
    elapsedSincePrevSec = null,
    settings,
    lastAlertTimestampMs = null,
    nowMs = Date.now(),
  } = params;

  if (!settings.enabled) {
    return {
      triggered: false,
      alertType: 'overspeed',
      speedKmh,
      limitKmh: settings.speedLimitKmh,
    };
  }

  const cooldownMs = Math.max(10, settings.cooldownSeconds || 60) * 1000;
  if (
    typeof lastAlertTimestampMs === 'number' &&
    lastAlertTimestampMs > 0 &&
    nowMs - lastAlertTimestampMs < cooldownMs
  ) {
    return {
      triggered: false,
      alertType: 'overspeed',
      speedKmh,
      limitKmh: settings.speedLimitKmh,
    };
  }

  if (speedKmh > settings.speedLimitKmh) {
    return {
      triggered: true,
      alertType: 'overspeed',
      speedKmh,
      limitKmh: settings.speedLimitKmh,
    };
  }

  if (
    typeof previousSpeedKmh === 'number' &&
    typeof elapsedSincePrevSec === 'number' &&
    elapsedSincePrevSec > 0 &&
    elapsedSincePrevSec <= 6
  ) {
    const delta = speedKmh - previousSpeedKmh;
    const accelLimit = settings.suddenAccelThresholdKmh || 0;
    const brakeLimit = settings.harshBrakeThresholdKmh || 0;
    if (accelLimit > 0 && delta >= accelLimit) {
      return {
        triggered: true,
        alertType: 'sudden_accel',
        speedKmh,
        limitKmh: settings.speedLimitKmh,
      };
    }
    if (brakeLimit > 0 && delta <= -brakeLimit) {
      return {
        triggered: true,
        alertType: 'harsh_brake',
        speedKmh,
        limitKmh: settings.speedLimitKmh,
      };
    }
  }

  return {
    triggered: false,
    alertType: 'overspeed',
    speedKmh,
    limitKmh: settings.speedLimitKmh,
  };
}
