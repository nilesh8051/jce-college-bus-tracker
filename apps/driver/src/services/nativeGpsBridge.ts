import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { DriverTelemetrySnapshot } from './gpsEngine';

export interface NativeDriverGpsConfig {
  busId: string;
  tripId: string;
  routeName: string;
  driverUid: string;
  driverName?: string;
  driverEmail: string;
  indoorTestMode: boolean;
  rushEnabled?: boolean;
  rushLimitKmh?: number;
  rushCooldownSec?: number;
  rushAccelDeltaKmh?: number;
  rushBrakeDeltaKmh?: number;
  databaseUrl: string;
  apiKey: string;
  idToken: string;
  refreshToken: string;
}

export interface NativeDriverSnapshotPayload {
  isTracking: boolean;
  busId: string;
  tripId: string;
  routeName: string;
  indoorTestMode: boolean;
  lastFixTime: number;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastAccuracy: number | null;
  lastSpeedKmh: number;
  lastHeading: number | null;
  lastTransmitTime: number;
  transmitCount: number;
  queuedCount: number;
  totalTripDistanceKm: number;
  maxTripSpeedKmh: number;
  transmissionState: DriverTelemetrySnapshot['transmissionState'];
  lastError: string | null;
  wakeLockHeld?: boolean;
  lastHttpCode?: number | null;
  debugLog?: string | null;
}

interface JceDriverGpsNativeInterface {
  startTracking(config: NativeDriverGpsConfig): Promise<boolean>;
  stopTracking(): Promise<NativeDriverSnapshotPayload>;
  updateOptions(options: {
    indoorTestMode?: boolean;
    idToken?: string;
    refreshToken?: string;
    rushEnabled?: boolean;
    rushLimitKmh?: number;
    rushCooldownSec?: number;
    rushAccelDeltaKmh?: number;
    rushBrakeDeltaKmh?: number;
  }): Promise<boolean>;
  flushOfflineQueue(): Promise<boolean>;
  getSnapshot(): Promise<NativeDriverSnapshotPayload>;
  isIgnoringBatteryOptimizations(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  ensureDeviceLocationEnabled(): Promise<boolean>;
}

const nativeMod = NativeModules.JceDriverGps as
  | JceDriverGpsNativeInterface
  | undefined;

export function isNativeDriverGpsAvailable(): boolean {
  return Platform.OS === 'android' && Boolean(nativeMod);
}

export function mapNativeToSnapshot(
  raw: NativeDriverSnapshotPayload
): DriverTelemetrySnapshot {
  const hasPos =
    typeof raw.lastLatitude === 'number' &&
    typeof raw.lastLongitude === 'number';
  return {
    lastFixTime: raw.lastFixTime || 0,
    lastLatitude: raw.lastLatitude,
    lastLongitude: raw.lastLongitude,
    lastAccuracy: raw.lastAccuracy,
    lastSpeedKmh: raw.lastSpeedKmh || 0,
    lastHeading: raw.lastHeading,
    lastTransmitTime: raw.lastTransmitTime || 0,
    lastPosition: hasPos
      ? {
          latitude: raw.lastLatitude as number,
          longitude: raw.lastLongitude as number,
        }
      : null,
    transmitCount: raw.transmitCount || 0,
    queuedCount: raw.queuedCount || 0,
    totalTripDistanceKm: Number((raw.totalTripDistanceKm || 0).toFixed(3)),
    maxTripSpeedKmh: raw.maxTripSpeedKmh || 0,
    transmissionState: raw.transmissionState || 'IDLE',
    lastError: raw.lastError || null,
    wakeLockHeld: Boolean(raw.wakeLockHeld),
    lastHttpCode:
      typeof raw.lastHttpCode === 'number' && raw.lastHttpCode > 0
        ? raw.lastHttpCode
        : null,
    debugLog: raw.debugLog || '',
  };
}

export function subscribeNativeGpsSnapshot(
  cb: (payload: NativeDriverSnapshotPayload) => void
): () => void {
  if (!isNativeDriverGpsAvailable()) return () => {};
  const sub = DeviceEventEmitter.addListener('JceDriverGpsSnapshot', cb);
  return () => sub.remove();
}

export async function startNativeDriverGps(
  config: NativeDriverGpsConfig
): Promise<boolean> {
  if (!nativeMod) return false;
  return nativeMod.startTracking(config);
}

export async function stopNativeDriverGps(): Promise<NativeDriverSnapshotPayload | null> {
  if (!nativeMod) return null;
  return nativeMod.stopTracking();
}

export async function updateNativeDriverGpsOptions(options: {
  indoorTestMode?: boolean;
  idToken?: string;
  refreshToken?: string;
  rushEnabled?: boolean;
  rushLimitKmh?: number;
  rushCooldownSec?: number;
  rushAccelDeltaKmh?: number;
  rushBrakeDeltaKmh?: number;
}): Promise<void> {
  if (!nativeMod) return;
  await nativeMod.updateOptions(options);
}

export async function flushNativeDriverGpsQueue(): Promise<void> {
  if (!nativeMod) return;
  await nativeMod.flushOfflineQueue();
}

export async function getNativeDriverGpsSnapshot(): Promise<NativeDriverSnapshotPayload | null> {
  if (!nativeMod) return null;
  return nativeMod.getSnapshot();
}

export async function isBatteryOptimizationIgnored(): Promise<boolean> {
  if (!nativeMod) return true;
  return nativeMod.isIgnoringBatteryOptimizations();
}

export async function requestIgnoreBatteryOptimization(): Promise<boolean> {
  if (!nativeMod) return true;
  return nativeMod.requestIgnoreBatteryOptimizations();
}

export async function ensureNativeDeviceLocationEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android' || !nativeMod || typeof nativeMod.ensureDeviceLocationEnabled !== 'function') {
    return true;
  }
  return nativeMod.ensureDeviceLocationEnabled();
}
