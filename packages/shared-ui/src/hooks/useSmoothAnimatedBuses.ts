import { useEffect, useRef, useState } from 'react';
import {
  BusTelemetry,
  calculateBearingDegrees,
  calculateDistanceMeters,
  isValidCoordinate,
} from '@jce/common-services';

export interface AnimatedBusCoordinate {
  bus: BusTelemetry;
  latitude: number;
  longitude: number;
  heading: number;
}

interface AnimationTrack {
  fromLat: number;
  fromLng: number;
  fromHeading: number;
  targetLat: number;
  targetLng: number;
  targetHeading: number;
  currLat: number;
  currLng: number;
  currHeading: number;
  startTimeMs: number;
  durationMs: number;
}

export function normalizeAngleDegrees(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

export function interpolateAngleDegrees(
  fromDeg: number,
  toDeg: number,
  t: number
): number {
  const clamped = Math.max(0, Math.min(1, t));
  const delta = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
  return normalizeAngleDegrees(fromDeg + delta * clamped);
}

export function interpolateCoordinate(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  t: number
): { latitude: number; longitude: number } {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    latitude: fromLat + (toLat - fromLat) * clamped,
    longitude: fromLng + (toLng - fromLng) * clamped,
  };
}

/**
 * Smoothly interpolates bus GPS coordinates and travel heading between 3-second
 * Firebase updates at ~30fps so buses glide cleanly like Google Maps / Blinkit.
 */
export function useSmoothAnimatedBuses(
  buses: BusTelemetry[],
  durationMs = 2850
): AnimatedBusCoordinate[] {
  const tracksRef = useRef<Record<string, AnimationTrack>>({});
  const busesRef = useRef<BusTelemetry[]>(buses);
  busesRef.current = buses;

  const [rendered, setRendered] = useState<AnimatedBusCoordinate[]>([]);

  useEffect(() => {
    const now = Date.now();
    const validIds = new Set<string>();
    let needsAnimation = false;

    buses.forEach((bus) => {
      if (!isValidCoordinate(bus.latitude, bus.longitude)) return;
      const lat = bus.latitude as number;
      const lng = bus.longitude as number;
      validIds.add(bus.busId);

      const prev = tracksRef.current[bus.busId];
      if (!prev) {
        const initialHeading =
          typeof bus.heading === 'number' && !Number.isNaN(bus.heading) && bus.heading >= 0
            ? normalizeAngleDegrees(bus.heading)
            : 0;
        tracksRef.current[bus.busId] = {
          fromLat: lat,
          fromLng: lng,
          fromHeading: initialHeading,
          targetLat: lat,
          targetLng: lng,
          targetHeading: initialHeading,
          currLat: lat,
          currLng: lng,
          currHeading: initialHeading,
          startTimeMs: now,
          durationMs: 0,
        };
        return;
      }

      const jumpMeters = calculateDistanceMeters(
        { latitude: prev.currLat, longitude: prev.currLng },
        { latitude: lat, longitude: lng }
      );
      const derivedHeading = calculateBearingDegrees(
        { latitude: prev.targetLat, longitude: prev.targetLng },
        { latitude: lat, longitude: lng },
        1.5
      );
      const nextHeading =
        typeof bus.heading === 'number' && !Number.isNaN(bus.heading) && bus.heading >= 0
          ? normalizeAngleDegrees(bus.heading)
          : derivedHeading ?? prev.targetHeading;

      const coordsChanged =
        Math.abs(prev.targetLat - lat) > 1e-6 ||
        Math.abs(prev.targetLng - lng) > 1e-6;
      const headingChanged =
        Math.abs((((nextHeading - prev.targetHeading) % 360) + 540) % 360 - 180) > 2;

      if (!coordsChanged && !headingChanged) {
        if (now - prev.startTimeMs < prev.durationMs) {
          needsAnimation = true;
        }
        return;
      }

      // Large jumps (>2km) snap immediately rather than sliding across town
      if (jumpMeters > 2000) {
        tracksRef.current[bus.busId] = {
          fromLat: lat,
          fromLng: lng,
          fromHeading: nextHeading,
          targetLat: lat,
          targetLng: lng,
          targetHeading: nextHeading,
          currLat: lat,
          currLng: lng,
          currHeading: nextHeading,
          startTimeMs: now,
          durationMs: 0,
        };
        return;
      }

      tracksRef.current[bus.busId] = {
        fromLat: prev.currLat,
        fromLng: prev.currLng,
        fromHeading: prev.currHeading,
        targetLat: lat,
        targetLng: lng,
        targetHeading: nextHeading,
        currLat: prev.currLat,
        currLng: prev.currLng,
        currHeading: prev.currHeading,
        startTimeMs: now,
        durationMs,
      };
      needsAnimation = true;
    });

    Object.keys(tracksRef.current).forEach((id) => {
      if (!validIds.has(id)) {
        delete tracksRef.current[id];
      }
    });

    const buildSnapshot = (tickNow: number): { list: AnimatedBusCoordinate[]; active: boolean } => {
      let active = false;
      const list: AnimatedBusCoordinate[] = [];

      busesRef.current.forEach((bus) => {
        if (!isValidCoordinate(bus.latitude, bus.longitude)) return;
        const track = tracksRef.current[bus.busId];
        if (!track) return;

        const progress =
          track.durationMs <= 0
            ? 1
            : Math.min(1, Math.max(0, (tickNow - track.startTimeMs) / track.durationMs));

        if (progress < 1) {
          active = true;
        }

        const pos = interpolateCoordinate(
          track.fromLat,
          track.fromLng,
          track.targetLat,
          track.targetLng,
          progress
        );
        const heading = interpolateAngleDegrees(
          track.fromHeading,
          track.targetHeading,
          progress
        );

        track.currLat = pos.latitude;
        track.currLng = pos.longitude;
        track.currHeading = heading;

        list.push({
          bus,
          latitude: pos.latitude,
          longitude: pos.longitude,
          heading,
        });
      });

      return { list, active };
    };

    const initial = buildSnapshot(now);
    setRendered(initial.list);

    if (!needsAnimation && !initial.active) {
      return;
    }

    let rafId: number | null = null;
    let lastEmit = now;

    const step = () => {
      const frameNow = Date.now();
      if (frameNow - lastEmit >= 32) {
        lastEmit = frameNow;
        const nextFrame = buildSnapshot(frameNow);
        setRendered(nextFrame.list);
        if (!nextFrame.active) {
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [buses, durationMs]);

  return rendered;
}
