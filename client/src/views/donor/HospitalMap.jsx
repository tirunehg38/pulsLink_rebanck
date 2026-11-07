import React, { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
const center = [11.5942, 37.3914];
function coordinates(hospital) {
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
function MapBounds({ hospitals, position }) {
  const map = useMap();
  useEffect(() => {
    const points = hospitals.map(coordinates).filter(Boolean);
    if (position) points.push(position);
    if (points.length) map.fitBounds(points, { padding: [45, 45], maxZoom: 14 });
  }, [map, hospitals, position]);
  return null;
}


export default function HospitalMap({ hospitals = [], position }) {
  return <div className="donor-map"><MapContainer center={center} zoom={13} scrollWheelZoom={false}>
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    <MapBounds hospitals={hospitals} position={position} />
    {hospitals.map(hospital => { const point = coordinates(hospital); return point ? <CircleMarker key={hospital.id} center={point} radius={11} pathOptions={{ color: 'white', fillColor: '#ed2344', fillOpacity: 1, weight: 3 }}><Popup><strong>{hospital.name}</strong></Popup></CircleMarker> : null; })}
    {position && <CircleMarker center={position} radius={9} pathOptions={{ color: 'white', fillColor: '#0866ee', fillOpacity: 1, weight: 3 }}><Popup>Your shared location</Popup></CircleMarker>}
  </MapContainer><div className="donor-map-key"><span><i className="blue" /> Your shared location</span><span><i /> Hospital</span></div></div>;
}
