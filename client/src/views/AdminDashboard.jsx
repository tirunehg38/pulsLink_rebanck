import React, { useState } from 'react';
import {
  Building2,
  Users,
  Droplet,
  Radio
} from 'lucide-react';
import StaffAssignmentTable from '../components/admin/StaffAssignmentTable.jsx';
import HospitalDirectoryManager from '../components/admin/HospitalDirectoryManager.jsx';

/**
 * PulseLink Admin & Metropolitan Blood Registry View
 */
export default function AdminDashboard({ className = '' }) {
  const [activeSubTab, setActiveSubTab] = useState('staff'); // 'staff' | 'directory'

  return (
    <div className={`space-y-6 animate-in fade-in duration-200 ${className}`}>
      {/* Header Ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[#1F2937]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Admin & Regional Blood Registry
          </h1>
          <p className="text-[9.5px] font-bold tracking-[0.16em] uppercase text-[#9CA3AF] mt-0.5">
            BAHIR DAR METROPOLITAN TRANSFUSION NETWORK · ROLE-BASED ACCESS CONTROL
          </p>
        </div>

        {/* Sub-tab Pill Switcher */}
        <div className="flex items-center bg-[#111827] border border-[#1F2937] rounded-lg p-1">
          <button
            type="button"
            onClick={() => setActiveSubTab('staff')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeSubTab === 'staff'
                ? 'bg-[#182233] text-white shadow-xs'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            Staff Assignments
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('directory')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeSubTab === 'directory'
                ? 'bg-[#182233] text-white shadow-xs'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            Hospital Directory
          </button>
        </div>
      </div>

      {/* Overview Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-[#111827] border border-[#1F2937]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">Facilities</span>
            <Building2 className="w-4 h-4 text-[#3B82F6]" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono">04</div>
          <div className="text-[10.5px] text-[#10B981] mt-0.5">3 accredited · 1 pending</div>
        </div>

        <div className="p-4 rounded-xl bg-[#111827] border border-[#1F2937]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">Verified Staff</span>
            <Users className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono">07</div>
          <div className="text-[10.5px] text-gray-300 mt-0.5">Active across 3 shifts</div>
        </div>

        <div className="p-4 rounded-xl bg-[#111827] border border-[#1F2937]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">Total Reserves</span>
            <Droplet className="w-4 h-4 text-[#EF4444]" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono">148</div>
          <div className="text-[10.5px] text-gray-300 mt-0.5">Units tracked in real-time</div>
        </div>

        <div className="p-4 rounded-xl bg-[#111827] border border-[#1F2937]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">Spatial Coverage</span>
            <Radio className="w-4 h-4 text-[#22D3EE]" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono">15 km</div>
          <div className="text-[10.5px] text-[#22D3EE] mt-0.5">Bahir Dar & Lake Tana</div>
        </div>
      </div>

      {/* Main Sub-Tab View */}
      {activeSubTab === 'staff' ? (
        <StaffAssignmentTable />
      ) : (
        <HospitalDirectoryManager />
      )}
    </div>
  );
}
