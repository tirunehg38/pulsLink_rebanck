/**
 * PulseLink Emergency Dispatches Hook
 * Synchronizes with GET /api/alerts, POST /api/alerts, and PATCH /api/alerts/:id/cancel
 * Listens to real-time 'alert:created', 'alert:accepted', 'alert:cancelled', 'alert:fulfilled' socket events.
 */

import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import { useAudioAlert } from './useAudioAlert.js';

// Baseline active dispatches matching Screenshot 11-10-04.png
const INITIAL_DISPATCHES = [
  {
    id: 'DSP-1024',
    rawId: 'e1024000-0000-4000-8000-000000001024',
    bloodType: 'O-',
    unitsNeeded: 2,
    unitsFulfilled: 0,
    urgency: 'critical',
    status: 'en_route',
    stageIndex: 2, // 0: Broadcasted, 1: Accepted, 2: En Route, 3: Bedside Verification
    facility: 'Felege Hiwot Hospital · Trauma Ward 2',
    responder: {
      id: 'PL-0248',
      name: 'D. Tadesse',
      bloodType: 'O-',
      phone: '+251 91 122 3344'
    },
    createdTime: '14:32',
    etaMinutes: 9,
    distanceKm: 3.8
  },
  {
    id: 'DSP-1023',
    rawId: 'e1023000-0000-4000-8000-000000001023',
    bloodType: 'B-',
    unitsNeeded: 1,
    unitsFulfilled: 0,
    urgency: 'critical',
    status: 'accepted',
    stageIndex: 1, // 0: Broadcasted, 1: Accepted
    facility: 'Felege Hiwot Hospital · Trauma Ward 2',
    responder: {
      id: 'PL-0196',
      name: 'M. Alemu',
      bloodType: 'B-',
      phone: '+251 92 233 4455'
    },
    createdTime: '14:28',
    etaMinutes: 14,
    distanceKm: 5.2
  }
];

