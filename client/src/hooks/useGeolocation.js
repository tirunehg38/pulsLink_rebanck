/**
 * PulseLink Geolocation & PostGIS Sync Hook
 */

import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api.js';

// Default to central Addis Ababa coordinates (Tikur Anbessa reference)
const DEFAULT_COORDS = {
  latitude: 9.0192,
  longitude: 38.7515,
  accuracy: 100
};

export function useGeolocation(autoSync = false) {
  const [coords, setCoords] = useState(DEFAULT_COORDS);
  const [error, setError] = useState(null);
  const [isLocating, setIsLocating] = useState(false);

  const getCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return Promise.resolve(DEFAULT_COORDS);
    }

    setIsLocating(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const newCoords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          };
          setCoords(newCoords);
          setError(null);
          setIsLocating(false);
          resolve(newCoords);
        },
        (err) => {
          console.warn('[Geolocation] Browser GPS query failed:', err.message);
          setError(err.message);
          setIsLocating(false);
          resolve(DEFAULT_COORDS);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }, []);

  const syncDonorLocation = useCallback(async () => {
    try {
      const current = await getCurrentLocation();
      await api.patch('/api/donors/me/location', {
        latitude: current.latitude,
        longitude: current.longitude
      });
      return { success: true, coords: current };
    } catch (err) {
      console.warn('[Geolocation] Failed to sync location with server:', err.message);
      return { success: false, error: err.message };
    }
  }, [getCurrentLocation]);

  useEffect(() => {
    getCurrentLocation();
    if (autoSync) {
      syncDonorLocation();
    }
  }, [getCurrentLocation, syncDonorLocation, autoSync]);

  return {
    coords,
    error,
    isLocating,
    getCurrentLocation,
    syncDonorLocation
  };
}
