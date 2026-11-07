import React, { useState } from 'react';
import {
  Download,
  FileText,
  CheckCircle2,
  X,
  Award,
  ShieldCheck
} from 'lucide-react';

const SAMPLE_DONATIONS = [
  {
    id: 'DON-2026-0904',
    date: '3 Sep 2026',
    fullDate: '04 September 2026',
    facility: 'Felege Hiwot Comprehensive Specialized Hospital',
    units: 1,
    bloodType: 'B-',
    status: 'Verified',
    receiptRef: 'FH-BB-2026-0904-008'
  },
  {
    id: 'DON-2026-0602',
    date: '2 Jun 2026',
    fullDate: '03 June 2026',
    facility: 'Tibebe Ghion Specialized Hospital',
    units: 1,
    bloodType: 'B-',
    status: 'Verified',
    receiptRef: 'TG-BB-2026-0602-019'
  },
  {
    id: 'DON-2026-0301',
    date: '1 Mar 2026',
    fullDate: '01 March 2026',
    facility: 'Felege Hiwot Comprehensive Specialized Hospital',
    units: 1,
    bloodType: 'B-',
    status: 'Verified',
    receiptRef: 'FH-BB-2026-0301-042'
  }
];

export default function DonationHistoryTable({
  donations = SAMPLE_DONATIONS,
  donorLabel = 'PL-0248',
  variant = 'desktop', // 'desktop' | 'mobile'
  className = ''
}) {
  const [activeCert, setActiveCert] = useState(null);

  const handleOpenCertificate = (item) => {
    setActiveCert(item);
  };

  const handleCloseCertificate = () => {
    setActiveCert(null);
  };

  if (variant === 'personal') {
    return (
      <div className={`personal-receipts ${className}`}>
        <div className="personal-receipts-scroll">
          <table>
            <thead><tr><th>Hospital</th><th>Date</th><th>Blood Type</th><th>Units</th><th>Certificate</th></tr></thead>
            <tbody>{donations.map(item => (
              <tr key={item.id}>
                <td>{item.facility}</td><td>{item.date}</td>
                <td><span className="personal-blood-type">{item.bloodType}</span></td>
                <td>{item.units} {item.units === 1 ? 'Unit' : 'Units'}</td>
                <td><button type="button" onClick={() => handleOpenCertificate(item)}><FileText size={18} />View<br />certificate</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {activeCert && <CertificateModal item={activeCert} donorLabel={donorLabel} onClose={handleCloseCertificate} />}
      </div>
    );
  }

  if (variant === 'mobile') {
    return (
      <div className={`space-y-4 select-none ${className}`}>
        {/* Section Header */}
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Donation passport
          </h2>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            A verified record of the care you gave.
          </p>
        </div>

        {/* Stacked Passport Cards */}
        <div className="space-y-3">
          {donations.map((item) => (
            <div
              key={item.id}
              className="p-4 sm:p-5 rounded-2xl bg-[#111827] border border-[#1F2937] space-y-3"
            >
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                <span>{item.fullDate || item.date}</span>
              </div>

              <div>
                <div className="text-sm font-semibold text-gray-200">
                  {item.facility}
                </div>
                <div className="text-xs text-[#9CA3AF] mt-0.5">
                  {item.bloodType} Negative · {item.units} confirmed {item.units === 1 ? 'unit' : 'units'}
                </div>
                <div className="text-[11px] text-[#10B981] font-medium mt-1">
                  Hospital receipt verified · Demo record
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleOpenCertificate(item)}
                className="w-full h-10 rounded-xl bg-[#141C2B] hover:bg-[#182233] text-gray-200 hover:text-white border border-[#374151] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span>View certificate</span>
              </button>
            </div>
          ))}
        </div>

        <div className="text-center text-[10.5px] text-[#6B7280] pt-2">
          Demonstration records only. Never store real donor or medical data in a public CMS.
        </div>

        {/* Certificate Modal */}
        {activeCert && (
          <CertificateModal
            item={activeCert}
            donorLabel={donorLabel}
            onClose={handleCloseCertificate}
          />
        )}
      </div>
    );
  }

  // Desktop View Table (Photo 4)
  return (
    <div className={`space-y-3 select-none ${variant === 'personal' ? 'personal-history' : ''} ${className}`}>
      {/* Table Header Ribbon */}
      <div className="flex items-center justify-between">
        <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
          Personal donation log
        </h2>
        <span className="text-xs text-[#9CA3AF] font-medium">
          {donations.length} verified donations · {donations.length} lives supported
        </span>
      </div>

      {/* 5-Column Clean Table */}
      <div className="rounded-xl bg-[#111827] border border-[#1F2937] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2937] text-[11px] font-bold text-[#6B7280] uppercase tracking-wider bg-[#0D131F]">
                <th className="py-3 px-4">DATE</th>
                <th className="py-3 px-4">FACILITY</th>
                <th className="py-3 px-4">UNITS</th>
                <th className="py-3 px-4">STATUS</th>
                <th className="py-3 px-4 text-right">VERIFICATION CERTIFICATE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937] text-gray-300">
              {donations.map((item) => (
                <tr key={item.id} className="hover:bg-[#182233]/40 transition-colors">
                  <td className="py-3.5 px-4 font-medium text-white whitespace-nowrap">
                    {item.date}
                  </td>
                  <td className="py-3.5 px-4 font-normal text-gray-200">
                    {item.facility}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-white">
                    {item.units} Unit
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950/60 text-[#10B981] border border-emerald-500/30">
                      {item.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleOpenCertificate(item)}
                      className="inline-flex items-center gap-1.5 text-xs text-[#3B82F6] hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download certificate</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Certificate Modal */}
      {activeCert && (
        <CertificateModal
          item={activeCert}
          donorLabel={donorLabel}
          onClose={handleCloseCertificate}
        />
      )}
    </div>
  );
}

function CertificateModal({ item, donorLabel, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs select-none">
      <div className="w-full max-w-md rounded-2xl bg-[#0D131F] border border-[#1F2937] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[#1F2937]">
          <div className="flex items-center gap-2 text-white font-bold text-sm">
            <Award className="w-5 h-5 text-[#22D3EE]" />
            <span>Clinical Donation Certificate</span>
          </div>
          <button type="button" onClick={onClose} className="text-[#9CA3AF] hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 rounded-xl bg-[#111827] border border-[#1F2937] space-y-3 text-xs">
          <div className="flex justify-between">
            <span className="text-[#9CA3AF]">Donor Identity:</span>
            <span className="font-mono font-bold text-white">{donorLabel}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9CA3AF]">Blood Type:</span>
            <span className="font-bold text-[#EF4444]">{item.bloodType} Negative</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9CA3AF]">Donation Date:</span>
            <span className="text-white">{item.fullDate || item.date}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9CA3AF]">Verified Facility:</span>
            <span className="text-white text-right font-medium max-w-[200px]">{item.facility}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9CA3AF]">Receipt Ref:</span>
            <span className="font-mono text-[#10B981]">{item.receiptRef}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9CA3AF]">Units Verified:</span>
            <span className="font-bold text-white">{item.units} Confirmed Unit</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#10B981] bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-500/20">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Cryptographically validated by Felege Hiwot Blood Bank.</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-xl bg-[#182233] hover:bg-[#1F2937] text-white text-xs font-semibold border border-[#374151] transition-colors cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
