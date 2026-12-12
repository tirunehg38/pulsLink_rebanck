import React, { useEffect, useState } from 'react';
import { Award, Calendar, Download, Droplet, Eye, Printer, ShieldCheck, X } from 'lucide-react';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { AnimatedNumber, GlassTiltCard } from '../../components/common/InteractiveUI.jsx';
import PulseLinkLogo from '../../components/common/PulseLinkLogo.jsx';

function downloadCertificate(item, donorLabel) {
  const text = [
    'PulseLink — Donation Record',
    `Donor: ${donorLabel}`,
    `Hospital: ${item.emergency_alerts?.hospitals?.name || 'Not recorded'}`,
    `Confirmed: ${new Date(item.confirmed_at).toLocaleString()}`,
    `Blood type: ${item.emergency_alerts?.blood_type || 'Not recorded'}`,
    `Units: ${item.units_donated}`,
    ...(item.bag_code ? [`Bag Code: ${item.bag_code}`] : []),
    `Request reference: ${item.alert_id}`,
    '',
    'Exported from the hospital-confirmed donation record in PulseLink.'
  ].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `PulseLink-donation-${item.alert_id}.txt`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RealDonationTable({ limit }) {
  const { records, donorLabel, profile } = useDonorPortal();
  const { darkMode } = useTheme();
  const [previewItem, setPreviewItem] = useState(null);
  const donations = records?.donations || [];

  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setPreviewItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewItem]);

  return (
    <>
      <div className="personal-receipts">
        <div className="personal-receipts-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Hospital</th>
                <th>Blood Type</th>
                <th>Units</th>
                <th>Certificate</th>
              </tr>
            </thead>
            <tbody>
              {donations.slice(0, limit).map((item) => (
                <tr key={item.alert_id}>
                  <td>{new Date(item.confirmed_at).toLocaleDateString()}</td>
                  <td>{item.emergency_alerts?.hospitals?.name || 'Not recorded'}</td>
                  <td>
                    <span className="personal-blood-type">{item.emergency_alerts?.blood_type}</span>
                  </td>
                  <td>{item.units_donated}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setPreviewItem(item)}>
                        <Eye size={15} />
                        Preview
                      </button>
                      <button type="button" onClick={() => downloadCertificate(item, donorLabel)}>
                        <Download size={15} />
                        Download
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {donations.length === 0 && (
          <p className="portal-empty">
            {records ? 'No hospital-confirmed donations yet.' : 'Donation records are unavailable.'}
          </p>
        )}
      </div>

      {/* Blurred-Backdrop Interactive Certificate Modal */}
      {previewItem && (
        <div
          id="pulselink-certificate-print"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <GlassTiltCard maxTilt={5}>
              <div
                className={`rounded-3xl border p-6 sm:p-7 shadow-2xl space-y-5 ${
                  darkMode
                    ? 'bg-gradient-to-br from-[#0F172A] via-[#111827] to-[#0B2256] border-slate-700 text-white'
                    : 'bg-gradient-to-br from-white via-[#F4F8FF] to-[#E8F1FF] border-blue-200 text-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <PulseLinkLogo darkMode={darkMode} size="sm" subtitle="Verified Donation Receipt" />
                  <button
                    type="button"
                    aria-label="Close certificate preview"
                    onClick={() => setPreviewItem(null)}
                    className={`print-hidden p-1.5 rounded-full cursor-pointer ${
                      darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 border-y py-4 border-slate-200/70 dark:border-slate-700/70">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider font-bold text-[#1D63FF]">
                      Confirmed Donor
                    </div>
                    <div className="text-lg font-extrabold mt-0.5">{profile?.fullName || 'Donor'}</div>
                    <div className="text-xs opacity-75 font-mono">ID: {donorLabel}</div>
                  </div>
                  <div className="px-4 py-2 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-center">
                    <div className="text-[10px] uppercase font-bold text-rose-500">Blood Group</div>
                    <div className="text-2xl font-black text-rose-500">
                      {previewItem.emergency_alerts?.blood_type || '—'}
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="opacity-65">Hospital / Center</dt>
                    <dd className="font-semibold mt-0.5">
                      {previewItem.emergency_alerts?.hospitals?.name || 'Not recorded'}
                    </dd>
                  </div>
                  <div>
                    <dt className="opacity-65">Confirmed At</dt>
                    <dd className="font-semibold mt-0.5">
                      {new Date(previewItem.confirmed_at).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="opacity-65">Units Donated</dt>
                    <dd className="font-semibold mt-0.5">{previewItem.units_donated} Unit(s)</dd>
                  </div>
                  {previewItem.bag_code && (
                    <div>
                      <dt className="opacity-65">Blood Bag Code</dt>
                      <dd className="font-mono font-semibold mt-0.5">{previewItem.bag_code}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="opacity-65">Dispatch / Visit Ref</dt>
                    <dd className="font-mono font-semibold mt-0.5 truncate">{previewItem.alert_id}</dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
                    <ShieldCheck className="w-4 h-4" />
                    Clinically Verified
                  </span>
                  <div className="print-hidden flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="donor-secondary"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print / Save PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadCertificate(previewItem, donorLabel)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-md cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>
              </div>
            </GlassTiltCard>
          </div>
        </div>
      )}
    </>
  );
}

export default function DonationHistoryPage() {
  const { records } = useDonorPortal();
  const donations = records?.donations || [];
  const totalUnits = donations.reduce((total, item) => total + item.units_donated, 0);

  return (
    <>
      <div className="portal-page-title">
        <h1>My Donation History</h1>
        <p>Your hospital-confirmed donations and interactive certificates.</p>
      </div>

      <div className="portal-kpis">
        <div>
          <Droplet />
          <strong>
            <AnimatedNumber value={donations.length} />
          </strong>
          <span>Total donations</span>
        </div>
        <div>
          <Award />
          <strong>
            <AnimatedNumber value={totalUnits} />
          </strong>
          <span>Units donated</span>
        </div>
        <div>
          <Calendar />
          <strong>
            {donations[0]?.confirmed_at
              ? new Date(donations[0].confirmed_at).toLocaleDateString()
              : '—'}
          </strong>
          <span>Last donation</span>
        </div>
      </div>

      <section className="donor-panel">
        <RealDonationTable />
      </section>
    </>
  );
}
