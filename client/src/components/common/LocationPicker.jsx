import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap, useMapEvents } from 'react-leaflet';
import { Crosshair, MapPin, Search } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { getBrowserCoordinates, searchPlaceLocation } from '../../lib/routing.js';

const DEFAULT_COORDS = [11.5936, 37.3908];

function MapController({ center, onPick }) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
      map.flyTo(center, Math.max(map.getZoom(), 13), { duration: 0.6 });
    }
  }, [center, map]);

  useMapEvents({
    click(e) {
      onPick(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6))
      );
    }
  });

  return null;
}

/**
 * Reusable GPS + Place Search + Interactive Map Pin Picker.
 * Safe to embed inside existing <form> elements (does not render nested <form>).
 */
export default function LocationPicker({
  latitude,
  longitude,
  onChange,
  height = 210,
  showManualInputs = true
}) {
  const { darkMode } = useTheme();
  const [gpsBusy, setGpsBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [results, setResults] = useState([]);
  const [feedback, setFeedback] = useState(null);

  const latNum = Number(latitude);
  const lngNum = Number(longitude);
  const hasValidCenter =
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    Math.abs(latNum) <= 90 &&
    Math.abs(lngNum) <= 180 &&
    (latNum !== 0 || lngNum !== 0);
  const center = hasValidCenter ? [latNum, lngNum] : DEFAULT_COORDS;

  const commitCoords = (lat, lng, note = null) => {
    onChange?.({ latitude: lat, longitude: lng });
    if (note) setFeedback(note);
  };

  const handleDetectGps = async () => {
    setGpsBusy(true);
    setFeedback(null);
    try {
      const coords = await getBrowserCoordinates({ timeout: 12000 });
      commitCoords(coords.latitude, coords.longitude, {
        type: 'success',
        text: `GPS captured: ${coords.latitude.toFixed(4)}° N, ${coords.longitude.toFixed(4)}° E`
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'GPS unavailable. Search an area or click the map to pin.'
      });
    } finally {
      setGpsBusy(false);
    }
  };

  const handlePlaceSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearchBusy(true);
    setFeedback(null);
    try {
      const found = await searchPlaceLocation(searchQuery);
      setResults(found);
      if (found.length === 0) {
        setFeedback({ type: 'error', text: 'No matching area found. Try clicking the map directly.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Place search failed.' });
    } finally {
      setSearchBusy(false);
    }
  };

  const inputCls = `w-full border text-xs rounded-xl px-3 py-2 outline-none transition-colors ${
    darkMode
      ? 'bg-[#090D16] border-slate-700/80 focus:border-[#1D63FF] text-white placeholder:text-slate-500'
      : 'bg-white border-slate-200 focus:border-[#1D63FF] text-slate-900 placeholder:text-slate-400'
  }`;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleDetectGps}
          disabled={gpsBusy}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-xs hover:brightness-110 disabled:opacity-60 cursor-pointer"
        >
          <Crosshair className={`w-3.5 h-3.5 ${gpsBusy ? 'animate-spin' : ''}`} />
          <span>{gpsBusy ? 'Detecting GPS…' : 'Use Live GPS'}</span>
        </button>

        <div className="flex items-center gap-1.5 flex-1 min-w-[190px]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handlePlaceSearch();
                }
              }}
              placeholder="Search neighborhood / city..."
              className={`${inputCls} pl-8`}
            />
          </div>
          <button
            type="button"
            onClick={handlePlaceSearch}
            disabled={searchBusy || !searchQuery.trim()}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              darkMode ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {searchBusy ? '…' : 'Find'}
          </button>
        </div>
      </div>

      {results.length > 0 && (
        <div
          className={`rounded-xl border p-2 space-y-1 ${
            darkMode ? 'bg-[#0D1526] border-slate-700' : 'bg-slate-50 border-slate-200'
          }`}
        >
          {results.map((item, idx) => (
            <button
              key={`${item.latitude}-${item.longitude}-${idx}`}
              type="button"
              onClick={() => {
                setResults([]);
                commitCoords(item.latitude, item.longitude, {
                  type: 'success',
                  text: `Pinned: ${item.label.split(',').slice(0, 2).join(',')}`
                });
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer ${
                darkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-blue-50 text-slate-800'
              }`}
            >
              <span className="truncate">{item.label}</span>
              <span className="text-[11px] font-mono text-[#1D63FF] shrink-0">
                {item.latitude.toFixed(3)}, {item.longitude.toFixed(3)}
              </span>
            </button>
          ))}
        </div>
      )}

      {feedback && (
        <p
          className={`text-[11px] font-medium ${
            feedback.type === 'error' ? 'text-amber-500' : 'text-emerald-500'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div
        className={`relative rounded-xl overflow-hidden border ${
          darkMode ? 'border-slate-700' : 'border-slate-200'
        }`}
        style={{ height: `${height}px` }}
      >
        <MapContainer center={center} zoom={13} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapController
            center={center}
            onPick={(lat, lng) =>
              commitCoords(lat, lng, {
                type: 'success',
                text: `Pinned on map: ${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`
              })
            }
          />
          {hasValidCenter && (
            <CircleMarker
              center={center}
              radius={10}
              pathOptions={{ color: '#ffffff', fillColor: '#1D63FF', fillOpacity: 1, weight: 3 }}
            >
              <Popup>
                <div className="text-xs font-mono">
                  {center[0].toFixed(5)}° N, {center[1].toFixed(5)}° E
                </div>
              </Popup>
            </CircleMarker>
          )}
        </MapContainer>
        <span className="pointer-events-none absolute bottom-2 left-2 z-[400] inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-medium">
          <MapPin className="w-3 h-3 text-sky-400" />
          Click anywhere on map to move pin
        </span>
      </div>

      {showManualInputs && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={`block text-[11px] mb-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Latitude
            </label>
            <input
              type="number"
              step="any"
              required
              value={latitude}
              onChange={(e) => onChange?.({ latitude: e.target.value, longitude })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={`block text-[11px] mb-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Longitude
            </label>
            <input
              type="number"
              step="any"
              required
              value={longitude}
              onChange={(e) => onChange?.({ latitude, longitude: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
