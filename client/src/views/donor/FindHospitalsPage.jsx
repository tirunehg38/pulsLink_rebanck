import React, { useState } from 'react';
import { Hospital, MapPin } from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
import HospitalMap from './HospitalMap.jsx';
export default function FindHospitalsPage() {
  const { hospitals, position, search, setSearch, shareLocation, busy } = useDonorPortal();
  const [verified, setVerified] = useState(false);
  const filtered = hospitals.filter(item => item.name.toLowerCase().includes(search.toLowerCase()) && (!verified || item.verified));
  return <><div className="portal-page-title"><h1>Find Hospitals</h1><p>Locate hospitals and blood banks in the donor network.</p></div><div className="portal-toolbar"><input aria-label="Search hospital" placeholder="Search hospital..." value={search} onChange={event => setSearch(event.target.value)} /><label><input type="checkbox" checked={verified} onChange={event => setVerified(event.target.checked)} /> Verified only</label><button className="donor-primary" disabled={busy} onClick={shareLocation}><MapPin size={16} />Use my location</button></div><div className="portal-directory"><div className="portal-hospital-cards">{filtered.map(hospital => <article key={hospital.id} className="portal-hospital"><Hospital size={27} /><div><h2>{hospital.name}</h2><p>{hospital.verified ? 'Verified facility' : 'Verification pending'}</p>{Number.isFinite(hospital.distance_meters) && <small>{(hospital.distance_meters / 1000).toFixed(1)} km away</small>}<a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hospital.name)}`}>View directions →</a></div></article>)}{filtered.length === 0 && <p className="portal-empty">No hospitals match your search.</p>}</div><section className="donor-panel"><HospitalMap hospitals={filtered} position={position} /></section></div></>;
}
