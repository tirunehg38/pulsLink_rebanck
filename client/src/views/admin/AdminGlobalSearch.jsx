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
  const inputRef = useRef(null);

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

  // Global Ctrl/Cmd + K shortcut to focus search, Escape to close
  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (event.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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

  const hasAnyResults =
    results &&
    (results.hospitals?.length > 0 ||
      results.staff?.length > 0 ||
      results.donors?.length > 0 ||
      results.alerts?.length > 0);

  return (
    <div className="admin-search-wrapper" ref={wrapperRef}>
      <Search size={16} className="admin-search-icon" />
      <input
        ref={inputRef}
        type="text"
        className="admin-search-input pr-16"
        placeholder="Search facilities, staff, donors, alerts..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => {
          if (query.trim().length >= 2 && results) setIsOpen(true);
        }}
      />
      {query ? (
        <button
          type="button"
          className="admin-search-clear"
          aria-label="Clear global search"
          onClick={() => {
            setQuery('');
            setResults(null);
            setIsOpen(false);
          }}
        >
          <X size={14} />
        </button>
      ) : (
        <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md border border-slate-300/80 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 text-[10px] font-mono text-slate-500 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
          Ctrl+K
        </kbd>
      )}

      {isOpen && (
        <div className="admin-search-dropdown backdrop-blur-xl">
          {loading && (
            <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Searching Bahir Dar regional network…
            </div>
          )}

          {!loading && !hasAnyResults && (
            <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No facilities, staff, or donors found matching &ldquo;{query}&rdquo;
            </div>
          )}

          {!loading && results && (
            <>
              {results.hospitals?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">
                    Hospitals ({results.hospitals.length})
                  </div>
                  {results.hospitals.map((h) => (
                    <div
                      key={h.id}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('hospitals', h)}
                    >
                      <div className="flex items-center gap-2">
                        <Building2 size={14} className="text-[#1D63FF] shrink-0" />
                        <div>
                          <div className="text-[13px] font-semibold">{h.name}</div>
                          <span className="text-[11px] opacity-70">
                            {h.verified ? 'Verified Node' : 'Pending MOH Review'}
                          </span>
                        </div>
                      </div>
                      <ArrowRight size={12} className="opacity-50" />
                    </div>
                  ))}
                </div>
              )}

              {results.staff?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">
                    Clinical Staff ({results.staff.length})
                  </div>
                  {results.staff.map((s) => (
                    <div
                      key={s.userId}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('staff', s)}
                    >
                      <div className="flex items-center gap-2">
                        <Users size={14} className="text-emerald-500 shrink-0" />
                        <div>
                          <div className="text-[13px] font-semibold">{s.fullName || s.email}</div>
                          <span className="text-[11px] opacity-70">
                            {s.staffRole || s.role} · {s.hospitalName || 'Unassigned'}
                          </span>
                        </div>
                      </div>
                      <ArrowRight size={12} className="opacity-50" />
                    </div>
                  ))}
                </div>
              )}

              {results.donors?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">Donors ({results.donors.length})</div>
                  {results.donors.map((d) => (
                    <div
                      key={d.id}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('donors', d)}
                    >
                      <div className="flex items-center gap-2">
                        <Droplet size={14} fill="#EF4444" color="#EF4444" className="shrink-0" />
                        <div>
                          <div className="text-[13px] font-semibold">{d.fullName || 'Donor'}</div>
                          <span className="text-[11px] opacity-70">
                            Group {d.bloodType || '—'} ·{' '}
                            {d.isMedicallyVerified ? 'Verified' : 'Unverified'}
                          </span>
                        </div>
                      </div>
                      <ArrowRight size={12} className="opacity-50" />
                    </div>
                  ))}
                </div>
              )}

              {results.alerts?.length > 0 && (
                <div>
                  <div className="admin-search-group-title">
                    Dispatches ({results.alerts.length})
                  </div>
                  {results.alerts.map((a) => (
                    <div
                      key={a.id}
                      className="admin-search-result-item"
                      onClick={() => handleItemClick('dispatches', a)}
                    >
                      <div className="flex items-center gap-2">
                        <Send size={14} className="text-amber-500 shrink-0" />
                        <div>
                          <div className="text-[13px] font-semibold">
                            Dispatch #{a.id.slice(0, 8)} ({a.bloodType})
                          </div>
                          <span className="text-[11px] opacity-70">
                            {a.hospitalName} · {a.status}
                          </span>
                        </div>
                      </div>
                      <ArrowRight size={12} className="opacity-50" />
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
