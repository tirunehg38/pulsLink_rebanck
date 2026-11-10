export function coordinates(hospital) {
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
      if ((type & 0xff) === 1 && bytes.length >= offset + 16) pair = [view.getFloat64(offset, little), view.getFloat64(offset + 8, little)];
    }
  }
  const rawLat = hospital.latitude ?? hospital.lat ?? pair?.[1];
  const rawLng = hospital.longitude ?? hospital.lng ?? pair?.[0];
  if (rawLat == null || rawLng == null) return null;
  const lat = Number(rawLat), lng = Number(rawLng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}
