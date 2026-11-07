import React from 'react';
import { Download, Droplet } from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
function downloadCertificate(item, donorLabel) {
  const text = ['PulseLink — Donation Record', `Donor: ${donorLabel}`, `Hospital: ${item.emergency_alerts?.hospitals?.name || 'Not recorded'}`, `Confirmed: ${new Date(item.confirmed_at).toLocaleString()}`, `Blood type: ${item.emergency_alerts?.blood_type || 'Not recorded'}`, `Units: ${item.units_donated}`, `Request reference: ${item.alert_id}`, '', 'Exported from the hospital-confirmed donation record in PulseLink.'].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = `PulseLink-donation-${item.alert_id}.txt`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function RealDonationTable({ limit }) {
  const { records, donorLabel } = useDonorPortal();
  const donations = records?.donations || [];
  return <div className="personal-receipts"><div className="personal-receipts-scroll"><table><thead><tr><th>Date</th><th>Hospital</th><th>Blood Type</th><th>Units</th><th>Certificate</th></tr></thead><tbody>{donations.slice(0, limit).map(item => <tr key={item.alert_id}><td>{new Date(item.confirmed_at).toLocaleDateString()}</td><td>{item.emergency_alerts?.hospitals?.name || 'Not recorded'}</td><td><span className="personal-blood-type">{item.emergency_alerts?.blood_type}</span></td><td>{item.units_donated}</td><td><button onClick={() => downloadCertificate(item, donorLabel)}><Download size={16} />Download</button></td></tr>)}</tbody></table></div>{donations.length === 0 && <p className="portal-empty">{records ? 'No hospital-confirmed donations yet.' : 'Donation records are unavailable.'}</p>}</div>;
}
export default function DonationHistoryPage() {
  const { records } = useDonorPortal();
  const donations = records?.donations || [];
  return <><div className="portal-page-title"><h1>My Donation History</h1><p>Your hospital-confirmed donations and certificates.</p></div><div className="portal-kpis"><div><Droplet /><strong>{donations.length}</strong><span>Total donations</span></div><div><strong>{donations.reduce((total, item) => total + item.units_donated, 0)}</strong><span>Units donated</span></div><div><strong>{donations[0]?.confirmed_at ? new Date(donations[0].confirmed_at).toLocaleDateString() : '—'}</strong><span>Last donation</span></div></div><section className="donor-panel"><RealDonationTable /></section></>;
}
