import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Hospital,
  MapPin,
  Navigation,
  Phone,
  Radio,
  Search,
  Send,
  X
} from 'lucide-react';
import { useDonorPortal } from '../../views/donor/portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import HospitalMap from '../../views/donor/HospitalMap.jsx';
import { coordinates, googleMapsDirectionsUrl } from '../../lib/hospitalCoordinates.js';
import { estimateEtaMinutes, haversineKm, searchPlaceLocation } from '../../lib/routing.js';

function facilityTypeLabel(type) {
  if (type === 'central_blood_bank') return 'Central Blood Bank';
  if (type === 'mini_blood_bank') return 'Mini Blood Bank';
  return 'Hospital';
}

export default function NearestHospitalFinder({ open, onClose }) {
  const navigate = useNavigate();
  const { darkMode } = useTheme();
  const {
    records,
    nearestCenters,
    hospitals,
    position,
    busy,
    shareLocation,
    updateLocationCoordinates,
    alertNearestHospital
  } = useDonorPortal();

  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [customEta, setCustomEta] = useState('');
  const [alertReceipt, setAlertReceipt] = useState(null);
  const [submitError, setSubmitError] = useState('');

  const candidateCenters = useMemo(() => {
    const base = nearestCenters && nearestCenters.length > 0 ? nearestCenters : hospitals;
    const active = (base || []).filter((c) => c.verified !== false && (c.status || 'active') === 'active');
    if (!position) return active;

    return [...active]
      .map((center) => {
        const pt = coordinates(center);
        const directKm = pt ? haversineKm(position, pt) : null;
        const distMeters = Number.isFinite(center.distance_meters)
          ? center.distance_meters
          : directKm !== null
            ? Math.round(directKm * 1000)
            : null;
        return {
          ...center,
          distance_meters: distMeters,
          distanceKm: distMeters !== null ? Number((distMeters / 1000).toFixed(1)) : center.distanceKm ?? null
        };
      })
      .sort((a, b) => {
        if (a.distance_meters !== null && b.distance_meters !== null) {
          return a.distance_meters - b.distance_meters;
        }
        if (a.distance_meters !== null) return -1;
        if (b.distance_meters !== null) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [nearestCenters, hospitals, position]);

  const topFour = useMemo(() => candidateCenters.slice(0, 4), [candidateCenters]);
  const selectedCenter = useMemo(
    () => candidateCenters.find((c) => c.id === selectedId) || candidateCenters[0] || null,
    [candidateCenters, selectedId]
  );

  const daysRemaining = records?.daysRemaining || 0;
  const upcomingAppointment = useMemo(
    () =>
      (records?.appointments || []).find(
        (item) => ['booked', 'checked_in'].includes(item.status) && Date.parse(item.scheduled_at) > Date.now()
      ) || null,
    [records]
  );

  const detectGps = useCallback(async () => {
    setLocating(true);
    setLocationError('');
    try {
      const res = await shareLocation({ silent: true, rethrow: true });
      if (res?.recommendedNearest?.id) {
        setSelectedId(res.recommendedNearest.id);
      } else if (res?.centers?.[0]?.id) {
        setSelectedId(res.centers[0].id);
      }
    } catch (err) {
      setLocationError(
        err?.message || 'Could not detect GPS automatically. Search your area or click the map to pin your location.'
      );
    } finally {
      setLocating(false);
    }
  }, [shareLocation]);

  useEffect(() => {
    if (!open) return;
    setAlertReceipt(null);
    setSubmitError('');
    setPlaceResults([]);
    if (!position) {
      void detectGps();
    } else if (candidateCenters[0]?.id && !selectedId) {
      setSelectedId(candidateCenters[0].id);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handlePlaceSearch = async (event) => {
    event.preventDefault();
    if (!placeQuery.trim()) return;
    setSearchingPlace(true);
    setLocationError('');
    try {
      const results = await searchPlaceLocation(placeQuery);
      setPlaceResults(results);
      if (results.length === 0) {
        setLocationError('No matching area found. Try adding your city name or clicking directly on the map.');
      }
    } catch (err) {
      setLocationError(err?.message || 'Unable to search place right now.');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleSelectCoordinates = async (lat, lng) => {
    setLocating(true);
    setLocationError('');
    setPlaceResults([]);
    try {
      const res = await updateLocationCoordinates(lat, lng, { silent: true });
      if (res?.recommendedNearest?.id) {
        setSelectedId(res.recommendedNearest.id);
      } else if (res?.centers?.[0]?.id) {
        setSelectedId(res.centers[0].id);
      }
    } catch (err) {
      setLocationError(err?.message || 'Failed to update coordinates.');
    } finally {
      setLocating(false);
    }
  };

  const activeRouteDistanceKm = useMemo(() => {
    if (routeInfo && routeInfo.hospitalId === selectedCenter?.id && Number.isFinite(routeInfo.distanceKm)) {
      return routeInfo.distanceKm;
    }
    if (Number.isFinite(selectedCenter?.distance_meters)) {
      return selectedCenter.distance_meters / 1000;
    }
    return null;
  }, [routeInfo, selectedCenter]);

  const computedEtaMinutes = useMemo(() => {
    if (customEta !== '' && Number.isFinite(Number(customEta)) && Number(customEta) >= 5) {
      return Math.round(Number(customEta));
    }
    if (routeInfo && routeInfo.hospitalId === selectedCenter?.id && Number.isFinite(routeInfo.durationMin)) {
      return routeInfo.durationMin;
    }
    if (activeRouteDistanceKm !== null) {
      return estimateEtaMinutes(activeRouteDistanceKm);
    }
    return 20;
  }, [customEta, routeInfo, selectedCenter, activeRouteDistanceKm]);

  const handleAlertNearest = async (overrideHospital = null) => {
    const target = overrideHospital || selectedCenter;
    if (!target) return;
    setSubmitError('');
    try {
      const distMeters =
        target.id === selectedCenter?.id && routeInfo?.hospitalId === target.id && Number.isFinite(routeInfo.distanceKm)
          ? Math.round(routeInfo.distanceKm * 1000)
          : target.distance_meters ?? null;

      const eta =
        target.id === selectedCenter?.id
          ? computedEtaMinutes
          : target.distance_meters != null
            ? estimateEtaMinutes(target.distance_meters / 1000)
            : 20;

      const result = await alertNearestHospital({
        hospitalId: target.id,
        latitude: position?.[0],
        longitude: position?.[1],
        etaMinutes: eta,
        routeDistanceMeters: distMeters,
        includeHospitals: true
      });
      setAlertReceipt(result);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to send alert to the nearest hospital.');
    }
  };

  if (!open) return null;

  const surfaceCls = darkMode
    ? 'bg-[#0B1220] text-slate-100 border-slate-700/80'
    : 'bg-white text-slate-900 border-slate-200';
  const cardCls = darkMode
    ? 'bg-[#111A2E] border-slate-700/80'
    : 'bg-slate-50/90 border-slate-200';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="nearest-finder-title"
        className={`relative w-full max-w-5xl rounded-2xl border shadow-2xl overflow-hidden my-auto ${surfaceCls}`}
      >
        {/* Header */}
        <div className={`flex items-start justify-between gap-4 px-5 py-4 border-b ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 mb-1.5">
              <Radio className="w-3 h-3 animate-pulse" />
              Real-Time Hospital Locator
            </div>
            <h2 id="nearest-finder-title" className="text-lg sm:text-xl font-bold">
              Donate &amp; Alert Nearest Hospital
            </h2>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Calculates your real road distance &amp; travel ETA, previews the closest verified hospital or mini blood bank, and alerts their blood bank desk immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close nearest hospital finder"
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              darkMode ? 'border-slate-700 hover:bg-slate-800 text-slate-300' : 'border-slate-200 hover:bg-slate-100 text-slate-600'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Location Toolbar */}
          <div className={`rounded-xl border p-3.5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between ${cardCls}`}>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={detectGps}
                disabled={locating || busy}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white text-xs font-semibold shadow-sm hover:brightness-110 disabled:opacity-60 cursor-pointer"
              >
                <Crosshair className={`w-3.5 h-3.5 ${locating ? 'animate-spin' : ''}`} />
                <span>{locating ? 'Detecting GPS…' : position ? 'Re-detect Live GPS' : 'Use My Live GPS'}</span>
              </button>

              {position ? (
                <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg ${
                  darkMode ? 'bg-slate-800 text-emerald-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}>
                  <MapPin className="w-3.5 h-3.5" />
                  {position[0].toFixed(4)}° N, {position[1].toFixed(4)}° E
                </span>
              ) : (
                <span className="text-xs text-amber-500 font-medium">
                  GPS not set yet — click Use My Live GPS, search an area, or click the map.
                </span>
              )}
            </div>

            <form onSubmit={handlePlaceSearch} className="flex items-center gap-2 flex-1 lg:max-w-sm">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Or search area (e.g. Bahir Dar, Bole)..."
                  className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs outline-none ${
                    darkMode
                      ? 'bg-[#090D16] border-slate-700 text-white placeholder:text-slate-500 focus:border-[#1D63FF]'
                      : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-[#1D63FF]'
                  }`}
                />
              </div>
              <button
                type="submit"
                disabled={searchingPlace || !placeQuery.trim()}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  darkMode ? 'bg-slate-800 border-slate-700 hover:bg-slate-700' : 'bg-white border-slate-200 hover:bg-slate-100'
                }`}
              >
                {searchingPlace ? '…' : 'Set Area'}
              </button>
            </form>
          </div>

          {placeResults.length > 0 && (
            <div className={`rounded-xl border p-2.5 space-y-1 ${cardCls}`}>
              <p className="text-[11px] font-semibold opacity-75 px-1">Select matching location:</p>
              {placeResults.map((place, idx) => (
                <button
                  key={`${place.latitude}-${place.longitude}-${idx}`}
                  type="button"
                  onClick={() => handleSelectCoordinates(place.latitude, place.longitude)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    darkMode ? 'hover:bg-slate-800' : 'hover:bg-blue-50'
                  }`}
                >
                  <span className="truncate">{place.label}</span>
                  <span className="text-[11px] font-mono text-[#1D63FF] shrink-0">
                    {place.latitude.toFixed(3)}, {place.longitude.toFixed(3)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {locationError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-500 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{locationError}</span>
            </div>
          )}

          {submitError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {alertReceipt ? (
            <div className={`rounded-2xl border p-5 space-y-4 ${
              darkMode ? 'bg-emerald-950/30 border-emerald-500/40' : 'bg-emerald-50 border-emerald-300'
            }`}>
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                    Hospital Alerted &amp; Voluntary Slot Reserved
                  </h3>
                  <p className="text-xs mt-1 opacity-90">{alertReceipt.message}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className={`rounded-xl border p-3 ${cardCls}`}>
                  <span className="opacity-70 block">Destination</span>
                  <strong className="text-sm">{alertReceipt.hospital?.name}</strong>
                </div>
                <div className={`rounded-xl border p-3 ${cardCls}`}>
                  <span className="opacity-70 block">Calculated Distance</span>
                  <strong className="text-sm">
                    {alertReceipt.distanceMeters != null
                      ? `${(alertReceipt.distanceMeters / 1000).toFixed(1)} km`
                      : 'Nearest available'}
                  </strong>
                </div>
                <div className={`rounded-xl border p-3 ${cardCls}`}>
                  <span className="opacity-70 block">Estimated Arrival</span>
                  <strong className="text-sm">~{alertReceipt.etaMinutes} min</strong>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={googleMapsDirectionsUrl(alertReceipt.hospital)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold no-underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Turn-by-Turn Directions
                </a>
                {alertReceipt.hospital?.contact_phone && (
                  <a
                    href={`tel:${alertReceipt.hospital.contact_phone}`}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold no-underline ${
                      darkMode ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-300 text-slate-800 hover:bg-white'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call {alertReceipt.hospital.contact_phone}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    navigate('/donor/appointments');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-500/40 text-xs font-semibold cursor-pointer ml-auto"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  View My Appointment
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left: Nearest Match & Runners-up */}
              <div className="lg:col-span-6 space-y-3">
                {daysRemaining > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-500">
                    Your 90-day recovery window has <strong>{daysRemaining} day(s)</strong> left. You can preview nearest centers now, or schedule an appointment after recovery.
                  </div>
                )}

                {upcomingAppointment && (
                  <div className="rounded-xl border border-blue-500/40 bg-blue-500/10 p-3 text-xs text-blue-500 flex items-center justify-between gap-2">
                    <span>
                      You already have an active booking at <strong>{upcomingAppointment.hospitals?.name || 'a blood bank'}</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose?.();
                        navigate('/donor/appointments');
                      }}
                      className="underline font-semibold shrink-0 cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                )}

                {selectedCenter ? (
                  <div className={`rounded-2xl border p-4 space-y-3 ${
                    darkMode ? 'bg-[#101C36] border-[#1D63FF]/60' : 'bg-blue-50/70 border-[#1D63FF]/50'
                  }`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#1D63FF] text-white">
                        <Navigation className="w-3 h-3" />
                        {selectedCenter.id === topFour[0]?.id ? 'Nearest Matched Facility' : 'Selected Facility'}
                      </span>
                      <span className="text-[11px] font-semibold opacity-80">
                        {facilityTypeLabel(selectedCenter.facility_type)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold">{selectedCenter.name}</h3>
                      {selectedCenter.address && (
                        <p className="text-xs opacity-80 mt-0.5">{selectedCenter.address}</p>
                      )}
                    </div>

                    {selectedCenter.topCompatibleAlert && (
                      <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-500 font-semibold flex items-center gap-2">
                        <Radio className="w-3.5 h-3.5 animate-pulse shrink-0" />
                        <span>
                          Urgent compatible need: {selectedCenter.topCompatibleAlert.blood_type} ({selectedCenter.topCompatibleAlert.units_needed} unit(s), {selectedCenter.topCompatibleAlert.urgency})
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className={`rounded-xl border p-2.5 ${cardCls}`}>
                        <span className="opacity-70 block text-[10px]">Road Distance</span>
                        <strong className="text-sm">
                          {activeRouteDistanceKm !== null ? `${activeRouteDistanceKm.toFixed(1)} km` : '—'}
                        </strong>
                      </div>
                      <div className={`rounded-xl border p-2.5 ${cardCls}`}>
                        <span className="opacity-70 block text-[10px]">Est. Travel ETA</span>
                        <strong className="text-sm">~{computedEtaMinutes} min</strong>
                      </div>
                      <div className={`rounded-xl border p-2.5 ${cardCls}`}>
                        <span className="opacity-70 block text-[10px]">Slots Today</span>
                        <strong className="text-sm">
                          {selectedCenter.remainingSlotsToday !== null && selectedCenter.remainingSlotsToday !== undefined
                            ? `${selectedCenter.remainingSlotsToday} open`
                            : 'Open'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <label className="text-[11px] font-semibold opacity-80 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        ETA (min):
                        <input
                          type="number"
                          min={5}
                          max={240}
                          placeholder={String(computedEtaMinutes)}
                          value={customEta}
                          onChange={(e) => setCustomEta(e.target.value)}
                          className={`w-16 px-2 py-1 rounded-lg border text-xs ${
                            darkMode ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        />
                      </label>

                      <button
                        type="button"
                        disabled={busy || locating || daysRemaining > 0 || Boolean(upcomingAppointment) || !position}
                        onClick={() => handleAlertNearest(selectedCenter)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#E11D48] hover:brightness-110 text-white text-xs font-bold shadow-md shadow-rose-500/20 disabled:opacity-50 cursor-pointer flex-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{busy ? 'Alerting Hospital…' : 'Confirm & Alert Hospital Now'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                      <a
                        href={googleMapsDirectionsUrl(selectedCenter)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#1D63FF] font-semibold hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Google Maps Directions
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          onClose?.();
                          navigate(`/donor/appointments?facilityId=${selectedCenter.id}`);
                        }}
                        className="inline-flex items-center gap-1 font-semibold opacity-80 hover:opacity-100 cursor-pointer"
                      >
                        <CalendarDays className="w-3.5 h-3.5" />
                        Schedule Another Day Instead
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={`rounded-xl border p-4 text-xs ${cardCls}`}>
                    No verified hospitals or blood banks found yet.
                  </div>
                )}

                {/* Other Nearby Centers */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                    Closest Verified Facilities ({candidateCenters.length})
                  </p>
                  {topFour.map((center, index) => {
                    const isSelected = selectedCenter?.id === center.id;
                    return (
                      <button
                        key={center.id}
                        type="button"
                        onClick={() => setSelectedId(center.id)}
                        className={`w-full text-left rounded-xl border p-3 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#1D63FF] ring-1 ring-[#1D63FF]'
                            : cardCls
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Hospital className={`w-4 h-4 shrink-0 ${index === 0 ? 'text-[#1D63FF]' : 'text-rose-500'}`} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <strong className="text-xs truncate">{center.name}</strong>
                              {index === 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-blue-500/15 text-[#1D63FF]">
                                  #1 Nearest
                                </span>
                              )}
                              {center.activeCompatibleAlertsCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-rose-500/15 text-rose-500">
                                  Urgent Need
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] opacity-75">
                              {facilityTypeLabel(center.facility_type)}
                              {center.remainingSlotsToday !== null && center.remainingSlotsToday !== undefined
                                ? ` · ${center.remainingSlotsToday} slots today`
                                : ''}
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[#1D63FF] shrink-0">
                          {Number.isFinite(center.distance_meters)
                            ? `${(center.distance_meters / 1000).toFixed(1)} km`
                            : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Live Map with OSRM Route & Pin Pick */}
              <div className="lg:col-span-6 space-y-2">
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="font-semibold flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#1D63FF]" />
                    Live Road Route Preview
                  </span>
                  <span className="text-[11px] opacity-75">
                    Tip: Click anywhere on the map to adjust your pin
                  </span>
                </div>
                <HospitalMap
                  hospitals={candidateCenters}
                  position={position}
                  focusedHospitalId={selectedCenter?.id || null}
                  onSelectHospital={(center) => setSelectedId(center.id)}
                  onRouteComputed={setRouteInfo}
                  allowMapPick={true}
                  onPickPosition={([lat, lng]) => void handleSelectCoordinates(lat, lng)}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
