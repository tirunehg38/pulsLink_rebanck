import React, { useState } from 'react';
import Navbar from './components/common/Navbar.jsx';
import CreateAlertModal from './components/hospital/CreateAlertModal.jsx';
import {
  Activity,
  Droplet,
  MapPin,
  Radio,
  Navigation
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState('hospital-operations');
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [alerts, setAlerts] = useState([
    {
      id: 'EM-9042',
      hospital: 'Felege Hiwot Comprehensive Specialized Hospital',
      department: 'Trauma Ward 2',
      bloodType: 'B-',
      urgency: 'critical',
      unitsNeeded: 2,
      unitsFulfilled: 1,
      status: 'En Route',
      responder: 'Donor PL-0248',
      etaMinutes: 8,
      distanceKm: 2.1,
      createdAt: '4 mins ago'
    }
  ]);

  const handleCreateDispatch = (newDispatch) => {
    const alertItem = {
      id: `EM-${Math.floor(1000 + Math.random() * 9000)}`,
      hospital: 'Felege Hiwot Comprehensive Specialized Hospital',
      department: newDispatch.department || 'Trauma Ward 2',
      bloodType: newDispatch.bloodType,
      urgency: newDispatch.urgency,
      unitsNeeded: newDispatch.unitsNeeded,
      unitsFulfilled: 0,
      status: 'Matching',
      responder: 'Searching 15km zone...',
      etaMinutes: 12,
      distanceKm: 3.4,
      createdAt: 'Just now'
    };
    setAlerts([alertItem, ...alerts]);
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-white flex flex-col font-sans selection:bg-red-500/25 selection:text-white">
      {/* ─────────────────────────────────────────────────────────────
          PULSELINK NAVBAR (From Photo 2 Design Spec)
         ───────────────────────────────────────────────────────────── */}
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onCreateDispatch={() => setIsDispatchModalOpen(true)}
        hospitalName="Felege Hiwot Comprehensive Specialized Hospital"
        staffName="Staff: Dr. Tiruneh (Felege Hiwot Hospital)"
        userInitials="DT"
        socketConnected={true}
        socketCluster="Cluster 01"
      />

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        {/* Tab 1: Hospital Operations (Photo 2 active view) */}
        {activeTab === 'hospital-operations' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Header banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1F2937]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse"></span>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    Clinical Operations & Emergency Response
                  </h1>
                </div>
                <p className="text-xs sm:text-sm text-[#9CA3AF] mt-1">
                  Felege Hiwot Comprehensive Specialized Hospital · Trauma & Emergency Unit
                </p>
              </div>

              {/* Quick stats ribbon */}
              <div className="flex items-center gap-3">
                <div className="bg-[#111827] border border-[#1F2937] rounded-lg px-3.5 py-1.5 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#EF4444]" />
                  <div>
                    <div className="text-[10px] text-[#9CA3AF] uppercase font-semibold">Active Dispatches</div>
                    <div className="text-xs font-bold text-white">{alerts.length} Pending</div>
                  </div>
                </div>
                <div className="bg-[#111827] border border-[#1F2937] rounded-lg px-3.5 py-1.5 flex items-center gap-2">
                  <Droplet className="w-4 h-4 text-[#3B82F6]" />
                  <div>
                    <div className="text-[10px] text-[#9CA3AF] uppercase font-semibold">Critical Group</div>
                    <div className="text-xs font-bold text-red-400">B- Negative Shortage</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Blood bank quick matrix preview (matching Photo 5 specimen) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {[
                { type: 'A+', units: 12, status: 'AVAILABLE', color: 'border-[#10B981]/40 text-[#10B981]' },
                { type: 'A-', units: 4, status: 'ADEQUATE', color: 'border-[#3B82F6]/40 text-[#3B82F6]' },
                { type: 'B+', units: 9, status: 'AVAILABLE', color: 'border-[#10B981]/40 text-[#10B981]' },
                { type: 'B-', units: 1, status: 'RESTOCK NEEDED', color: 'border-red-500 text-red-400 bg-red-950/20' },
                { type: 'AB+', units: 6, status: 'ADEQUATE', color: 'border-[#3B82F6]/40 text-[#3B82F6]' },
                { type: 'AB-', units: 2, status: 'LOW STOCK', color: 'border-amber-500/50 text-amber-400' },
                { type: 'O+', units: 15, status: 'AVAILABLE', color: 'border-[#10B981]/40 text-[#10B981]' },
                { type: 'O-', units: 2, status: 'RESTOCK NEEDED', color: 'border-red-500 text-red-400 bg-red-950/20' },
              ].map((stock) => (
                <div
                  key={stock.type}
                  className={`p-3 rounded-xl bg-[#111827] border ${stock.color} flex flex-col justify-between`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-black">{stock.type}</span>
                    <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-black/40">
                      {stock.status.includes('RESTOCK') ? 'CRITICAL' : 'OK'}
                    </span>
                  </div>
                  <div className="mt-3">
                    <div className="text-xl font-bold tracking-tight text-white">{stock.units} <span className="text-xs text-[#9CA3AF] font-normal">units</span></div>
                    <div className="text-[10px] text-[#9CA3AF] truncate mt-0.5">{stock.status}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Active Emergency Dispatches List */}
            <div className="rounded-xl bg-[#111827] border border-[#1F2937] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-red-500 animate-pulse" />
                  <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                    Live Operational Dispatches ({alerts.length})
                  </h3>
                </div>
                <button
                  onClick={() => setIsDispatchModalOpen(true)}
                  className="text-xs text-red-400 hover:text-red-300 font-medium flex items-center gap-1"
                >
                  <span>+ Dispatch Request</span>
                </button>
              </div>

              <div className="space-y-3">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="p-4 rounded-xl bg-[#182233]/70 border border-[#374151] hover:border-gray-500 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start sm:items-center gap-3.5">
                      <div className="w-10 h-10 rounded-lg bg-red-950/60 border border-red-800/60 flex items-center justify-center text-red-400 font-bold shrink-0">
                        {alert.bloodType}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-white font-bold text-sm">Alert #{alert.id}</span>
                          <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-red-600/20 text-red-400 border border-red-500/30">
                            {alert.urgency}
                          </span>
                          <span className="text-xs text-[#9CA3AF]">· {alert.department}</span>
                        </div>
                        <div className="text-xs text-gray-300 mt-1 flex items-center gap-3 flex-wrap">
                          <span className="text-[#3B82F6] font-medium flex items-center gap-1">
                            <Navigation className="w-3 h-3" />
                            {alert.responder}
                          </span>
                          <span className="text-[#9CA3AF]">
                            ETA: <strong className="text-white">{alert.etaMinutes} min</strong> ({alert.distanceKm} km away)
                          </span>
                          <span className="text-[#9CA3AF]">Units: {alert.unitsFulfilled}/{alert.unitsNeeded}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-end lg:self-center">
                      <button
                        onClick={() => setActiveTab('city-map')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Track on City Map</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Donor Portal Preview (Photo 4) */}
        {activeTab === 'donor-portal' && (
          <div className="rounded-xl bg-[#111827] border border-[#1F2937] p-6 space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-4 border-b border-[#1F2937]">
              <div>
                <h2 className="text-xl font-bold text-white">Donor Portal: Mobile-First Overview</h2>
                <p className="text-xs text-[#9CA3AF]">Donor ID: PL-0188 · Bahir Dar City Response Network</p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                GPS Broadcast Active
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-xl bg-[#182233] border border-[#374151] space-y-3">
                <div className="text-xs font-semibold text-[#9CA3AF] uppercase">90-Day Recovery Cooldown</div>
                <div className="flex items-center gap-4">
                  <div className="text-4xl font-extrabold text-white">62 <span className="text-sm font-normal text-[#9CA3AF]">/ 90 days</span></div>
                  <span className="px-2.5 py-1 text-xs font-bold rounded bg-amber-950 text-amber-400 border border-amber-800">RESTING</span>
                </div>
                <p className="text-xs text-[#9CA3AF]">Next eligible donation date: 02 Dec 2026</p>
              </div>

              <div className="p-5 rounded-xl bg-[#182233] border border-[#374151] space-y-3">
                <div className="text-xs font-semibold text-[#9CA3AF] uppercase">Direct Dispatch Notice</div>
                <div className="text-sm font-semibold text-red-400">
                  URGENT: B- Blood Needed at Felege Hiwot Hospital (3.4 km away)
                </div>
                <p className="text-xs text-[#9CA3AF]">
                  Notice only. You are in active recovery window and eligible to donate in 28 days.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Admin & Registry */}
        {activeTab === 'admin-registry' && (
          <div className="rounded-xl bg-[#111827] border border-[#1F2937] p-6 space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-4 border-b border-[#1F2937]">
              <div>
                <h2 className="text-xl font-bold text-white">Regional Registry & Hospital Management</h2>
                <p className="text-xs text-[#9CA3AF]">Bahir Dar Metropolitan Blood Bank Administration</p>
              </div>
            </div>
            <div className="space-y-3">
              {[
                { name: 'Felege Hiwot Comprehensive Specialized Hospital', role: 'Regional Referral Center', staff: 'Dr. Tiruneh (Verified)', status: 'Operational' },
                { name: 'Tibebe Ghion Specialized Hospital', role: 'Teaching & Research Center', staff: 'Staff Physician Assigned', status: 'Operational' },
                { name: 'Addis Alem Primary Hospital', role: 'District Primary Care', staff: 'Medical Officer Assigned', status: 'Standby' }
              ].map((h, i) => (
                <div key={i} className="p-4 rounded-xl bg-[#182233] border border-[#374151] flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-white">{h.name}</div>
                    <div className="text-xs text-[#9CA3AF]">{h.role} • {h.staff}</div>
                  </div>
                  <span className="text-xs font-semibold text-emerald-400 bg-emerald-950/60 px-2.5 py-1 rounded border border-emerald-800">
                    {h.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Bahir Dar City Map (Photo 1) */}
        {activeTab === 'city-map' && (
          <div className="rounded-xl bg-[#111827] border border-[#1F2937] p-6 space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-[#1F2937]">
              <div>
                <h2 className="text-xl font-bold text-white">Bahir Dar GIS Emergency Telemetry</h2>
                <p className="text-xs text-[#9CA3AF]">Lake Tana & Blue Nile Basin • 15km Spatial Dispatch Radius</p>
              </div>
              <span className="text-xs font-medium text-[#22D3EE] bg-cyan-950/60 px-3 py-1 rounded-md border border-cyan-800">
                Live PostGIS Synchronization Active
              </span>
            </div>

            <div className="h-96 rounded-xl bg-[#090D16] border border-[#1F2937] relative flex items-center justify-center overflow-hidden">
              <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#3B82F6_1px,transparent_1px)] [background-size:24px_24px]"></div>
              <div className="text-center space-y-2 z-10">
                <Navigation className="w-10 h-10 text-[#3B82F6] mx-auto animate-bounce" />
                <div className="text-white font-bold text-base">Lake Tana / Bahir Dar Spatial Grid</div>
                <div className="text-xs text-[#9CA3AF]">Felege Hiwot (Hospital 01) ⟷ Donor PL-0248 Route: 3.8 km (9 min ETA)</div>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* Emergency Dispatch Creation Modal */}
      <CreateAlertModal
        isOpen={isDispatchModalOpen}
        onClose={() => setIsDispatchModalOpen(false)}
        onSubmit={handleCreateDispatch}
      />
    </div>
  );
}
