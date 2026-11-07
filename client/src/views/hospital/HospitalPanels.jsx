import React from 'react';
import { Check, Clock, Minus, Plus, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { bloodTypes } from './useHospitalOperations.js';
export function InventoryPanel({ inventory, busy, hospitalId, mutate, onCreate, compact = false, search = '' }) {
  async function update(type, delta) {
    const current = Number(inventory?.[type] || 0);
    await mutate(() => api.put(`/api/hospitals/${hospitalId}/stock`, { bloodType: type, unitsAvailable: Math.max(0, current + delta) }), `${type} inventory saved.`);
  }
  return <div className={`hospital-stock-grid ${compact ? 'compact' : ''}`}>{bloodTypes.filter(type => type.toLowerCase().includes(search.toLowerCase())).map(type => {
    const units = inventory?.[type];
    return <article className={units !== undefined && units <= 2 ? 'critical' : ''} key={type}><strong>{type}</strong><span>{units ?? '—'} <i className={units > 2 ? 'available' : ''} /></span>{!compact && <><div className="hospital-stock-actions"><button aria-label={`Remove one ${type} unit`} disabled={busy || !inventory || !units} onClick={() => update(type, -1)}><Minus size={16} /></button><span>Units</span><button aria-label={`Add one ${type} unit`} disabled={busy || !inventory} onClick={() => update(type, 1)}><Plus size={16} /></button></div><button className="donor-text-link" disabled={busy || !inventory} onClick={() => onCreate(type)}>Request blood →</button></>}</article>;
  })}</div>;
}
export function RespondersPanel({ responses, onVerify, onNoShow, busy, verified = false }) {
  return <div className="hospital-responders">{responses.map(response => {
    const name = response.donors?.profiles?.full_name || 'Donor';
    const phone = response.donors?.profiles?.phone_number;
    return <article key={response.id}><span className="donor-avatar small">{name.split(/\s+/).map(part => part[0]).slice(0,2).join('')}</span><div className="hospital-responder-name"><h3>{name}</h3><small>Alert #{response.alert_id.slice(-8).toUpperCase()}</small>{phone && <a href={`tel:${phone}`}>Call donor</a>}</div><span className="personal-blood-type">{response.donors?.blood_type}</span><div className="hospital-responder-status"><span className={`hospital-status ${verified ? 'confirmed' : ''}`}>{verified ? 'Confirmed' : 'Accepted'}</span><small><Clock size={13} />{verified ? new Date(response.confirmed_at).toLocaleDateString() : `ETA: ${response.eta_minutes} min`}</small></div>{verified ? <span className="hospital-verified-units"><Check size={18} />{response.units_donated} units</span> : <div className="hospital-responder-actions"><button className="donor-secondary" disabled={busy} onClick={() => onVerify(response)}><Check size={18} />Verify Donation</button><button className="donor-text-link" disabled={busy} onClick={() => onNoShow(response)}>Mark no-show</button></div>}</article>;
  })}{responses.length === 0 && <div className="hospital-empty"><Users size={28} /><p>{verified ? 'No hospital-confirmed donations recorded.' : 'No pending responders. Accepted donors will appear here.'}</p></div>}</div>;
}
export function DispatchesPanel({ alerts, responses, onCancel, busy }) {
  return <div className="hospital-dispatch-list">{alerts.map(alert => {
    const stages = ['Broadcast', 'Accepted', 'Confirmed'];
    const accepted = responses.filter(response => response.alert_id === alert.id && response.donation_status !== 'no_show').length;
    const stage = alert.status === 'fulfilled' ? 2 : accepted ? 1 : 0;
    return <article key={alert.id}><div className="hospital-dispatch-title"><span className="personal-blood-type">{alert.blood_type}</span><h3>Request #{alert.id.slice(-8).toUpperCase()}</h3><span className={`portal-urgency ${alert.urgency}`}>{alert.urgency}</span><span className="hospital-status">{alert.status}</span></div><p>{alert.units_fulfilled || 0} of {alert.units_needed} units fulfilled · {accepted} responders</p><div className="hospital-dispatch-progress">{stages.map((label,index) => <span key={label} className={index <= stage && alert.status !== 'cancelled' ? 'complete' : ''}>{label}</span>)}</div>{alert.notes && <p>{alert.notes}</p>}<div className="hospital-dispatch-footer"><time>{new Date(alert.created_at).toLocaleString()}</time>{['pending','matching'].includes(alert.status) && <button className="donor-secondary" disabled={busy} onClick={() => onCancel(alert)}>Cancel dispatch</button>}</div></article>;
  })}{alerts.length === 0 && <p className="portal-empty">No dispatches match your search.</p>}</div>;
}
