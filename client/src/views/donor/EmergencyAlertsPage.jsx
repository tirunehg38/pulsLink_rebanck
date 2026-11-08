import React, { useState } from 'react';
import { Bell, Clock } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
export function RequestCard({ alert }) {
  const { records, busy, mutate } = useDonorPortal();
  const [eta, setEta] = useState(15);
  const canAccept = records && records.donor.available && records.daysRemaining === 0;
  return <article className="portal-request"><div className={`portal-urgency ${alert.urgency}`}>{alert.urgency || 'Emergency'}</div><div className="portal-request-body"><strong className="portal-blood">{alert.blood_type}</strong><div><h2>{alert.hospitals?.name || 'Hospital'}</h2><p>{alert.units_needed} units requested</p><small><Clock size={13} /> {new Date(alert.created_at).toLocaleString()}</small></div></div><div className="donor-alert-actions"><label>Arrival time <select value={eta} onChange={event => setEta(Number(event.target.value))}>{[10,15,20,30,45,60].map(value => <option key={value} value={value}>{value} min</option>)}</select></label><button className="donor-primary" disabled={busy || !canAccept} onClick={() => mutate(() => api.post(`/api/alerts/${alert.id}/accept`, { etaMinutes: eta }), 'Request accepted. Your hospital has been notified.')}>Accept Alert</button><button className="donor-secondary" disabled={busy} onClick={() => mutate(() => api.post(`/api/donors/me/alerts/${alert.id}/decline`, {}), 'Request declined.')}>Decline</button></div>{!canAccept && <small>Set yourself available after your recovery window to accept a request.</small>}</article>;
}
export default function EmergencyAlertsPage() {
  const { records, search } = useDonorPortal();
  const [filter, setFilter] = useState('all');
  const alerts = (records?.alerts || []).filter(alert => `${alert.blood_type} ${alert.hospitals?.name}`.toLowerCase().includes(search.toLowerCase())).filter(alert => filter === 'urgent' ? ['critical','high'].includes(alert.urgency) : filter === 'type' ? alert.blood_type === records?.donor.blood_type : true);
  return <><div className="portal-page-title"><h1>Emergency Blood Requests</h1><p>Respond to requests matched to you by the hospital dispatch system.</p></div><div className="portal-tabs">{[['all','All matches'],['urgent','Urgent'],['type','My blood type']].map(([key,label]) => <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div><div className="portal-request-list">{alerts.map(alert => <RequestCard key={alert.id} alert={alert} />)}{alerts.length === 0 && <div className="donor-detail"><Bell size={32} /><h2>No matching requests</h2><p>{records ? 'New matched requests will appear here automatically.' : 'Emergency requests could not be loaded.'}</p></div>}</div></>;
}
