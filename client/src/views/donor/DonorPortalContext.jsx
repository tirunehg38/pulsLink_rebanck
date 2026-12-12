import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import { getSocket } from '../../lib/socket.js';
import { DonorPortalContext as Context } from './portalContext.js';
export function DonorPortalProvider({ children }) {
  const auth = useAuth();
  const [records, setRecords] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [nearestCenters, setNearestCenters] = useState([]);
  const [position, setPosition] = useState(null);
  const [search, setSearch] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNoticeState] = useState('');
  const [noticeType, setNoticeType] = useState('notice');
  const setNotice = useCallback((text, type = 'notice') => {
    setNoticeState(text);
    setNoticeType(type);
  }, []);
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    const results = await Promise.allSettled([
      api.get('/api/donors/me/portal'),
      api.get('/api/hospitals'),
      api.get('/api/donors/me/nearest-centers?includeHospitals=true')
    ]);
    if (current !== sequence.current) return;
    if (results[0].status === 'fulfilled') setRecords(results[0].value);
    if (results[1].status === 'fulfilled') setHospitals(results[1].value);
    if (results[2].status === 'fulfilled' && results[2].value) {
      setNearestCenters(results[2].value.centers || []);
      if (results[2].value.origin?.latitude && results[2].value.origin?.longitude) {
        setPosition([results[2].value.origin.latitude, results[2].value.origin.longitude]);
      }
    }
    setError(results.slice(0, 2).filter(result => result.status === 'rejected').map(result => result.reason.message).join(' '));
    setLoading(false);
  }, []);
  useEffect(() => {
    void Promise.resolve().then(reload);
    const clock = setInterval(() => setNow(Date.now()), 60000);
    const invalidate = () => { sequence.current++; };
    const socket = getSocket();
    const events = ['connect', 'alert:created', 'alert:accepted', 'alert:cancelled', 'alert:fulfilled', 'donation:confirmed', 'donor:no_show'];
    events.forEach(event => socket.on(event, reload));
    window.addEventListener('focus', reload);
    return () => { invalidate(); clearInterval(clock); window.removeEventListener('focus', reload); events.forEach(event => socket.off(event, reload)); };
  }, [reload]);
  async function mutate(action, message) {
    setBusy(true); setNotice('', 'notice');
    try { await action(); await reload(); setNotice(message, 'notice'); return true; }
    catch (err) { setNotice(err.message, 'error'); return false; }
    finally { setBusy(false); }
  }
  const changeAvailability = value => mutate(() => api.patch('/api/donors/me/availability', { available: value }), 'Availability saved.');
  const shareLocation = async () => {
    setBusy(true);
    try {
      if (!navigator.geolocation) throw new Error('Location access is not supported by your browser.');
      const { coords } = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 15000 }));
      await api.patch('/api/donors/me/preferences', { location_sharing: true });
      await api.patch('/api/donors/me/location', { latitude: coords.latitude, longitude: coords.longitude });
      setPosition([coords.latitude, coords.longitude]);
      const [nearby, centersRes] = await Promise.all([
        api.get(`/api/hospitals?lat=${coords.latitude}&lng=${coords.longitude}&radius=200000`),
        api.get(`/api/donors/me/nearest-centers?includeHospitals=true&lat=${coords.latitude}&lng=${coords.longitude}`)
      ]);
      await reload();
      setHospitals(nearby);
      if (centersRes?.centers) setNearestCenters(centersRes.centers);
      setNotice('Current location updated. Nearest Mini Blood Banks sorted by distance.', 'notice');
    } catch (err) { setNotice(err.message || 'Location access was denied.', 'error'); }
    finally { setBusy(false); }
  };
  const donorLabel = records?.donor?.id ? `PL-${records.donor.id.replace(/-/g, '').slice(-8).toUpperCase()}` : '—';
  return <Context.Provider value={{ ...auth, now, records, hospitals, nearestCenters, position, setPosition, search, setSearch, loading, busy, error, notice, noticeType, setNotice, reload, mutate, changeAvailability, shareLocation, donorLabel }}>{children}</Context.Provider>;
}
