import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Sparkles,
  RefreshCw,
  Info,
  Calendar,
  Layers,
  ArrowRight,
  Plus
} from 'lucide-react';
import { api } from '../../lib/api.js';

export default function DemandPredictionPanel({ hospitalId, hospitalName, onCreateAlert }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [componentFilter, setComponentFilter] = useState('all');

  const fetchPrediction = useCallback(async (isRefresh = false) => {
    if (!hospitalId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const query = new URLSearchParams({ days: String(days), hospitalId });
      const result = await api.get(`/api/ai/demand-prediction?${query.toString()}`);
      setData(result);
      if (result.group_forecasts && result.group_forecasts.length > 0 && !selectedGroup) {
        // Default select first critical or high group, or first item
        const priority = result.group_forecasts.find(
          (g) => g.shortage_risk.risk_level === 'CRITICAL' || g.shortage_risk.risk_level === 'HIGH'
        ) || result.group_forecasts[0];
        setSelectedGroup(priority);
      }
    } catch (err) {
      setError(err.message || 'Unable to load blood demand prediction.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [hospitalId, days, selectedGroup]);

  useEffect(() => {
    fetchPrediction();
  }, [fetchPrediction]);

  if (loading) {
    return (
      <div className="demand-prediction-loading">
        <RefreshCw className="animate-spin" size={28} />
        <p>Analyzing historical emergency dispatches & calculating {days}-day demand forecast…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="donor-error" role="alert">
        <AlertTriangle size={20} />
        <div>
          <strong>Demand Prediction Unavailable</strong>
          <p>{error}</p>
        </div>
        <button className="donor-secondary" onClick={() => fetchPrediction()}>
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const forecasts = data.group_forecasts || [];
  const filteredForecasts = componentFilter === 'all'
    ? forecasts
    : forecasts.filter((f) => f.blood_component === componentFilter);

  const riskBadgeClass = {
    CRITICAL: 'risk-badge-critical',
    HIGH: 'risk-badge-high',
    MEDIUM: 'risk-badge-medium',
    LOW: 'risk-badge-low'
  }[data.overall_shortage_risk] || 'risk-badge-low';

  return (
    <div className="demand-prediction-container">
      {/* Top Header & Forecast Period Toggle */}
      <div className="demand-prediction-header">
        <div>
          <div className="demand-title-row">
            <span className="demand-ai-pill">
              <Sparkles size={14} /> AI Decision Support
            </span>
            <span className={`demand-risk-badge ${riskBadgeClass}`}>
              {data.overall_shortage_risk} SHORTAGE RISK
            </span>
          </div>
          <h2>Blood Demand Forecast & Shortage Risk</h2>
          <p>
            Chronologically validated forecast for <strong>{hospitalName}</strong> based on emergency requests and real-time inventory.
          </p>
        </div>

        <div className="demand-header-controls">
          <div className="demand-period-toggle" role="group" aria-label="Forecast horizon">
            <button
              className={days === 7 ? 'active' : ''}
              onClick={() => setDays(7)}
              disabled={refreshing}
            >
              <Calendar size={14} /> 7 Days
            </button>
            <button
              className={days === 14 ? 'active' : ''}
              onClick={() => setDays(14)}
              disabled={refreshing}
            >
              <Calendar size={14} /> 14 Days
            </button>
          </div>

          <button
            className="donor-secondary demand-refresh-btn"
            onClick={() => fetchPrediction(true)}
            disabled={refreshing}
            title="Refresh forecast"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Updating…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Advisory Banner */}
      <div className="demand-advisory-banner" role="note">
        <Info size={16} />
        <span>{data.advisory_disclaimer}</span>
      </div>

      {/* KPI Overview Cards */}
      <div className="demand-kpi-grid">
        <div className="demand-kpi-card">
          <div className="demand-kpi-label">
            <TrendingUp size={16} /> 7-Day Predicted Demand
          </div>
          <div className="demand-kpi-val">
            <strong>{data.seven_day_total_predicted_demand}</strong>
            <span>units</span>
          </div>
          <small>Estimated hospital emergency need over 7 days</small>
        </div>

        <div className="demand-kpi-card">
          <div className="demand-kpi-label">
            <TrendingUp size={16} /> 14-Day Predicted Demand
          </div>
          <div className="demand-kpi-val">
            <strong>{data.fourteen_day_total_predicted_demand}</strong>
            <span>units</span>
          </div>
          <small>Extended two-week operational projection</small>
        </div>

        <div className="demand-kpi-card">
          <div className="demand-kpi-label">
            <ShieldAlert size={16} /> Overall Shortage Index
          </div>
          <div className="demand-kpi-val">
            <strong className={`risk-text-${data.overall_shortage_risk.toLowerCase()}`}>
              {Math.round(data.overall_risk_score * 100)}%
            </strong>
            <span className="risk-level-tag">{data.overall_shortage_risk}</span>
          </div>
          <small>Peak shortage vulnerability across all groups</small>
        </div>

        <div className="demand-kpi-card">
          <div className="demand-kpi-label">
            <Layers size={16} /> Data Sufficiency & Engine
          </div>
          <div className="demand-kpi-val">
            <strong style={{ fontSize: '18px' }}>
              {data.data_sufficiency === 'sufficient' ? 'Sufficient Data' : 'Sparse Data'}
            </strong>
          </div>
          <small>
            {data.data_sufficiency === 'sufficient'
              ? 'Chronological ML validation active'
              : 'Conservative baseline historical rate'}
          </small>
        </div>
      </div>

      {/* Global Recommendations Callout */}
      {data.global_recommendations && data.global_recommendations.length > 0 && (
        <div className="demand-global-recommendations">
          <h4>
            <AlertTriangle size={17} /> Operational Advisory Recommendations
          </h4>
          <ul>
            {data.global_recommendations.map((rec, idx) => (
              <li key={idx}>{rec}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Filter by component if multiple exist */}
      <div className="demand-filter-row">
        <span>Filter Component:</span>
        {['all', 'whole_blood', 'red_blood_cells', 'platelets', 'plasma'].map((comp) => (
          <button
            key={comp}
            className={`demand-filter-pill ${componentFilter === comp ? 'active' : ''}`}
            onClick={() => setComponentFilter(comp)}
          >
            {comp === 'all' ? 'All Components' : comp.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {/* Main Breakdown: Table / Grid and Detail Inspector */}
      <div className="demand-breakdown-layout">
        <div className="demand-forecast-table-panel">
          <h3>Blood Group Forecast Breakdown ({days}-Day Horizon)</h3>
          <div className="demand-table-wrapper">
            <table className="demand-table">
              <thead>
                <tr>
                  <th>Blood Group</th>
                  <th>Component</th>
                  <th>Forecast</th>
                  <th>Usable Stock</th>
                  <th>Net Pipeline</th>
                  <th>Risk Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredForecasts.map((forecast) => {
                  const isSelected =
                    selectedGroup?.blood_type === forecast.blood_type &&
                    selectedGroup?.blood_component === forecast.blood_component;
                  const riskLevel = forecast.shortage_risk.risk_level;

                  return (
                    <tr
                      key={`${forecast.blood_type}-${forecast.blood_component}`}
                      className={`demand-row ${isSelected ? 'is-selected' : ''} demand-risk-row-${riskLevel.toLowerCase()}`}
                      onClick={() => setSelectedGroup(forecast)}
                    >
                      <td>
                        <strong className="personal-blood-type">{forecast.blood_type}</strong>
                      </td>
                      <td className="demand-comp-name">
                        {forecast.blood_component.replace(/_/g, ' ')}
                      </td>
                      <td>
                        <strong>{forecast.predicted_demand}</strong>{' '}
                        <small className="demand-uncertainty-pill">
                          [{forecast.uncertainty.lower} – {forecast.uncertainty.upper}]
                        </small>
                      </td>
                      <td>{forecast.shortage_risk.usable_inventory}</td>
                      <td>{forecast.shortage_risk.net_available}</td>
                      <td>
                        <span className={`demand-pill-status pill-${riskLevel.toLowerCase()}`}>
                          {riskLevel}
                        </span>
                      </td>
                      <td>
                        {riskLevel === 'CRITICAL' || riskLevel === 'HIGH' ? (
                          <button
                            className="hospital-blue-button demand-quick-dispatch"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCreateAlert?.(forecast.blood_type);
                            }}
                          >
                            <Plus size={13} /> Dispatch
                          </button>
                        ) : (
                          <span className="demand-view-link">
                            Inspect <ArrowRight size={13} />
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Group Detailed Inspector */}
        {selectedGroup && (
          <div className="demand-detail-inspector">
            <div className="demand-inspector-header">
              <span className="personal-blood-type large">{selectedGroup.blood_type}</span>
              <div>
                <h4>
                  {selectedGroup.blood_type} {selectedGroup.blood_component.replace(/_/g, ' ').toUpperCase()}
                </h4>
                <p>{selectedGroup.shortage_risk.status_label}</p>
              </div>
            </div>

            <div className="demand-inspector-metrics">
              <div className="inspector-stat">
                <span>{days}-Day Predicted Demand</span>
                <strong>{selectedGroup.predicted_demand} units</strong>
              </div>
              <div className="inspector-stat">
                <span>95% Confidence Interval</span>
                <strong>
                  {selectedGroup.uncertainty.lower} – {selectedGroup.uncertainty.upper} units
                </strong>
              </div>
              <div className="inspector-stat">
                <span>Standard Error</span>
                <strong>±{selectedGroup.uncertainty.standard_error}</strong>
              </div>
              <div className="inspector-stat">
                <span>Usable On-Hand</span>
                <strong>{selectedGroup.shortage_risk.usable_inventory} units</strong>
              </div>
              <div className="inspector-stat">
                <span>Expected Incoming</span>
                <strong>+{selectedGroup.shortage_risk.expected_incoming} units</strong>
              </div>
              <div className="inspector-stat">
                <span>Committed Reservations</span>
                <strong>-{selectedGroup.shortage_risk.stock_reservations} units</strong>
              </div>
              <div className="inspector-stat highlight">
                <span>Projected Deficit / Shortage</span>
                <strong className={selectedGroup.shortage_risk.projected_shortage > 0 ? 'deficit-text' : 'safe-text'}>
                  {selectedGroup.shortage_risk.projected_shortage} units
                </strong>
              </div>
            </div>

            {/* Model & Validation Transparency */}
            <div className="demand-inspector-model">
              <div className="model-header">
                <Sparkles size={14} /> Forecasting Model Information
              </div>
              <p>
                <strong>Active Model:</strong> {selectedGroup.model_info.model_type.replace(/_/g, ' ')}
              </p>
              <p>
                <strong>Data Status:</strong> {selectedGroup.data_sufficiency === 'sufficient' ? 'Sufficient historical depth' : 'Insufficient historical records'}
              </p>
              {selectedGroup.sufficiency_reason && (
                <p className="sufficiency-note">{selectedGroup.sufficiency_reason}</p>
              )}
              {selectedGroup.model_info.chronological_validation?.machine_learning && (
                <div className="validation-stats">
                  <span>
                    ML Holdout MAE: {selectedGroup.model_info.chronological_validation.machine_learning.mae}
                  </span>
                  <span>
                    Baseline MAE: {selectedGroup.model_info.chronological_validation.baseline.mae}
                  </span>
                </div>
              )}
            </div>

            {/* Contextual Advisory Guidance */}
            <div className="demand-inspector-actions">
              <h5>Recommended Actions</h5>
              <ul>
                {selectedGroup.recommended_actions.map((act, i) => (
                  <li key={i}>{act}</li>
                ))}
              </ul>
            </div>

            {(selectedGroup.shortage_risk.risk_level === 'CRITICAL' ||
              selectedGroup.shortage_risk.risk_level === 'HIGH') && (
              <button
                className="hospital-blue-button demand-dispatch-full"
                onClick={() => onCreateAlert?.(selectedGroup.blood_type)}
              >
                <Plus size={16} /> Broadcast Emergency Dispatch for {selectedGroup.blood_type}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
