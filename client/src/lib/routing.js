/**
 * Shared Geolocation, Haversine Distance, Place Geocoding & OSRM Road Routing Helpers
 */

export function haversineKm(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) return null;
  const lat1 = Number(a[0]);
  const lon1 = Number(a[1]);
  const lat2 = Number(b[0]);
  const lon2 = Number(b[1]);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;

  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinDLon * sinDLon;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function estimateEtaMinutes(distanceKm, speedKmh = 30) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 15;
  return Math.max(5, Math.min(240, Math.round((distanceKm / speedKmh) * 60) + 4));
}

export function getBrowserCoordinates({ timeout = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Location access is not supported by your browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy ?? null
        });
      },
      (err) => {
        reject(new Error(err?.message || 'Unable to access your GPS location.'));
      },
      { enableHighAccuracy: true, timeout, maximumAge: 30000 }
    );
  });
}

/**
 * Fetches a real driving route between two [lat, lng] coordinates using OSRM,
 * with automatic fallback to Haversine road-factor estimation if offline/rate-limited.
 */
export async function fetchRoadRoute(origin, destination, { signal, timeoutMs = 8000 } = {}) {
  const directKm = haversineKm(origin, destination);
  if (directKm === null) return null;

  const fallback = () => {
    const roadKm = Number((directKm * 1.3).toFixed(2));
    return {
      positions: [origin, destination],
      distanceKm: roadKm,
      durationMin: estimateEtaMinutes(roadKm),
      isFallback: true
    };
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      return fallback();
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const routeKey = `${origin[1]},${origin[0]};${destination[1]},${destination[0]}`;
    const url = `https://router.project-osrm.org/route/v1/driving/${routeKey}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return fallback();

    const data = await res.json();
    const route = data?.routes?.[0];
    if (
      data?.code !== 'Ok' ||
      !route ||
      !Array.isArray(route.geometry?.coordinates) ||
      route.geometry.coordinates.length < 2 ||
      !Number.isFinite(route.distance) ||
      !Number.isFinite(route.duration)
    ) {
      return fallback();
    }

    return {
      positions: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Math.max(3, Math.round(route.duration / 60)),
      isFallback: false
    };
  } catch {
    return fallback();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Looks up real coordinates for a city, neighborhood, or landmark using OpenStreetMap Nominatim.
 */
export async function searchPlaceLocation(query, { signal } = {}) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' }
  });
  if (!res.ok) {
    throw new Error('Place search is temporarily unavailable.');
  }
  const rows = await res.json();
  if (!Array.isArray(rows)) return [];
  return rows
    .map((item) => ({
      label: item.display_name,
      latitude: Number(parseFloat(item.lat).toFixed(6)),
      longitude: Number(parseFloat(item.lon).toFixed(6))
    }))
    .filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude));
}
