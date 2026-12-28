import {
  buildBusTelemetryUpdate,
  calculateDistanceMeters,
  Coordinates,
  evaluateGpsTransmission,
  GpsFixInput,
  OfflineFlushSummary,
  OfflineGpsQueue,
  QueuedGpsPoint,
  speedMsToKmh,
  stabilizeGpsFix,
} from '@jce/common-services';

export interface DriverSessionState {
  isTracking: boolean;
  tripId: string | null;
  tripStartTime: number;
  busId: string;
  routeName: string;
  driverUid: string;
  driverEmail: string;
  indoorTestMode: boolean;
}

export interface DriverTelemetrySnapshot {
  lastFixTime: number;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastAccuracy: number | null;
  lastSpeedKmh: number;
  lastHeading: number | null;
  lastTransmitTime: number;
  lastPosition: Coordinates | null;
  transmitCount: number;
  queuedCount: number;
  totalTripDistanceKm: number;
  maxTripSpeedKmh: number;
  transmissionState:
    | 'IDLE'
    | 'READY'
    | 'WAITING_ACCURACY'
    | 'TRANSMITTING'
    | 'QUEUED_OFFLINE'
    | 'FAILED'
    | 'STOPPED';
  lastError: string | null;
  wakeLockHeld?: boolean;
  lastHttpCode?: number | null;
  debugLog?: string;
}

export interface DriverTransportAdapter {
  publishLiveFix: (
    busId: string,
    payload: ReturnType<typeof buildBusTelemetryUpdate>
  ) => Promise<void>;
  incrementTrip: (params: {
    busId: string;
    tripId: string;
    distanceKmAdded: number;
    speedKmh: number;
    pointsAdded: number;
    offlineSyncedAdded?: number;
  }) => Promise<void>;
}

export function createInitialTelemetrySnapshot(): DriverTelemetrySnapshot {
  return {
    lastFixTime: 0,
    lastLatitude: null,
    lastLongitude: null,
    lastAccuracy: null,
    lastSpeedKmh: 0,
    lastHeading: null,
    lastTransmitTime: 0,
    lastPosition: null,
    transmitCount: 0,
    queuedCount: 0,
    totalTripDistanceKm: 0,
    maxTripSpeedKmh: 0,
    transmissionState: 'IDLE',
    lastError: null,
    wakeLockHeld: false,
    lastHttpCode: null,
    debugLog: '',
  };
}

export async function flushQueuedPoints(params: {
  queue: OfflineGpsQueue;
  transport: DriverTransportAdapter;
  session: DriverSessionState;
}): Promise<OfflineFlushSummary> {
  const { queue, transport, session } = params;

  return queue.flush(async (summary) => {
    if (!summary.latestPoint) return;

    const latest = summary.latestPoint;
    const payload = buildBusTelemetryUpdate({
      busId: session.busId,
      fix: {
        latitude: latest.latitude,
        longitude: latest.longitude,
        accuracy: latest.accuracy,
        speed: latest.speedKmh / 3.6,
        heading: latest.heading,
        timestamp: latest.timestamp,
      },
      driverUid: session.driverUid,
      driverEmail: session.driverEmail,
      indoorTest: latest.indoorTest,
      isOfflineSync: true,
    });

    await transport.publishLiveFix(session.busId, payload);

    if (session.tripId) {
      await transport.incrementTrip({
        busId: session.busId,
        tripId: session.tripId,
        distanceKmAdded: summary.distanceKmAdded,
        speedKmh: summary.maxSpeedKmh,
        pointsAdded: summary.flushedCount,
        offlineSyncedAdded: summary.flushedCount,
      });
    }
  });
}