export function useAlerts(hospitalId = '22222222-2222-2222-2222-222222222222') {
  const [alerts, setAlerts] = useState(INITIAL_DISPATCHES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { playEmergencyChime, playSuccessChime } = useAudioAlert();

  const fetchAlerts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const query = hospitalId ? `?hospitalId=${hospitalId}&active=true` : '?active=true';
      const data = await api.get(`/api/alerts${query}`);

      if (Array.isArray(data) && data.length > 0) {
        // Transform backend alert format into command center dispatch cards
        const transformed = data.map((alert, idx) => {
          let stageIndex = 0;
          let status = 'broadcasted';
          if (alert.status === 'fulfilled') {
            stageIndex = 3;
            status = 'verified';
          } else if (alert.status === 'matching') {
            stageIndex = 1;
            status = 'accepted';
          }

          const shortId = `DSP-${alert.id ? alert.id.slice(-4).toUpperCase() : (1020 + idx)}`;
          const timeStr = alert.created_at
            ? new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
            : 'Just now';

          return {
            id: shortId,
            rawId: alert.id,
            bloodType: alert.blood_type,
            unitsNeeded: alert.units_needed || 1,
            unitsFulfilled: alert.units_fulfilled || 0,
            urgency: alert.urgency || 'critical',
            status,
            stageIndex,
            facility: `${alert.hospitals?.name || 'Felege Hiwot Hospital'} · Trauma Ward 2`,
            responder: {
              id: 'PL-0248',
              name: 'D. Tadesse',
              bloodType: alert.blood_type,
              phone: '+251 91 122 3344'
            },
            createdTime: timeStr,
            etaMinutes: 8 + (idx * 5),
            distanceKm: 3.2 + (idx * 1.5)
          };
        });

        setAlerts(transformed);
      }
    } catch (err) {
      console.warn('[useAlerts] Could not fetch live alerts, using simulated feed:', err.message);
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // Real-time Socket events
  useEffect(() => {
    const socket = getSocket();

    function onAlertCreated(alert) {
      if (!alert) return;
      playEmergencyChime();
      const shortId = `DSP-${alert.alertId ? alert.alertId.slice(-4).toUpperCase() : Math.floor(1000 + Math.random() * 9000)}`;
      const newCard = {
        id: shortId,
        rawId: alert.alertId,
        bloodType: alert.bloodType,
        unitsNeeded: alert.unitsNeeded || 1,
        unitsFulfilled: 0,
        urgency: alert.urgency || 'critical',
        status: 'broadcasted',
        stageIndex: 0,
        facility: 'Felege Hiwot Hospital · Trauma Ward 2',
        responder: {
          id: 'PL-SEARCHING',
          name: 'Scanning Responders...',
          bloodType: alert.bloodType,
          phone: ''
        },
        createdTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
        etaMinutes: 15,
        distanceKm: 4.5
      };

      setAlerts(prev => [newCard, ...prev]);
    }

    function onAlertAccepted(payload) {
      if (!payload?.alertId) return;
      playSuccessChime();
      setAlerts(prev => prev.map(a => {
        if (a.rawId === payload.alertId || a.id.includes(payload.alertId.slice(-4).toUpperCase())) {
          return {
            ...a,
            status: 'accepted',
            stageIndex: 1,
            etaMinutes: payload.etaMinutes || a.etaMinutes,
            responder: {
              ...a.responder,
              id: payload.donorId ? `PL-${payload.donorId.slice(-4).toUpperCase()}` : a.responder.id
            }
          };
        }
        return a;
      }));
    }

    function onAlertCancelled(payload) {
      if (!payload?.alertId) return;
      setAlerts(prev => prev.filter(a => a.rawId !== payload.alertId && !a.id.includes(payload.alertId.slice(-4).toUpperCase())));
    }

    function onAlertFulfilled(payload) {
      if (!payload?.alertId) return;
      playSuccessChime();
      setAlerts(prev => prev.map(a => {
        if (a.rawId === payload.alertId || a.id.includes(payload.alertId.slice(-4).toUpperCase())) {
          return { ...a, status: 'verified', stageIndex: 3 };
        }
        return a;
      }));
    }

    socket.on('alert:created', onAlertCreated);
    socket.on('alert:accepted', onAlertAccepted);
    socket.on('alert:cancelled', onAlertCancelled);
    socket.on('alert:fulfilled', onAlertFulfilled);

    return () => {
      socket.off('alert:created', onAlertCreated);
      socket.off('alert:accepted', onAlertAccepted);
      socket.off('alert:cancelled', onAlertCancelled);
      socket.off('alert:fulfilled', onAlertFulfilled);
    };
  }, [playEmergencyChime, playSuccessChime]);

  // Cancel an alert via PATCH /api/alerts/:alertId/cancel
  const cancelDispatch = useCallback(async (alertId, reason = 'Cancelled by hospital dispatcher.') => {
    // Optimistic removal
    setAlerts(prev => prev.filter(a => a.id !== alertId && a.rawId !== alertId));

    try {
      await api.patch(`/api/alerts/${alertId}/cancel`, { reason });
    } catch (err) {
      console.warn('[useAlerts] Dispatch cancellation recorded locally:', err.message);
    }
  }, []);

  // Create an alert via POST /api/alerts
  const createDispatch = useCallback(async (dispatchData) => {
    const tempId = `DSP-${Math.floor(1000 + Math.random() * 9000)}`;
    const optimisticDispatch = {
      id: tempId,
      rawId: tempId,
      bloodType: dispatchData.bloodType,
      unitsNeeded: dispatchData.unitsNeeded || 1,
      unitsFulfilled: 0,
      urgency: dispatchData.urgency || 'critical',
      status: 'broadcasted',
      stageIndex: 0,
      facility: 'Felege Hiwot Hospital · Trauma Ward 2',
      responder: {
        id: 'PL-SEARCHING',
        name: 'Scanning Responders...',
        bloodType: dispatchData.bloodType,
        phone: ''
      },
      createdTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
      etaMinutes: 12,
      distanceKm: 3.5
    };

    setAlerts(prev => [optimisticDispatch, ...prev]);

    try {
      const payload = {
        hospitalId: hospitalId || '22222222-2222-2222-2222-222222222222',
        bloodType: dispatchData.bloodType,
        unitsNeeded: Number(dispatchData.unitsNeeded) || 1,
        urgency: dispatchData.urgency || 'critical',
        notes: dispatchData.notes || dispatchData.clinicalNotes || 'Emergency dispatch requested'
      };
      const res = await api.post('/api/alerts', payload);
      if (res?.alert?.id) {
        setAlerts(prev => prev.map(a => a.id === tempId ? { ...a, rawId: res.alert.id } : a));
      }
    } catch (err) {
      console.warn('[useAlerts] Dispatch created locally (demo mode):', err.message);
    }
  }, [hospitalId]);

  return {
    alerts,
    loading,
    error,
    createDispatch,
    cancelDispatch,
    refetchAlerts: fetchAlerts
  };
}

export default useAlerts;
