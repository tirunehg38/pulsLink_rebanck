export const BAHIR_DAR_DEFAULT_HOSPITALS = [
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Felege Hiwot Comprehensive Specialized Hospital',
    latitude: 11.5936,
    longitude: 37.3916,
    verified: true
  },
  {
    id: '33333333-3333-3333-3333-333333333333',
    name: 'Tibebe Ghion Specialized Hospital',
    latitude: 11.6050,
    longitude: 37.4080,
    verified: true
  },
  {
    id: '44444444-4444-4444-4444-444444444444',
    name: 'GAMBY General Hospital',
    latitude: 11.5833,
    longitude: 37.3750,
    verified: true
  },
  {
    id: '55555555-5555-5555-5555-555555555555',
    name: 'Addis Alem Primary Hospital',
    latitude: 11.5650,
    longitude: 37.3620,
    verified: true
  }
];

export function coordinates(hospital) {
  if (!hospital) return null;
  let pair = hospital.location?.coordinates;
  const raw = hospital.location;

  // PostgREST may serialize PostGIS geography as EWKB rather than GeoJSON.
  if (!pair && typeof raw === 'string') {
    const wkt = raw.match(/POINT\s*\(\s*([-\d.e+]+)\s+([-\d.e+]+)\s*\)/i);
    if (wkt) pair = [Number(wkt[1]), Number(wkt[2])];
    const hex = raw.replace(/^\\x/, '');
    if (!pair && /^[0-9a-f]+$/i.test(hex) && hex.length >= 42 && hex.length % 2 === 0) {
      const bytes = Uint8Array.from(hex.match(/../g), value => parseInt(value, 16));
      const view = new DataView(bytes.buffer);
      const little = view.getUint8(0) === 1;
      const type = view.getUint32(1, little);
      const offset = type & 0x20000000 ? 9 : 5;
      if ((type & 0xff) === 1 && bytes.length >= offset + 16) {
        pair = [view.getFloat64(offset, little), view.getFloat64(offset + 8, little)];
      }
    }
  }

  const rawLat = hospital.latitude ?? hospital.lat ?? pair?.[1];
  const rawLng = hospital.longitude ?? hospital.lng ?? pair?.[0];

  if (rawLat != null && rawLng != null) {
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return [lat, lng];
    }
  }

  // Fallback lookup for known medical centers in Bahir Dar
  const name = (hospital.name || hospital.hospital_name || '').toLowerCase();
  if (name.includes('felege')) return [11.5936, 37.3916];
  if (name.includes('tibebe')) return [11.6050, 37.4080];
  if (name.includes('gamby')) return [11.5833, 37.3750];
  if (name.includes('addis alem')) return [11.5650, 37.3620];
  if (name.includes('tikur') || name.includes('black lion')) return [9.0192, 38.7515];
  if (name.includes('paul')) return [9.0550, 38.7300];

  return null;
}

export function googleMapsDirectionsUrl(hospital, fallbackName = '') {
  const coords = coordinates(hospital);
  if (coords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${coords[0]},${coords[1]}`;
  }
  const query = hospital?.name || hospital?.hospital_name || fallbackName || 'Hospital';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
