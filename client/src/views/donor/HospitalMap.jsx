import { coordinates } from '../../lib/hospitalCoordinates.js';
import React, { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
const center = [11.5942, 37.3914];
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
