import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { getSocket } from '../../lib/socket.js';
export const bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export default function useHospitalOperations(hospitalId) {
  const [data, setData] = useState(null);
  const [inventory, setInventory] = useState(null);
  const [byComponent, setByComponent] = useState(null);
  const [unitsLedger, setUnitsLedger] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [directoryAvailable, setDirectoryAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const sequenceId = ++sequence.current;
    const results = await Promise.allSettled([
      api.get('/api/hospitals'),
      hospitalId ? api.get(`/api/hospitals/${hospitalId}/operations`) : Promise.resolve(null),
      hospitalId ? api.get(`/api/hospitals/${hospitalId}/stock`) : Promise.resolve(null),
      hospitalId ? api.get(`/api/hospitals/${hospitalId}/units`) : Promise.resolve(null)
    ]);
    if (sequenceId !== sequence.current) return;
    setDirectoryAvailable(results[0].status === 'fulfilled');
    if (results[0].status === 'fulfilled') setHospitals(results[0].value);
    if (results[1].status === 'fulfilled') setData(results[1].value);
    if (results[2].status === 'fulfilled') {
      setInventory({ hospitalId, values: results[2].value?.inventory || null });
      setByComponent({ hospitalId, values: results[2].value?.byComponent || {} });
    }
    if (results[3].status === 'fulfilled' && results[3].value) {
      setUnitsLedger({ hospitalId, units: results[3].value.units || [], summary: results[3].value.summary || null });
    }
    setError(results.slice(0, 3).filter(result => result.status === 'rejected').map(result => result.reason.message).join(' '));
    if (results.slice(0, 3).every(result => result.status === 'fulfilled')) setUpdatedAt(new Date().toISOString());
    setLoading(false);
  }, [hospitalId]);
  useEffect(() => {
    const invalidate = () => { sequence.current++; };
    void Promise.resolve().then(reload);
    const socket = getSocket();
    const events = ['connect', 'stock:updated', 'alert:created', 'alert:accepted', 'alert:cancelled', 'alert:fulfilled', 'donation:confirmed', 'donor:no_show'];
    events.forEach(event => socket.on(event, reload));
    window.addEventListener('focus', reload);
    return () => { invalidate(); events.forEach(event => socket.off(event, reload)); window.removeEventListener('focus', reload); };
  }, [reload]);
  async function mutate(action, message) {
    setBusy(true); setNotice('');
    try { await action(); await reload(); setNotice(message); return true; }
    catch (err) { setNotice(err.message); return false; }
    finally { setBusy(false); }
  }
  const scopedData = data?.hospital.id === hospitalId ? data : null;
  const scopedInventory = inventory?.hospitalId === hospitalId ? inventory.values : null;
  const scopedByComponent = byComponent?.hospitalId === hospitalId ? byComponent.values : {};
  const scopedUnitsLedger = unitsLedger?.hospitalId === hospitalId ? unitsLedger : { units: [], summary: null };
  return { data: scopedData, inventory: scopedInventory, byComponent: scopedByComponent, unitsLedger: scopedUnitsLedger, hospitals, directoryAvailable, loading, busy, error, notice, setNotice, updatedAt, reload, mutate };
}
