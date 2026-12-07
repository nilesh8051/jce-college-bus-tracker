import { calculatePathDistanceKm } from './geo';
import { QueuedGpsPoint } from './types';

export interface QueueStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryQueueStorage implements QueueStorageAdapter {
  private store = new Map<string, string>();
  async getItem(key: string) {
    return this.store.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  async removeItem(key: string) {
    this.store.delete(key);
  }
}

export interface OfflineFlushSummary {
  flushedCount: number;
  latestPoint: QueuedGpsPoint | null;
  distanceKmAdded: number;
  maxSpeedKmh: number;
}

const DEFAULT_STORAGE_KEY = 'jce_driver_offline_gps_queue_v1';
const DEFAULT_MAX_POINTS = 2000;

export class OfflineGpsQueue {
  private storage: QueueStorageAdapter;
  private storageKey: string;
  private maxPoints: number;

  constructor(
    storage: QueueStorageAdapter,
    storageKey: string = DEFAULT_STORAGE_KEY,
    maxPoints: number = DEFAULT_MAX_POINTS
  ) {
    this.storage = storage;
    this.storageKey = storageKey;
    this.maxPoints = maxPoints;
  }

  async getAll(): Promise<QueuedGpsPoint[]> {
    try {
      const raw = await this.storage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async count(): Promise<number> {
    const items = await this.getAll();
    return items.length;
  }

  async enqueue(point: QueuedGpsPoint): Promise<number> {
    const items = await this.getAll();
    items.push(point);
    const trimmed =
      items.length > this.maxPoints
        ? items.slice(items.length - this.maxPoints)
        : items;
    await this.storage.setItem(this.storageKey, JSON.stringify(trimmed));
    return trimmed.length;
  }

  async clear(): Promise<void> {
    await this.storage.removeItem(this.storageKey);
  }

  /**
   * Computes real trip deltas from queued fixes and passes the latest fix
   * to the upload callback. Clears queue ONLY if upload succeeds.
   */
  async flush(
    uploadLatestAndTripDelta: (summary: OfflineFlushSummary) => Promise<void>
  ): Promise<OfflineFlushSummary> {
    const items = await this.getAll();
    if (items.length === 0) {
      return {
        flushedCount: 0,
        latestPoint: null,
        distanceKmAdded: 0,
        maxSpeedKmh: 0,
      };
    }

    const sorted = [...items].sort((a, b) => a.timestamp - b.timestamp);
    const latestPoint = sorted[sorted.length - 1];
    const distanceKmAdded = calculatePathDistanceKm(
      sorted.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))
    );
    const maxSpeedKmh = sorted.reduce(
      (max, p) => (p.speedKmh > max ? p.speedKmh : max),
      0
    );

    const summary: OfflineFlushSummary = {
      flushedCount: sorted.length,
      latestPoint,
      distanceKmAdded,
      maxSpeedKmh,
    };

    await uploadLatestAndTripDelta(summary);
    await this.clear();
    return summary;
  }
}
