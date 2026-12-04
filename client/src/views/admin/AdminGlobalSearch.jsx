import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Building2,
  Users,
  Send,
  Droplet,
  X,
  ArrowRight
} from 'lucide-react';
import { api } from '../../lib/api.js';

export default function AdminGlobalSearch({ onSelectResult }) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const wrapperRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced search query
  useEffect(() => {
    if (!query.trim() || query.trim().length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await api.get(`/api/admin/search?q=${encodeURIComponent(query.trim())}`);
        if (res?.results) {
          setResults(res.results);
          setIsOpen(true);
        }
      } catch (err) {
        console.warn('[AdminGlobalSearch] Search failed:', err.message);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [query]);

  const handleItemClick = (tab, payload) => {
    setIsOpen(false);
    setQuery('');
    if (onSelectResult) {
      onSelectResult(tab, payload);
    }
  };

  const hasAnyResults = results && (
    results.hospitals?.length > 0 ||
    results.staff?.length > 0 ||
    results.donors?.length > 0 ||
    results.alerts?.length > 0
  );

  return (
    <div className="admin-search-wrapper" ref={wrapperRef}>
      <Search size={16} className="admin-search-icon" />
      <input
        type="text"
        className="admin-search-input"
        placeholder="Search facilities, staff, donors, alerts..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => {
          if (query.trim().length >= 2 && results) setIsOpen(true);
        }}
      />
      {query && (
        <button
          className="admin-search-clear"
          onClick={() => {
            setQuery('');
            setResults(null);
            setIsOpen(false);
          }}
        >
          <X size={14} />
        </button>
      )}

      {isOpen && (
        <div className="admin-search-dropdown">
          {loading && (
            <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>
              Searching Bahir Dar regional network…
            </div>
          )}

          {!loading && !hasAnyResults && (
            <div style={{ padding: '16px', textAlign: 'center', fontSize: '12.5px', color: '#64748B' }}>
              No facilities, staff, or donors found matching "{query}"
            </div>
          )}

          {!loading && results && (
            <>
              {/* Facilities Results */}
              {results.hospitals?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">Hospitals ({results.hospitals.length})</div>
                  {results.hospitals.map((h) => (
                    <div
                      key={h.id}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('hospitals', h)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Building2 size={14} color="#2563EB" />
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>{h.name}</div>
                          <span style={{ fontSize: '11px', color: '#64748B' }}>{h.verified ? 'Verified Node' : 'Pending MOH Review'}</span>
                        </div>
                      </div>
                      <ArrowRight size={12} color="#94A3B8" />
                    </div>
                  ))}
                </div>
              )}

              {/* Staff Results */}
              {results.staff?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">Clinical Staff ({results.staff.length})</div>
                  {results.staff.map((s) => (
                    <div
                      key={s.userId}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('staff', s)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Users size={14} color="#059669" />
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>{s.fullName || s.email}</div>
                          <span style={{ fontSize: '11px', color: '#64748B' }}>{s.staffRole || s.role} · {s.hospitalName || 'Unassigned'}</span>
                        </div>
                      </div>
                      <ArrowRight size={12} color="#94A3B8" />
                    </div>
                  ))}
                </div>
              )}

              {/* Donors Results */}
              {results.donors?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">Donors ({results.donors.length})</div>
                  {results.donors.map((d) => (
                    <div
                      key={d.id}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('donors', d)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Droplet size={14} fill="#EF4444" color="#EF4444" />
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>{d.fullName || 'Donor'}</div>
                          <span style={{ fontSize: '11px', color: '#64748B' }}>Group {d.bloodType || '—'} · {d.isMedicallyVerified ? 'Verified' : 'Unverified'}</span>
                        </div>
                      </div>
                      <ArrowRight size={12} color="#94A3B8" />
                    </div>
                  ))}
                </div>
              )}

              {/* Alerts Results */}
              {results.alerts?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">Dispatches ({results.alerts.length})</div>
                  {results.alerts.map((a) => (
                    <div
                      key={a.id}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('dispatches', a)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Send size={14} color="#D97706" />
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>
                            Dispatch #{a.id.slice(0, 8)} ({a.bloodType})
                          </div>
                          <span style={{ fontSize: '11px', color: '#64748B' }}>{a.hospitalName} · {a.status}</span>
                        </div>
                      </div>
                      <ArrowRight size={12} color="#94A3B8" />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
