import React, { useCallback, useEffect, useState } from 'react';
import {
  Crosshair,
  ExternalLink,
  Hospital,
  MapPin,
  Navigation,
  Search,
  X
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { googleMapsDirectionsUrl } from '../../lib/hospitalCoordinates.js';
import { estimateEtaMinutes, getBrowserCoordinates, searchPlaceLocation } from '../../lib/routing.js';
import HospitalMap from '../../views/donor/HospitalMap.jsx';

export default function PublicNearestFinderModal({ isOpen, onClose, onDonateClick }) {
  const { darkMode } = useTheme();
  const [position, setPosition] = useState(null);
  const [centers, setCenters] = useState([]);
  const [focusedId, setFocusedId] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState([]);

  const loadNearest = useCallback(async (lat, lng) => {
    setLoading(true);
    setError('');
    try {
      const list = await api.get(`/api/hospitals?lat=${lat}&lng=${lng}&radius=200000&verified=true`);
      const rows = Array.isArray(list) ? list : [];
      setCenters(rows);
      if (rows[0]?.id) setFocusedId(rows[0].id);
    } catch (err) {
      setError(err?.message || 'Unable to load nearby hospitals right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  const detectGps = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const coords = await getBrowserCoordinates({ timeout: 12000 });
      setPosition([coords.latitude, coords.longitude]);
      await loadNearest(coords.latitude, coords.longitude);
    } catch (err) {
      setLoading(false);
      setError(err?.message || 'GPS unavailable. Search your city/area or click the map.');
    }
  }, [loadNearest]);

  useEffect(() => {
    if (!isOpen) return;
    if (!position) {
      void detectGps();
    }
  }, [isOpen, position, detectGps]);

  const handlePlaceSearch = async (e) => {
    e.preventDefault();
    if (!placeQuery.trim()) return;
    setLoading(true);
    setError('');
    try {
      const found = await searchPlaceLocation(placeQuery);
      setPlaceResults(found);
      if (found.length === 0) setError('No matching location found.');
    } catch (err) {
      setError(err?.message || 'Place search unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const selectCoords = async (lat, lng) => {
    setPlaceResults([]);
    setPosition([lat, lng]);
    await loadNearest(lat, lng);
  };

  if (!isOpen) return null;

  const surfaceCls = darkMode
    ? 'bg-[#0B1220] text-slate-100 border-slate-700'
    : 'bg-white text-slate-900 border-slate-200';
  const cardCls = darkMode
    ? 'bg-[#111A2E] border-slate-700/80'
    : 'bg-slate-50 border-slate-200';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="public-nearest-title"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-4xl rounded-2xl border shadow-2xl overflow-hidden my-auto ${surfaceCls}`}
      >
        <div className={`flex items-center justify-between gap-4 px-5 py-4 border-b ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
          <div>
            <h2 id="public-nearest-title" className="text-lg font-bold flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#1D63FF]" />
              Find Nearest Verified Hospital &amp; Blood Bank
            </h2>
            <p className="text-xs opacity-75 mt-0.5">
              Share your GPS, search an area, or click the map to find the closest verified collection center.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hospital finder"
            className={`p-2 rounded-xl border cursor-pointer ${darkMode ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className={`rounded-xl border p-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between ${cardCls}`}>
            <button
              type="button"
              onClick={detectGps}
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Crosshair className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Locating…' : 'Use My Live GPS'}</span>
            </button>

            <form onSubmit={handlePlaceSearch} className="flex items-center gap-2 flex-1 sm:max-w-sm">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Search city / area (e.g. Bahir Dar)..."
                  className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs outline-none ${
                    darkMode ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                />
              </div>
              <button
                type="submit"
                className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  darkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                Search
              </button>
            </form>
          </div>

          {placeResults.length > 0 && (
            <div className={`rounded-xl border p-2 space-y-1 ${cardCls}`}>
              {placeResults.map((place, i) => (
                <button
                  key={`${place.latitude}-${i}`}
                  type="button"
                  onClick={() => void selectCoords(place.latitude, place.longitude)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs flex justify-between gap-2 cursor-pointer ${
                    darkMode ? 'hover:bg-slate-800' : 'hover:bg-blue-50'
                  }`}
                >
                  <span className="truncate">{place.label}</span>
                  <span className="font-mono text-[#1D63FF] shrink-0">
                    {place.latitude.toFixed(3)}, {place.longitude.toFixed(3)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {error && (
            <p className="text-xs text-amber-500 font-medium">{error}</p>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {centers.slice(0, 6).map((c, idx) => {
                const isFocused = c.id === focusedId;
                const activeRoute = isFocused && routeInfo?.hospitalId === c.id ? routeInfo : null;
                const km = activeRoute
                  ? activeRoute.distanceKm.toFixed(1)
                  : Number.isFinite(c.distance_meters)
                    ? (c.distance_meters / 1000).toFixed(1)
                    : null;
                const eta = activeRoute
                  ? activeRoute.durationMin
                  : Number.isFinite(c.distance_meters)
                    ? estimateEtaMinutes(c.distance_meters / 1000)
                    : null;

                return (
                  <div
                    key={c.id}
                    onClick={() => setFocusedId(c.id)}
                    className={`rounded-xl border p-3 space-y-1.5 cursor-pointer transition-all ${
                      isFocused ? 'border-[#1D63FF] ring-1 ring-[#1D63FF]' : cardCls
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold flex items-center gap-1.5">
                        <Hospital className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        {c.name}
                      </span>
                      {idx === 0 && km && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-[#1D63FF]">
                          Nearest
                        </span>
                      )}
                    </div>
                    {km && (
                      <div className="text-[11px] font-semibold text-[#1D63FF]">
                        {km} km away {eta ? `· ~${eta} min drive` : ''}
                      </div>
                    )}
                    <div className="flex items-center gap-3 pt-1 text-[11px]">
                      <a
                        href={googleMapsDirectionsUrl(c)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[#1D63FF] font-semibold hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" /> Directions
                      </a>
                      {onDonateClick && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose?.();
                            onDonateClick();
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:underline cursor-pointer"
                        >
                          <Navigation className="w-3 h-3" /> Sign Up to Donate
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {!loading && centers.length === 0 && (
                <p className="text-xs opacity-75">
                  Click &ldquo;Use My Live GPS&rdquo; or search your city to view nearby verified blood banks and hospitals.
                </p>
              )}
            </div>

            <div className="lg:col-span-7">
              <HospitalMap
                hospitals={centers}
                position={position}
                focusedHospitalId={focusedId}
                onSelectHospital={(h) => setFocusedId(h.id)}
                onRouteComputed={setRouteInfo}
                allowMapPick={true}
                onPickPosition={([lat, lng]) => void selectCoords(lat, lng)}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
