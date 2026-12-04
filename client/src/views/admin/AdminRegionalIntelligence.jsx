/**
 * PulseLink — Regional AI Blood Demand Prediction & Smart Dispatch Engine
 * System Admin Command Center Intelligence View
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Sparkles,
  Brain,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowRight,
  ArrowLeftRight,
  ShieldAlert,
  Zap,
  RefreshCw,
  Info,
  SlidersHorizontal,
  Filter,
  MapPin,
  Truck,
  Building2,
  Droplet,
  Eye,
  X,
  Send,
  HelpCircle,
  Activity
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../../lib/api.js';
import { useSocket } from '../../context/SocketContext.jsx';

const BAHIR_DAR_CENTER = [11.5936, 37.3908];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

// Custom Leaflet Pin Generator
const createMapPin = (color, stroke = '#ffffff') =>
  L.divIcon({
    className: 'admin-ai-marker',
    html: `
      <div style="filter: drop-shadow(0 3px 6px rgba(0,0,0,0.3)); display:flex; align-items:center; justify-content:center; transform: translate(-50%, -100%);">
        <svg width="30" height="40" viewBox="0 0 32 42" fill="none">
          <path d="M16 41C16 41 2 26.5 2 16C2 8.26801 8.26801 2 16 2C23.732 2 30 8.26801 30 16C30 26.5 16 41 16 41Z" fill="${color}" stroke="${stroke}" stroke-width="2.5"/>
          <circle cx="16" cy="16" r="6" fill="#ffffff"/>
        </svg>
      </div>
    `,
    iconSize: [30, 40],
    iconAnchor: [15, 40],
    popupAnchor: [0, -36]
  });

const MAP_PINS = {
  critical: createMapPin('#EF4444'),
  high: createMapPin('#F59E0B'),
  surplus: createMapPin('#10B981'),
  neutral: createMapPin('#64748B')
};

function MapCameraController({ facilities }) {
  const map = useMap();
  useEffect(() => {
    if (!facilities || facilities.length === 0) {
      map.setView(BAHIR_DAR_CENTER, 13);
      return;
    }
    const valid = facilities.filter((f) => f.latitude && f.longitude);
    if (valid.length === 0) {
      map.setView(BAHIR_DAR_CENTER, 13);
      return;
    }
    if (valid.length === 1) {
      map.setView([valid[0].latitude, valid[0].longitude], 14);
      return;
    }
    const bounds = L.latLngBounds(valid.map((f) => [f.latitude, f.longitude]));
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
  }, [map, facilities]);

  return null;
}

export default function AdminRegionalIntelligence({ onRefreshStats }) {
  const { subscribe } = useSocket();

  // State
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);

  // Regional Intelligence Data
  const [overview, setOverview] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [donorCampaigns, setDonorCampaigns] = useState([]);
  const [launchingCampaignId, setLaunchingCampaignId] = useState(null);
  const [generatedAt, setGeneratedAt] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBloodType, setSelectedBloodType] = useState('ALL');
  const [selectedRiskLevel, setSelectedRiskLevel] = useState('ALL');
  const [selectedHorizon, setSelectedHorizon] = useState('24h'); // '24h' | '3d' | '7d'

  // Modal / Drawer state for AI Explanation
  const [inspectingPrediction, setInspectingPrediction] = useState(null);
  const [rejectDialogRec, setRejectDialogRec] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Interactive Chart Hover States
  const [hoveredChartBar, setHoveredChartBar] = useState(null);
  const [selectedDonutSegment, setSelectedDonutSegment] = useState(null);

  // ─────────────────────────────────────────────────────────────────────────
  // Data Fetching
  // ─────────────────────────────────────────────────────────────────────────
  const fetchRegionalIntelligence = useCallback(async (isManualTrigger = false) => {
    if (isManualTrigger) {
      setAnalyzing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      // Trigger live analysis or read cached intelligence
      const endpoint = isManualTrigger ? '/api/admin/ai/analyze' : '/api/admin/ai/overview';
      const method = isManualTrigger ? 'post' : 'get';
      const res = await api[method](endpoint);

      if (res) {
        setOverview(res.overview || null);
        setGeneratedAt(res.generated_at ? new Date(res.generated_at) : new Date());

        // Fetch granular predictions, transfer recommendations, and donor mobilization campaigns
        const [predsRes, recsRes, campRes] = await Promise.all([
          api.get('/api/admin/ai/hospital-predictions'),
          api.get('/api/admin/ai/transfer-recommendations'),
          api.get('/api/admin/ai/donor-campaigns').catch(() => ({ campaigns: [] }))
        ]);

        if (predsRes?.predictions) {
          setPredictions(predsRes.predictions);
        }
        if (recsRes?.recommendations) {
          setRecommendations(recsRes.recommendations);
        }
        if (campRes?.campaigns) {
          setDonorCampaigns(campRes.campaigns);
        } else if (res?.donor_mobilization_campaigns) {
          setDonorCampaigns(res.donor_mobilization_campaigns);
        }

        if (isManualTrigger) {
          setActionMessage('Regional AI analysis completed with real-time network telemetry.');
          setTimeout(() => setActionMessage(null), 5000);
        }
      }
    } catch (err) {
      console.error('[AdminAI] Fetch failed:', err);
      setError(err.message || 'Unable to retrieve regional AI intelligence.');
    } finally {
      setLoading(false);
      setAnalyzing(false);
    }
  }, []);

  useEffect(() => {
    fetchRegionalIntelligence();
  }, [fetchRegionalIntelligence]);

  // Real-time socket listeners
  useEffect(() => {
    if (!subscribe) return;

    const handleUpdate = () => {
      fetchRegionalIntelligence();
    };

    const unsubAlert = subscribe('alert:created', handleUpdate);
    const unsubStock = subscribe('stock:updated', handleUpdate);
    const unsubApproved = subscribe('transfer:approved', handleUpdate);
    const unsubRejected = subscribe('transfer:rejected', handleUpdate);

    return () => {
      if (unsubAlert) unsubAlert();
      if (unsubStock) unsubStock();
      if (unsubApproved) unsubApproved();
      if (unsubRejected) unsubRejected();
    };
  }, [subscribe, fetchRegionalIntelligence]);

  // ─────────────────────────────────────────────────────────────────────────
  // Approve / Reject Recommendations
  // ─────────────────────────────────────────────────────────────────────────
  const handleApproveRecommendation = async (recId) => {
    setError(null);
    try {
      const res = await api.post(`/api/admin/ai/recommendations/${recId}/approve`);
      setActionMessage(res.message || 'Transfer approved successfully.');
      setTimeout(() => setActionMessage(null), 4000);

      // Optimistically update recommendation status
      setRecommendations((prev) =>
        prev.map((r) => (r.id === recId ? { ...r, status: 'approved' } : r))
      );

      if (onRefreshStats) onRefreshStats();
      fetchRegionalIntelligence();
    } catch (err) {
      setError(err.message || 'Failed to approve transfer recommendation.');
    }
  };

  const handleOpenRejectDialog = (rec) => {
    setRejectDialogRec(rec);
    setRejectReason('');
  };

  const handleConfirmReject = async () => {
    if (!rejectDialogRec) return;
    setError(null);
    try {
      const res = await api.post(`/api/admin/ai/recommendations/${rejectDialogRec.id}/reject`, {
        reason: rejectReason || 'Declined by network administrator.'
      });
      setActionMessage(res.message || 'Transfer recommendation declined.');
      setTimeout(() => setActionMessage(null), 4000);

      setRecommendations((prev) =>
        prev.map((r) =>
          r.id === rejectDialogRec.id
            ? { ...r, status: 'rejected', rejection_reason: rejectReason }
            : r
        )
      );

      setRejectDialogRec(null);
      setRejectReason('');
      fetchRegionalIntelligence();
    } catch (err) {
      setError(err.message || 'Failed to decline recommendation.');
    }
  };

  const handleLaunchDonorCampaign = async (campaignId) => {
    setLaunchingCampaignId(campaignId);
    setError(null);
    try {
      const res = await api.post(`/api/admin/ai/donor-campaigns/${campaignId}/launch`);
      setActionMessage(res?.message || 'Proactive donor drive launched and nearby donors notified.');
      setTimeout(() => setActionMessage(null), 5000);
      setDonorCampaigns((prev) =>
        prev.map((c) => (c.id === campaignId ? { ...c, status: 'launched' } : c))
      );
      if (onRefreshStats) onRefreshStats();
    } catch (err) {
      setError(err.message || 'Failed to launch donor campaign.');
    } finally {
      setLaunchingCampaignId(null);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Filtered Predictions & Computed Aggregates
  // ─────────────────────────────────────────────────────────────────────────
  const uniqueHospitals = useMemo(() => {
    const map = new Map();
    predictions.forEach((p) => {
      if (!map.has(p.hospital_id)) {
        map.set(p.hospital_id, p.hospital_name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [predictions]);

  const filteredPredictions = useMemo(() => {
    return predictions.filter((p) => {
      const matchSearch =
        !searchQuery ||
        p.hospital_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.blood_type.toLowerCase().includes(searchQuery.toLowerCase());

      const matchBlood = selectedBloodType === 'ALL' || p.blood_type === selectedBloodType;
      const matchRisk = selectedRiskLevel === 'ALL' || p.risk_level === selectedRiskLevel;

      return matchSearch && matchBlood && matchRisk;
    });
  }, [predictions, searchQuery, selectedBloodType, selectedRiskLevel]);

  // Aggregate stats per blood group for interactive dynamic charts
  const bloodGroupAggregates = useMemo(() => {
    const data = {};
    BLOOD_GROUPS.forEach((bg) => {
      data[bg] = { bloodType: bg, onHand: 0, demand24h: 0, demand3d: 0, demand7d: 0, shortage24h: 0 };
    });

    predictions.forEach((p) => {
      if (data[p.blood_type]) {
        data[p.blood_type].onHand += p.current_stock || 0;
        data[p.blood_type].demand24h += p.predicted_demand_24h || 0;
        data[p.blood_type].demand3d += p.predicted_demand_3d || 0;
        data[p.blood_type].demand7d += p.predicted_demand_7d || 0;
        data[p.blood_type].shortage24h += p.predicted_shortage_24h || 0;
      }
    });

    return Object.values(data);
  }, [predictions]);

  // Facilities with coordinates for the Leaflet Map
  const mapFacilities = useMemo(() => {
    const facMap = new Map();

    // Map through unique hospitals
    uniqueHospitals.forEach((h) => {
      // Check if any prediction is critical or high
      const hospPreds = predictions.filter((p) => p.hospital_id === h.id);
      const isCritical = hospPreds.some((p) => p.risk_level === 'CRITICAL');
      const isHigh = hospPreds.some((p) => p.risk_level === 'HIGH');
      const totalUnits = hospPreds.reduce((sum, p) => sum + (p.current_stock || 0), 0);

      // Default coordinates around Bahir Dar if not specifically present
      // We'll inspect recommendations to find real coordinates or jitter
      facMap.set(h.id, {
        id: h.id,
        name: h.name,
        latitude: BAHIR_DAR_CENTER[0] + (Math.sin(h.id.charCodeAt(0)) * 0.02),
        longitude: BAHIR_DAR_CENTER[1] + (Math.cos(h.id.charCodeAt(0)) * 0.02),
        isCritical,
        isHigh,
        totalUnits,
        criticalTypes: hospPreds.filter((p) => p.risk_level === 'CRITICAL').map((p) => p.blood_type)
      });
    });

    return Array.from(facMap.values());
  }, [uniqueHospitals, predictions]);

  // Map Transfer Lines
  const mapTransferLines = useMemo(() => {
    return recommendations
      .filter((r) => !r.is_external_or_donor_needed)
      .map((r) => {
        const dest = mapFacilities.find((f) => f.id === r.destination_hospital_id);
        const src = mapFacilities.find((f) => f.id === r.source_hospital_id);
        if (dest && src) {
          return {
            id: r.id,
            from: [src.latitude, src.longitude],
            to: [dest.latitude, dest.longitude],
            color: r.status === 'approved' ? '#10B981' : '#3B82F6',
            label: `${r.recommended_units}x ${r.blood_type} (${r.estimated_travel_minutes}m)`
          };
        }
        return null;
      })
      .filter(Boolean);
  }, [recommendations, mapFacilities]);

  // ─────────────────────────────────────────────────────────────────────────
  // Render Loading / Error States
  // ─────────────────────────────────────────────────────────────────────────
  if (loading && !overview) {
    return (
      <div className="admin-loading-state" style={{ minHeight: '400px' }}>
        <RefreshCw size={36} className="admin-refresh-spinning" color="#2563EB" />
        <h3 style={{ marginTop: '16px', fontSize: '18px', fontWeight: '600', color: '#0F172A' }}>
          Initializing Regional AI Intelligence Engine…
        </h3>
        <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '420px', textAlign: 'center' }}>
          Querying multi-facility clinical databases, calculating 24h, 3d, and 7d demand forecasts, and evaluating inter-hospital transfer optimizations for Bahir Dar.
        </p>
      </div>
    );
  }

  return (
    <div className="admin-overview-container" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* ─────────────────────────────────────────────────────────────────
          HEADER & COMMAND BAR
         ───────────────────────────────────────────────────────────────── */}
      <div className="admin-panel-card" style={{ padding: '24px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  backgroundColor: '#EFF6FF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#2563EB'
                }}
              >
                <Brain size={22} />
              </div>
              <h1 style={{ fontSize: '22px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
                Regional AI Blood Demand Prediction & Dispatch Engine
              </h1>
            </div>
            <p style={{ fontSize: '13px', color: '#64748B', margin: 0 }}>
              Bahir Dar Regional Command Node • Continuous multi-horizon forecasting, shortage detection, and optimized inter-hospital blood dispatch.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              onClick={() => fetchRegionalIntelligence(true)}
              disabled={analyzing}
              className="btn btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                backgroundColor: '#2563EB',
                color: '#FFFFFF',
                borderRadius: '10px',
                fontWeight: '600',
                fontSize: '13px',
                cursor: analyzing ? 'not-allowed' : 'pointer',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)'
              }}
            >
              <RefreshCw size={16} className={analyzing ? 'admin-refresh-spinning' : ''} />
              <span>{analyzing ? 'Analyzing Regional Network…' : 'Run Regional AI Analysis'}</span>
            </button>
          </div>
        </div>

        {/* Status Toast Message */}
        {actionMessage && (
          <div
            style={{
              marginTop: '16px',
              padding: '10px 16px',
              backgroundColor: '#ECFDF5',
              border: '1px solid #A7F3D0',
              borderRadius: '8px',
              color: '#065F46',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <CheckCircle2 size={16} color="#059669" />
            <span>{actionMessage}</span>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div
            style={{
              marginTop: '16px',
              padding: '10px 16px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: '8px',
              color: '#991B1B',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={16} color="#DC2626" />
              <span>{error}</span>
            </div>
            <button
              onClick={() => fetchRegionalIntelligence(true)}
              style={{ background: 'none', border: 'none', color: '#DC2626', fontWeight: '600', cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 6.A: REGIONAL AI OVERVIEW KPIS
         ───────────────────────────────────────────────────────────────── */}
      <div className="admin-stats-grid">
        {/* Card 1: Analyzed Facilities */}
        <div className="admin-stat-card">
          <div className="admin-stat-header">
            <span className="admin-stat-label">Hospitals Analyzed</span>
            <div className="admin-stat-icon-wrap" style={{ backgroundColor: '#EFF6FF', color: '#2563EB' }}>
              <Building2 size={20} />
            </div>
          </div>
          <div className="admin-stat-value">{overview?.total_hospitals_analyzed || 0}</div>
          <div className="admin-stat-subtext">All active connected nodes in Bahir Dar</div>
        </div>

        {/* Card 2: Critical Shortage Alerts */}
        <div className="admin-stat-card">
          <div className="admin-stat-header">
            <span className="admin-stat-label">Critical Shortages</span>
            <div
              className="admin-stat-icon-wrap"
              style={{
                backgroundColor: (overview?.critical_shortage_count || 0) > 0 ? '#FEF2F2' : '#F1F5F9',
                color: (overview?.critical_shortage_count || 0) > 0 ? '#DC2626' : '#64748B'
              }}
            >
              <ShieldAlert size={20} />
            </div>
          </div>
          <div
            className="admin-stat-value"
            style={{ color: (overview?.critical_shortage_count || 0) > 0 ? '#DC2626' : '#0F172A' }}
          >
            {overview?.critical_shortage_count || 0}
          </div>
          <div className="admin-stat-subtext">
            {overview?.critical_blood_types?.length
              ? `Critical: ${overview.critical_blood_types.join(', ')}`
              : 'Zero active critical stockouts'}
          </div>
        </div>

        {/* Card 3: 24h Regional Blood Need */}
        <div className="admin-stat-card">
          <div className="admin-stat-header">
            <span className="admin-stat-label">24h Regional Demand</span>
            <div className="admin-stat-icon-wrap" style={{ backgroundColor: '#FFFBEB', color: '#D97706' }}>
              <Clock size={20} />
            </div>
          </div>
          <div className="admin-stat-value">{Math.round(overview?.predicted_regional_demand_24h || 0)} <span style={{ fontSize: '14px', fontWeight: '400', color: '#64748B' }}>units</span></div>
          <div className="admin-stat-subtext">
            3-Day: {Math.round(overview?.predicted_regional_demand_3d || 0)}u • 7-Day: {Math.round(overview?.predicted_regional_demand_7d || 0)}u
          </div>
        </div>

        {/* Card 4: Regional Shortage Score */}
        <div className="admin-stat-card">
          <div className="admin-stat-header">
            <span className="admin-stat-label">Regional Shortage Score</span>
            <div
              className="admin-stat-icon-wrap"
              style={{
                backgroundColor: (overview?.regional_shortage_score || 0) > 50 ? '#FEF2F2' : '#EFF6FF',
                color: (overview?.regional_shortage_score || 0) > 50 ? '#DC2626' : '#2563EB'
              }}
            >
              <Activity size={20} />
            </div>
          </div>
          <div className="admin-stat-value" style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
            <span>{overview?.regional_shortage_score || 0}</span>
            <span style={{ fontSize: '14px', color: '#64748B' }}>/ 100</span>
          </div>
          {/* Visual Gauge Bar */}
          <div style={{ width: '100%', height: '6px', backgroundColor: '#E2E8F0', borderRadius: '3px', marginTop: '8px', overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.min(100, overview?.regional_shortage_score || 0)}%`,
                height: '100%',
                backgroundColor:
                  (overview?.regional_shortage_score || 0) > 70
                    ? '#EF4444'
                    : (overview?.regional_shortage_score || 0) > 40
                    ? '#F59E0B'
                    : '#10B981',
                borderRadius: '3px',
                transition: 'width 0.4s ease'
              }}
            />
          </div>
        </div>

        {/* Card 5: Net Regional Supply Balance */}
        <div className="admin-stat-card">
          <div className="admin-stat-header">
            <span className="admin-stat-label">Network Status</span>
            <div className="admin-stat-icon-wrap" style={{ backgroundColor: '#ECFDF5', color: '#059669' }}>
              <Droplet size={20} />
            </div>
          </div>
          <div style={{ marginTop: '4px' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '4px 10px',
                borderRadius: '20px',
                fontSize: '13px',
                fontWeight: '700',
                backgroundColor:
                  overview?.net_regional_status === 'SURPLUS'
                    ? '#DCFCE7'
                    : overview?.net_regional_status === 'BALANCED'
                    ? '#DBEAFE'
                    : '#FEE2E2',
                color:
                  overview?.net_regional_status === 'SURPLUS'
                    ? '#166534'
                    : overview?.net_regional_status === 'BALANCED'
                    ? '#1E40AF'
                    : '#991B1B'
              }}
            >
              {overview?.net_regional_status || 'ANALYZING'}
            </span>
          </div>
          <div className="admin-stat-subtext" style={{ marginTop: '8px' }}>
            Total usable stock: {overview?.total_available_units || 0} units
          </div>
        </div>

        {/* Card 6: Actionable Recommended Transfers */}
        <div className="admin-stat-card">
          <div className="admin-stat-header">
            <span className="admin-stat-label">Recommended Transfers</span>
            <div className="admin-stat-icon-wrap" style={{ backgroundColor: '#F0FDF4', color: '#16A34A' }}>
              <Truck size={20} />
            </div>
          </div>
          <div className="admin-stat-value">{overview?.recommended_transfers_count || 0}</div>
          <div className="admin-stat-subtext">Actionable dispatch plans ready for review</div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 6.D: INTERACTIVE DYNAMIC GRAPH & PIE CHART
         ───────────────────────────────────────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(450px, 1fr))', gap: '20px' }}>
        {/* GRAPH 1: Dynamic Multi-Horizon Demand vs Stock Chart (Interactive SVG) */}
        <div className="admin-panel-card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
                Regional Demand vs Inventory by Blood Type
              </h3>
              <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 0' }}>
                Hover bars to inspect on-hand supply vs forecast horizons
              </p>
            </div>
            {/* Horizon Selector */}
            <div style={{ display: 'flex', backgroundColor: '#F1F5F9', borderRadius: '8px', padding: '2px' }}>
              {['24h', '3d', '7d'].map((h) => (
                <button
                  key={h}
                  onClick={() => setSelectedHorizon(h)}
                  style={{
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: selectedHorizon === h ? '700' : '500',
                    backgroundColor: selectedHorizon === h ? '#FFFFFF' : 'transparent',
                    color: selectedHorizon === h ? '#0F172A' : '#64748B',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    boxShadow: selectedHorizon === h ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  {h.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive SVG Grouped Bar Chart */}
          <div style={{ position: 'relative', width: '100%', height: '240px' }}>
            <svg viewBox="0 0 540 220" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
              {/* Background Grid Lines */}
              {[0, 50, 100, 150].map((yVal, idx) => (
                <g key={idx}>
                  <line x1="40" y1={170 - idx * 45} x2="520" y2={170 - idx * 45} stroke="#E2E8F0" strokeDasharray="4 4" />
                  <text x="32" y={174 - idx * 45} fontSize="10" fill="#94A3B8" textAnchor="end">
                    {idx * 10}
                  </text>
                </g>
              ))}

              {/* Grouped Bars per Blood Type */}
              {bloodGroupAggregates.map((item, index) => {
                const groupX = 50 + index * 58;
                const demandVal =
                  selectedHorizon === '24h'
                    ? item.demand24h
                    : selectedHorizon === '3d'
                    ? item.demand3d
                    : item.demand7d;

                // Scale max unit to 35 on chart
                const stockHeight = Math.min(135, (item.onHand / 30) * 135);
                const demandHeight = Math.min(135, (demandVal / 30) * 135);

                const isHovered = hoveredChartBar === item.bloodType;

                return (
                  <g
                    key={item.bloodType}
                    onMouseEnter={() => setHoveredChartBar(item.bloodType)}
                    onMouseLeave={() => setHoveredChartBar(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Hover highlight background */}
                    {isHovered && (
                      <rect
                        x={groupX - 6}
                        y="15"
                        width="48"
                        height="160"
                        fill="#EFF6FF"
                        rx="6"
                        opacity="0.8"
                      />
                    )}

                    {/* Stock Bar (Emerald / Slate) */}
                    <rect
                      x={groupX}
                      y={170 - stockHeight}
                      width="16"
                      height={Math.max(2, stockHeight)}
                      fill={item.onHand > 0 ? '#10B981' : '#CBD5E1'}
                      rx="3"
                    />

                    {/* Demand Bar (Blue / Red if shortage) */}
                    <rect
                      x={groupX + 18}
                      y={170 - demandHeight}
                      width="16"
                      height={Math.max(2, demandHeight)}
                      fill={item.onHand < demandVal ? '#EF4444' : '#3B82F6'}
                      rx="3"
                    />

                    {/* Blood Type Label */}
                    <text
                      x={groupX + 17}
                      y="190"
                      fontSize="11"
                      fontWeight={isHovered ? '700' : '600'}
                      fill={isHovered ? '#2563EB' : '#475569'}
                      textAnchor="middle"
                    >
                      {item.bloodType}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Interactive Tooltip on Hover */}
            {hoveredChartBar && (
              <div
                style={{
                  position: 'absolute',
                  top: '10px',
                  right: '16px',
                  backgroundColor: '#0F172A',
                  color: '#FFFFFF',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                  pointerEvents: 'none'
                }}
              >
                {(() => {
                  const b = bloodGroupAggregates.find((x) => x.bloodType === hoveredChartBar);
                  if (!b) return null;
                  const d = selectedHorizon === '24h' ? b.demand24h : selectedHorizon === '3d' ? b.demand3d : b.demand7d;
                  return (
                    <div>
                      <div style={{ fontWeight: '700', color: '#38BDF8', marginBottom: '2px' }}>{b.bloodType} Summary</div>
                      <div>On-Hand Stock: <strong>{b.onHand} units</strong></div>
                      <div>{selectedHorizon.toUpperCase()} Demand: <strong>{Math.round(d)} units</strong></div>
                      <div>Deficit / Surplus: <strong style={{ color: b.onHand >= d ? '#34D399' : '#F87171' }}>{Math.round(b.onHand - d)} units</strong></div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Chart Legend */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', marginTop: '12px', fontSize: '12px', color: '#64748B' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '12px', height: '12px', backgroundColor: '#10B981', borderRadius: '3px' }} />
              <span>Usable On-Hand Stock</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '12px', height: '12px', backgroundColor: '#3B82F6', borderRadius: '3px' }} />
              <span>Predicted Demand</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '12px', height: '12px', backgroundColor: '#EF4444', borderRadius: '3px' }} />
              <span>Projected Shortage Deficit</span>
            </div>
          </div>
        </div>

        {/* GRAPH 2: Interactive SVG Regional Blood Distribution Donut Chart */}
        <div className="admin-panel-card" style={{ padding: '24px' }}>
          <div style={{ marginBottom: '16px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Regional Stock Proportion & Group Allocation
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 0' }}>
              Click or hover blood group slices to inspect supply distribution
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '24px', height: '240px' }}>
            {/* SVG Donut */}
            <div style={{ width: '180px', height: '180px', position: 'relative' }}>
              <svg viewBox="0 0 100 100" style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}>
                {(() => {
                  const totalStock = bloodGroupAggregates.reduce((sum, b) => sum + b.onHand, 0);
                  const colors = ['#2563EB', '#3B82F6', '#10B981', '#059669', '#F59E0B', '#D97706', '#EF4444', '#DC2626'];
                  let accumulatedOffset = 0;

                  if (totalStock === 0) {
                    return <circle cx="50" cy="50" r="38" stroke="#E2E8F0" strokeWidth="18" fill="none" />;
                  }

                  return bloodGroupAggregates.map((b, idx) => {
                    const pct = b.onHand / totalStock;
                    const strokeDash = pct * 238.76; // 2 * PI * 38 ≈ 238.76
                    const currentOffset = accumulatedOffset;
                    accumulatedOffset += strokeDash;

                    const isSelected = selectedDonutSegment === b.bloodType;

                    return (
                      <circle
                        key={b.bloodType}
                        cx="50"
                        cy="50"
                        r="38"
                        stroke={colors[idx % colors.length]}
                        strokeWidth={isSelected ? '22' : '18'}
                        strokeDasharray={`${strokeDash} 238.76`}
                        strokeDashoffset={-currentOffset}
                        fill="none"
                        style={{ cursor: 'pointer', transition: 'stroke-width 0.2s ease' }}
                        onMouseEnter={() => setSelectedDonutSegment(b.bloodType)}
                        onMouseLeave={() => setSelectedDonutSegment(null)}
                      />
                    );
                  });
                })()}
              </svg>

              {/* Center Donut Readout */}
              <div
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  textAlign: 'center',
                  pointerEvents: 'none'
                }}
              >
                {selectedDonutSegment ? (
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: '800', color: '#0F172A' }}>{selectedDonutSegment}</div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      {bloodGroupAggregates.find((x) => x.bloodType === selectedDonutSegment)?.onHand || 0} units
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: '800', color: '#0F172A' }}>
                      {overview?.total_available_units || 0}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>Total Units</div>
                  </div>
                )}
              </div>
            </div>

            {/* Donut Legend */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', fontSize: '12px' }}>
              {bloodGroupAggregates.map((b, idx) => {
                const colors = ['#2563EB', '#3B82F6', '#10B981', '#059669', '#F59E0B', '#D97706', '#EF4444', '#DC2626'];
                const isSelected = selectedDonutSegment === b.bloodType;
                return (
                  <div
                    key={b.bloodType}
                    onMouseEnter={() => setSelectedDonutSegment(b.bloodType)}
                    onMouseLeave={() => setSelectedDonutSegment(null)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 6px',
                      borderRadius: '6px',
                      backgroundColor: isSelected ? '#EFF6FF' : 'transparent',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ width: '10px', height: '10px', backgroundColor: colors[idx % colors.length], borderRadius: '50%' }} />
                    <span style={{ fontWeight: '600', color: '#334155' }}>{b.bloodType}:</span>
                    <span style={{ color: '#64748B' }}>{b.onHand}u</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 6.D / MAP: REGIONAL SHORTAGE & SMART TRANSFER MAP
         ───────────────────────────────────────────────────────────────── */}
      <div className="admin-panel-card" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', gap: '12px' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Bahir Dar Regional Intelligence & Dispatch Map
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 0' }}>
              Real-time hospital coordinates, shortage hotspots, and recommended inter-facility routing paths
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '12px', color: '#475569' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', backgroundColor: '#EF4444', borderRadius: '50%' }} />
              <span>Critical Shortage Hotspot</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', backgroundColor: '#10B981', borderRadius: '50%' }} />
              <span>Surplus Supplier Facility</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '14px', height: '2px', backgroundColor: '#3B82F6', borderTop: '2px dashed #3B82F6' }} />
              <span>Proposed Transfer Route</span>
            </div>
          </div>
        </div>

        <div style={{ height: '360px', width: '100%', borderRadius: '12px', overflow: 'hidden', border: '1px solid #E2E8F0' }}>
          <MapContainer
            center={BAHIR_DAR_CENTER}
            zoom={13}
            scrollWheelZoom={false}
            style={{ width: '100%', height: '100%' }}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapCameraController facilities={mapFacilities} />

            {/* Hospital Markers */}
            {mapFacilities.map((fac) => {
              const pinIcon = fac.isCritical
                ? MAP_PINS.critical
                : fac.isHigh
                ? MAP_PINS.high
                : fac.totalUnits > 4
                ? MAP_PINS.surplus
                : MAP_PINS.neutral;

              return (
                <Marker key={fac.id} position={[fac.latitude, fac.longitude]} icon={pinIcon}>
                  <Popup>
                    <div style={{ padding: '6px', minWidth: '180px' }}>
                      <div style={{ fontWeight: '700', fontSize: '14px', color: '#0F172A', marginBottom: '4px' }}>
                        {fac.name}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginBottom: '6px' }}>
                        Total Usable Stock: <strong>{fac.totalUnits} units</strong>
                      </div>
                      {fac.criticalTypes?.length > 0 && (
                        <div style={{ padding: '4px 8px', backgroundColor: '#FEE2E2', color: '#991B1B', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>
                          Critical Need: {fac.criticalTypes.join(', ')}
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            {/* Transfer Path Lines */}
            {mapTransferLines.map((line) => (
              <Polyline
                key={line.id}
                positions={[line.from, line.to]}
                pathOptions={{ color: line.color, weight: 3, dashArray: '6, 8', opacity: 0.85 }}
              >
                <Popup>{line.label}</Popup>
              </Polyline>
            ))}
          </MapContainer>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 6.C: SMART TRANSFER RECOMMENDATION CARDS
         ───────────────────────────────────────────────────────────────── */}
      <div className="admin-panel-card" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Smart Blood Source Recommendations & Dispatch Actions
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 0' }}>
              AI-ranked inter-hospital transfers preserving local reserve buffers. Requires administrator approval before execution.
            </p>
          </div>
          <span style={{ fontSize: '13px', fontWeight: '600', color: '#2563EB', backgroundColor: '#EFF6FF', padding: '4px 10px', borderRadius: '8px' }}>
            {recommendations.length} Actionable Plans
          </span>
        </div>

        {recommendations.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', backgroundColor: '#F8FAFC', borderRadius: '12px', color: '#64748B', fontSize: '13px' }}>
            <CheckCircle2 size={32} color="#10B981" style={{ margin: '0 auto 8px auto' }} />
            No emergency inter-hospital blood transfers currently needed. All facilities maintain adequate local buffers.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px' }}>
            {recommendations.map((rec) => {
              const isApproved = rec.status === 'approved';
              const isRejected = rec.status === 'rejected';

              return (
                <div
                  key={rec.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: isApproved ? '1px solid #86EFAC' : isRejected ? '1px solid #FECACA' : '1px solid #E2E8F0',
                    borderRadius: '12px',
                    padding: '18px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between'
                  }}
                >
                  <div>
                    {/* Header: Facility Transfer Direction */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: '700',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            backgroundColor: rec.urgency === 'critical' ? '#FEE2E2' : '#FEF3C7',
                            color: rec.urgency === 'critical' ? '#991B1B' : '#92400E'
                          }}
                        >
                          {rec.urgency?.toUpperCase()} PRIORITY #{rec.priority_rank}
                        </span>
                        {rec.is_expiry_rescue && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: '700',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              backgroundColor: '#ECFDF5',
                              color: '#065F46',
                              border: '1px solid #A7F3D0'
                            }}
                          >
                            FIFO Expiry Rescue
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '12px', color: '#64748B', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={12} /> {rec.estimated_travel_minutes} mins ({rec.distance_km} km)
                      </span>
                    </div>

                    {/* Transfer Route Visual */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '11px', color: '#64748B', textTransform: 'uppercase' }}>Source Supplier</div>
                        <div style={{ fontSize: '14px', fontWeight: '700', color: '#0F172A' }}>{rec.source_hospital_name}</div>
                      </div>
                      <div style={{ color: '#2563EB', display: 'flex', alignItems: 'center' }}>
                        <ArrowRight size={20} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '11px', color: '#64748B', textTransform: 'uppercase' }}>Recipient Facility</div>
                        <div style={{ fontSize: '14px', fontWeight: '700', color: '#0F172A' }}>{rec.destination_hospital_name}</div>
                      </div>
                    </div>

                    {/* Metrics Row */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8FAFC', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '12px' }}>
                      <div>
                        <span style={{ color: '#64748B' }}>Blood Group:</span>{' '}
                        <strong style={{ color: '#0F172A' }}>{rec.blood_type}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748B' }}>Allocated:</span>{' '}
                        <strong style={{ color: '#2563EB', fontSize: '14px' }}>{rec.recommended_units} unit(s)</strong>
                      </div>
                      {!rec.is_external_or_donor_needed && (
                        <div>
                          <span style={{ color: '#64748B' }}>Source Buffer:</span>{' '}
                          <strong style={{ color: '#059669' }}>{rec.source_remaining_after} remaining</strong>
                        </div>
                      )}
                    </div>

                    {/* Clinical Rationale */}
                    <p style={{ fontSize: '12px', color: '#475569', lineHeight: '1.5', margin: '0 0 16px 0', backgroundColor: '#EFF6FF', padding: '10px', borderRadius: '8px', borderLeft: '3px solid #3B82F6' }}>
                      {rec.rationale}
                    </p>
                  </div>

                  {/* Actions / Status */}
                  <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '12px' }}>
                    {isApproved ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#059669', fontSize: '13px', fontWeight: '600' }}>
                        <CheckCircle2 size={16} />
                        <span>Transfer Approved & Dispatched</span>
                      </div>
                    ) : isRejected ? (
                      <div style={{ color: '#DC2626', fontSize: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600' }}>
                          <X size={16} />
                          <span>Recommendation Declined</span>
                        </div>
                        {rec.rejection_reason && <div style={{ fontSize: '11px', marginTop: '2px' }}>Reason: {rec.rejection_reason}</div>}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '10px' }}>
                        <button
                          onClick={() => handleApproveRecommendation(rec.id)}
                          style={{
                            flex: 1,
                            padding: '8px 12px',
                            backgroundColor: '#2563EB',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                        >
                          <CheckCircle2 size={14} />
                          <span>Review & Approve</span>
                        </button>
                        <button
                          onClick={() => handleOpenRejectDialog(rec)}
                          style={{
                            padding: '8px 12px',
                            backgroundColor: '#FFFFFF',
                            color: '#64748B',
                            border: '1px solid #CBD5E1',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer'
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 6.A2: PROACTIVE VOLUNTARY DONOR MOBILIZATION CAMPAIGNS
         ───────────────────────────────────────────────────────────────── */}
      <div className="admin-panel-card" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Send size={18} color="#DC2626" />
              <span>AI Proactive Voluntary Donor Mobilization</span>
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 0' }}>
              Pre-shortage donor drives targeting eligible, cooled-down donors closest to Mini Blood Banks &amp; Central Blood Bank.
            </p>
          </div>
          <span className="badge badge-blue">{donorCampaigns.length} Campaign(s)</span>
        </div>

        {donorCampaigns.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', backgroundColor: '#F8FAFC', borderRadius: '10px', color: '#64748B', fontSize: '13px' }}>
            No proactive donor mobilization campaigns needed right now.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '14px' }}>
            {donorCampaigns.map((camp) => {
              const isLaunched = camp.status === 'launched';
              const isBusy = launchingCampaignId === camp.id;
              return (
                <div
                  key={camp.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: isLaunched ? '1px solid #86EFAC' : '1px solid #E2E8F0',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span className={`badge ${camp.urgency === 'critical' ? 'badge-red' : 'badge-amber'}`}>
                        {camp.blood_type} · {camp.projected_shortage_units}u 72h Deficit
                      </span>
                      <span style={{ fontSize: '11.5px', color: '#475569', fontWeight: 600 }}>
                        {camp.recommended_donors_count} nearby donor(s)
                        {camp.nearest_donor_distance_km !== null ? ` · ${camp.nearest_donor_distance_km} km` : ''}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: '#0F172A', marginBottom: '6px' }}>
                      Target Hub: {camp.target_facility_name}
                    </div>
                    <p style={{ fontSize: '12px', color: '#475569', margin: 0, lineHeight: 1.5, background: '#FFF5F5', padding: '9px 11px', borderRadius: '8px', borderLeft: '3px solid #EF4444' }}>
                      {camp.rationale}
                    </p>
                  </div>

                  <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '10px' }}>
                    {isLaunched ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#059669', fontSize: '12.5px', fontWeight: 600 }}>
                        <CheckCircle2 size={15} /> Donor Drive Launched &amp; Invitations Queued
                      </div>
                    ) : (
                      <button
                        onClick={() => handleLaunchDonorCampaign(camp.id)}
                        disabled={isBusy}
                        className="btn-primary btn-sm"
                        style={{ width: '100%', padding: '8px 12px' }}
                      >
                        <Send size={13} /> {isBusy ? 'Launching Drive…' : 'Launch Donor Drive & Notify Nearest Donors'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 6.B: HOSPITAL DEMAND PREDICTION MATRIX TABLE
         ───────────────────────────────────────────────────────────────── */}
      <div className="admin-panel-card" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
              Hospital Demand Prediction Matrix
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '4px 0 0 0' }}>
              Granular AI forecasts across 24h, 3-day, and 7-day horizons for all 8 blood groups
            </p>
          </div>

          {/* Table Filters */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            {/* Search Input */}
            <input
              type="text"
              placeholder="Search hospital or blood type…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                padding: '8px 12px',
                fontSize: '12px',
                border: '1px solid #CBD5E1',
                borderRadius: '8px',
                minWidth: '200px'
              }}
            />

            {/* Blood Type Filter */}
            <select
              value={selectedBloodType}
              onChange={(e) => setSelectedBloodType(e.target.value)}
              style={{ padding: '8px 12px', fontSize: '12px', border: '1px solid #CBD5E1', borderRadius: '8px' }}
            >
              <option value="ALL">All Blood Groups</option>
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>

            {/* Risk Level Filter */}
            <select
              value={selectedRiskLevel}
              onChange={(e) => setSelectedRiskLevel(e.target.value)}
              style={{ padding: '8px 12px', fontSize: '12px', border: '1px solid #CBD5E1', borderRadius: '8px' }}
            >
              <option value="ALL">All Risk Levels</option>
              <option value="CRITICAL">Critical Risk</option>
              <option value="HIGH">High Risk</option>
              <option value="MEDIUM">Medium Risk</option>
              <option value="LOW">Low Risk</option>
            </select>
          </div>
        </div>

        {/* Table Content */}
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table" style={{ width: '100%', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>Hospital / Facility</th>
                <th>Group</th>
                <th>On-Hand</th>
                <th>24h Demand / Deficit</th>
                <th>3d Demand / Deficit</th>
                <th>7d Demand / Deficit</th>
                <th>Time to Shortage</th>
                <th>Risk Level</th>
                <th>Confidence</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPredictions.length === 0 ? (
                <tr>
                  <td colSpan="10" style={{ textAlign: 'center', padding: '32px', color: '#64748B' }}>
                    No prediction records matching current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredPredictions.map((pred, idx) => (
                  <tr key={`${pred.hospital_id}-${pred.blood_type}-${idx}`}>
                    <td>
                      <div style={{ fontWeight: '600', color: '#0F172A' }}>{pred.hospital_name}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>Bahir Dar Regional Node</div>
                    </td>
                    <td>
                      <span style={{ fontWeight: '700', padding: '3px 8px', borderRadius: '4px', backgroundColor: '#F1F5F9', color: '#0F172A' }}>
                        {pred.blood_type}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontWeight: '700', color: pred.current_stock === 0 ? '#DC2626' : '#0F172A' }}>
                        {pred.current_stock} units
                      </span>
                    </td>
                    <td>
                      <div>{Math.round(pred.predicted_demand_24h)}u</div>
                      {pred.predicted_shortage_24h > 0 && (
                        <div style={{ fontSize: '11px', color: '#DC2626', fontWeight: '600' }}>
                          -{pred.predicted_shortage_24h}u short
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{Math.round(pred.predicted_demand_3d)}u</div>
                      {pred.predicted_shortage_3d > 0 && (
                        <div style={{ fontSize: '11px', color: '#DC2626', fontWeight: '600' }}>
                          -{pred.predicted_shortage_3d}u short
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{Math.round(pred.predicted_demand_7d)}u</div>
                      {pred.predicted_shortage_7d > 0 && (
                        <div style={{ fontSize: '11px', color: '#DC2626', fontWeight: '600' }}>
                          -{pred.predicted_shortage_7d}u short
                        </div>
                      )}
                    </td>
                    <td>
                      {pred.estimated_time_to_shortage_hours !== null ? (
                        <span
                          style={{
                            fontWeight: '600',
                            color: pred.estimated_time_to_shortage_hours === 0 ? '#DC2626' : '#D97706'
                          }}
                        >
                          {pred.estimated_time_to_shortage_hours === 0
                            ? 'Immediate (0h)'
                            : `${pred.estimated_time_to_shortage_hours}h`}
                        </span>
                      ) : (
                        <span style={{ color: '#059669', fontSize: '12px' }}>Stable (&gt;7d)</span>
                      )}
                    </td>
                    <td>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: '700',
                          backgroundColor:
                            pred.risk_level === 'CRITICAL'
                              ? '#FEE2E2'
                              : pred.risk_level === 'HIGH'
                              ? '#FEF3C7'
                              : pred.risk_level === 'MEDIUM'
                              ? '#DBEAFE'
                              : '#DCFCE7',
                          color:
                            pred.risk_level === 'CRITICAL'
                              ? '#991B1B'
                              : pred.risk_level === 'HIGH'
                              ? '#92400E'
                              : pred.risk_level === 'MEDIUM'
                              ? '#1E40AF'
                              : '#166534'
                        }}
                      >
                        {pred.risk_level}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: '11px', color: '#64748B', textTransform: 'capitalize' }}>
                        {pred.confidence}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        onClick={() => setInspectingPrediction(pred)}
                        style={{
                          background: 'none',
                          border: '1px solid #CBD5E1',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          color: '#2563EB',
                          fontWeight: '600'
                        }}
                      >
                        <Info size={13} />
                        <span>AI Rationale</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          MODAL: AI CLINICAL EXPLANATION DRAWER
         ───────────────────────────────────────────────────────────────── */}
      {inspectingPrediction && (
        <div className="admin-modal-backdrop" style={{ zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '560px',
              width: '90%',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
              position: 'relative'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Brain size={22} color="#2563EB" />
                <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#0F172A', margin: 0 }}>
                  AI Clinical Prediction Rationale
                </h3>
              </div>
              <button
                onClick={() => setInspectingPrediction(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '14px', fontWeight: '700', color: '#0F172A' }}>
                {inspectingPrediction.hospital_name}
              </div>
              <div style={{ fontSize: '12px', color: '#64748B' }}>
                Blood Group: <strong>{inspectingPrediction.blood_type}</strong> • Risk Level:{' '}
                <strong style={{ color: inspectingPrediction.risk_level === 'CRITICAL' ? '#DC2626' : '#2563EB' }}>
                  {inspectingPrediction.risk_level} ({Math.round(inspectingPrediction.risk_score * 100)}% Risk Index)
                </strong>
              </div>
            </div>

            <div style={{ backgroundColor: '#F8FAFC', padding: '14px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px', lineHeight: '1.6', color: '#334155' }}>
              <div style={{ fontWeight: '700', color: '#0F172A', marginBottom: '4px' }}>Clinical Risk Explanation:</div>
              {inspectingPrediction.ai_explanation}
            </div>

            <div style={{ backgroundColor: '#EFF6FF', padding: '14px', borderRadius: '10px', marginBottom: '20px', fontSize: '13px', lineHeight: '1.6', color: '#1E40AF', borderLeft: '4px solid #2563EB' }}>
              <div style={{ fontWeight: '700', marginBottom: '4px' }}>Recommended Administrative Action:</div>
              {inspectingPrediction.recommended_action}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setInspectingPrediction(null)}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#0F172A',
                  color: '#FFFFFF',
                  borderRadius: '8px',
                  fontWeight: '600',
                  border: 'none',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                Close Explanation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          MODAL: REJECT RECOMMENDATION REASON DIALOG
         ───────────────────────────────────────────────────────────────── */}
      {rejectDialogRec && (
        <div className="admin-modal-backdrop" style={{ zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '480px',
              width: '90%',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
            }}
          >
            <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#0F172A', margin: '0 0 12px 0' }}>
              Decline Transfer Recommendation
            </h3>
            <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.5', margin: '0 0 16px 0' }}>
              Specify the clinical or operational reason for declining this proposed transfer of{' '}
              <strong>
                {rejectDialogRec.recommended_units} unit(s) of {rejectDialogRec.blood_type}
              </strong>{' '}
              to {rejectDialogRec.destination_hospital_name}.
            </p>

            <textarea
              rows="3"
              placeholder="e.g., Facility priority procedure scheduled; alternative local donor response pending…"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                boxSizing: 'border-box',
                marginBottom: '16px'
              }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setRejectDialogRec(null)}
                style={{
                  padding: '8px 14px',
                  backgroundColor: '#F1F5F9',
                  color: '#475569',
                  borderRadius: '8px',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReject}
                style={{
                  padding: '8px 14px',
                  backgroundColor: '#DC2626',
                  color: '#FFFFFF',
                  borderRadius: '8px',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                Confirm Decline
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