export async function processIncomingGpsFix(params: {
  fix: GpsFixInput;
  session: DriverSessionState;
  snapshot: DriverTelemetrySnapshot;
  isOnline: boolean;
  queue: OfflineGpsQueue;
  transport: DriverTransportAdapter;
}): Promise<DriverTelemetrySnapshot> {
  const { fix, session, snapshot, isOnline, queue, transport } = params;

  const stabilized = stabilizeGpsFix(fix, {
    lastPosition: snapshot.lastPosition,
    lastAccuracy: snapshot.lastAccuracy,
    lastHeading: snapshot.lastHeading,
  });

  const speedKmh = speedMsToKmh(stabilized.speed);
  const next: DriverTelemetrySnapshot = {
    ...snapshot,
    lastFixTime: stabilized.timestamp,
    lastLatitude: stabilized.latitude,
    lastLongitude: stabilized.longitude,
    lastAccuracy: Math.round(stabilized.accuracy),
    lastSpeedKmh: speedKmh,
    lastHeading:
      stabilized.heading !== null &&
      stabilized.heading !== undefined &&
      !Number.isNaN(stabilized.heading)
        ? Math.round(stabilized.heading)
        : snapshot.lastHeading,
    maxTripSpeedKmh: Math.max(snapshot.maxTripSpeedKmh, speedKmh),
  };

  if (!session.isTracking || !session.busId) {
    return next;
  }

  const decision = evaluateGpsTransmission(fix, {
    lastTransmitTime: snapshot.lastTransmitTime,
    lastPosition: snapshot.lastPosition,
    transmitCount: snapshot.transmitCount,
    indoorTestMode: session.indoorTestMode,
  });

  if (!decision.shouldTransmit) {
    if (decision.reason === 'ACCURACY_EXCEEDED') {
      next.transmissionState = 'WAITING_ACCURACY';
    }
    return next;
  }

  let stepDistanceKm = 0;
  if (snapshot.lastPosition) {
    const stepMeters = calculateDistanceMeters(snapshot.lastPosition, {
      latitude: stabilized.latitude,
      longitude: stabilized.longitude,
    });
    if (stepMeters > 0 && stepMeters < 2000) {
      stepDistanceKm = Number((stepMeters / 1000).toFixed(4));
    }
  }

  const queuedPoint: QueuedGpsPoint = {
    id: `${stabilized.timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    busId: session.busId,
    tripId: session.tripId || 'unknown',
    driverUid: session.driverUid,
    driverEmail: session.driverEmail,
    latitude: Number(stabilized.latitude.toFixed(6)),
    longitude: Number(stabilized.longitude.toFixed(6)),
    accuracy: Math.round(stabilized.accuracy),
    speedKmh,
    heading: next.lastHeading,
    timestamp: stabilized.timestamp,
    indoorTest: session.indoorTestMode,
  };

  if (isOnline) {
    try {
      const pendingCount = await queue.count();
      if (pendingCount > 0) {
        const flushed = await flushQueuedPoints({ queue, transport, session });
        next.totalTripDistanceKm = Number(
          (next.totalTripDistanceKm + flushed.distanceKmAdded).toFixed(3)
        );
        next.transmitCount += flushed.flushedCount;
      }

      const payload = {
        ...buildBusTelemetryUpdate({
          busId: session.busId,
          fix: stabilized,
          driverUid: session.driverUid,
          driverEmail: session.driverEmail,
          indoorTest: session.indoorTestMode,
          isOfflineSync: false,
        }),
        ...(session.routeName ? { route: session.routeName } : {}),
      };

      await transport.publishLiveFix(session.busId, payload);

      if (session.tripId) {
        await transport.incrementTrip({
          busId: session.busId,
          tripId: session.tripId,
          distanceKmAdded: stepDistanceKm,
          speedKmh,
          pointsAdded: 1,
          offlineSyncedAdded: 0,
        });
      }

      next.lastTransmitTime = stabilized.timestamp;
      next.lastPosition = {
        latitude: stabilized.latitude,
        longitude: stabilized.longitude,
      };
      next.transmitCount += 1;
      next.queuedCount = await queue.count();
      next.totalTripDistanceKm = Number(
        (next.totalTripDistanceKm + stepDistanceKm).toFixed(3)
      );
      next.transmissionState = 'TRANSMITTING';
      next.lastError = null;
      return next;
    } catch (err) {
      // Network/Firebase write failed -> fall through to offline queue
      next.lastError = (err as Error)?.message || 'Firebase upload failed; queued locally.';
    }
  }

  // Offline or failed live upload: persist to offline queue
  const newQueueCount = await queue.enqueue(queuedPoint);
  next.lastTransmitTime = stabilized.timestamp;
  next.lastPosition = {
    latitude: stabilized.latitude,
    longitude: stabilized.longitude,
  };
  next.queuedCount = newQueueCount;
  next.totalTripDistanceKm = Number(
    (next.totalTripDistanceKm + stepDistanceKm).toFixed(3)
  );
  next.transmissionState = 'QUEUED_OFFLINE';
  return next;
}
