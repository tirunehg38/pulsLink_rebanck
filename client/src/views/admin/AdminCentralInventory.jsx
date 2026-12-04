import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Building2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useSocket } from '../../context/SocketContext.jsx';
import ColdChainLedger from '../../components/inventory/ColdChainLedger.jsx';

export default function AdminCentralInventory({ onRefreshStats }) {
  const { subscribe } = useSocket();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadCentralBank = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get('/api/admin/central-bank');
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load Central Blood Bank inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCentralBank();
  }, [loadCentralBank]);

  useEffect(() => {
    if (!subscribe) return;
    const unsub = subscribe('stock:updated', () => {
      loadCentralBank();
    });
    return () => {
      if (unsub) unsub();
    };
  }, [subscribe, loadCentralBank]);

  const handleChanged = async () => {
    await loadCentralBank();
    if (onRefreshStats) onRefreshStats();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="hospital-page-heading" style={{ marginBottom: '4px' }}>
        <div>
          <Building2 size={42} />
          <div>
            <h1>Central Blood Bank Cold-Chain Stock</h1>
            <p>
              {data?.centralBank?.name || 'Amhara Regional Central Blood Bank'} — Component separation, bag intake, and FIFO expiry control
            </p>
          </div>
        </div>
        <button onClick={loadCentralBank} className="donor-secondary" disabled={loading}>
          <RefreshCw size={15} /> Refresh Ledger
        </button>
      </div>

      {error && (
        <div className="donor-error" role="alert">
          <span>{error}</span>
          <button onClick={loadCentralBank} className="donor-secondary">Retry</button>
        </div>
      )}

      <ColdChainLedger
        facilityName={data?.centralBank?.name || 'Central Blood Bank'}
        apiBasePath="/api/admin/central-bank"
        inventory={data?.inventory || {}}
        byComponent={data?.byComponent || {}}
        units={data?.units || []}
        summary={data?.summary || null}
        loading={loading}
        allowComponentSeparation={true}
        onChanged={handleChanged}
      />
    </div>
  );
}
