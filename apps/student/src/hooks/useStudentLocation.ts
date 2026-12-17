import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { Coordinates } from '@jce/common-services';

export interface StudentLocationState {
  coords: (Coordinates & { accuracy: number | null }) | null;
  permissionStatus: 'undetermined' | 'granted' | 'denied';
  isLocationEnabled: boolean;
  isLocating: boolean;
  errorMessage: string | null;
  requestLocation: () => Promise<Coordinates | null>;
  disableLocation: () => void;
}

/**
 * Optional 100% client-side local GPS hook for Student distance & map marker.
 * Never prompts for location automatically on app launch; student toggles manually.
 * Coordinates are never transmitted to Firebase.
 */
export function useStudentLocation(allowed: boolean): StudentLocationState {
  const [coords, setCoords] = useState<(Coordinates & { accuracy: number | null }) | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<'undetermined' | 'granted' | 'denied'>('undetermined');
  const [isLocationEnabled, setIsLocationEnabled] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  const stopWatcher = useCallback(() => {
    if (watchSubRef.current) {
      watchSubRef.current.remove();
      watchSubRef.current = null;
    }
  }, []);

  const disableLocation = useCallback(() => {
    stopWatcher();
    setIsLocationEnabled(false);
    setCoords(null);
    setErrorMessage(null);
  }, [stopWatcher]);

  const startWatcher = useCallback(async () => {
    if (watchSubRef.current) return;
    try {
      watchSubRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 5000,
          distanceInterval: 10,
        },
        (loc) => {
          setCoords({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            accuracy: loc.coords.accuracy ?? null,
          });
          setErrorMessage(null);
        }
      );
    } catch {
      // Non-fatal: one-shot getCurrentPositionAsync remains available
    }
  }, []);

  const requestLocation = useCallback(async (): Promise<Coordinates | null> => {
    setIsLocating(true);
    setErrorMessage(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setPermissionStatus('denied');
        setIsLocationEnabled(false);
        setErrorMessage('Location permission denied. Enable it in Settings to see bus proximity.');
        setIsLocating(false);
        return null;
      }

      setPermissionStatus('granted');
      setIsLocationEnabled(true);
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const next = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
      };
      setCoords(next);
      await startWatcher();
      setIsLocating(false);
      return next;
    } catch {
      setErrorMessage('Unable to fetch GPS signal right now. Check device location services.');
      setIsLocating(false);
      return null;
    }
  }, [startWatcher]);

  useEffect(() => {
    if (!allowed || !isLocationEnabled) {
      stopWatcher();
      return;
    }

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && permissionStatus === 'granted' && isLocationEnabled) {
        startWatcher();
      } else if (state !== 'active') {
        stopWatcher();
      }
    });

    return () => {
      appSub.remove();
      stopWatcher();
    };
  }, [allowed, isLocationEnabled, permissionStatus, startWatcher, stopWatcher]);

  return {
    coords,
    permissionStatus,
    isLocationEnabled,
    isLocating,
    errorMessage,
    requestLocation,
    disableLocation,
  };
}
