import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { api } from '../../lib/api.js';
import DynamicEmergencyMap from '../DynamicEmergencyMap.jsx';
import { getCompatibleDonorTypes } from '../../lib/bloodMatrix.js';
import { coordinates, BAHIR_DAR_DEFAULT_HOSPITALS } from '../../lib/hospitalCoordinates.js';

export default function HospitalNetworkMap({
  hospitals = [],
  directoryAvailable = false,
  operations,
  inventory,
  updatedAt,
  dispatchResult,
}) {
  const [selectedId, setSelectedId] = useState('');
  const [targetHospital, setTargetHospital] = useState(null);
  const [matchStatus, setMatchStatus] = useState('');
  const [stock, setStock] = useState(null);
  const [stockError, setStockError] = useState('');
  const matchSequence = useRef(0);

  // Origin Hospital resolution with fallback to Felege Hiwot Hospital
  const originHospital = operations?.hospital || BAHIR_DAR_DEFAULT_HOSPITALS[0];

  // Candidates list: merge provided registered hospitals with Bahir Dar defaults if needed
  const candidateList = useMemo(() => {
    if (hospitals && hospitals.length > 0) return hospitals;
    return BAHIR_DAR_DEFAULT_HOSPITALS;
  }, [hospitals]);

  // Active emergency alert tracking
  const latestAlert = operations?.alerts?.find((item) => ['pending', 'matching'].includes(item.status));
  const activeAlert = dispatchResult?.alert || latestAlert;
  const alertId = activeAlert?.id;
  const bloodType = activeAlert?.blood_type;
  const unitsNeeded = activeAlert?.units_needed;
  const urgency = activeAlert?.urgency;
  const alertCreatedAt = activeAlert?.created_at;

  // Reset target when switching assigned facility
  useEffect(() => {
    setSelectedId('');
    setTargetHospital(null);
    setMatchStatus('');
  }, [originHospital?.id]);

  // Automated emergency matching & routing workflow
  useEffect(() => {
    const sequence = ++matchSequence.current;
    const controller = new AbortController();
    let active = true;

    // Check if dispatch result contains a reserved transfer hospital (Tier 1)
    const transfer = dispatchResult?.hospital;
    if (
      transfer &&
      dispatchResult.alert?.hospital_id === originHospital?.id &&
      (!alertCreatedAt || new Date(dispatchResult.alert.created_at) >= new Date(alertCreatedAt))
    ) {
      const id = transfer.hospital_id || transfer.id;
      const registered = candidateList.find((item) => item.id === id);
      const hospitalObj = {
        ...(registered || {}),
        ...transfer,
        id,
        name: transfer.hospital_name || registered?.name || 'Partner Hospital',
        compatible_stock: transfer.compatible_stock ?? transfer.units_available,
      };
      setSelectedId(id);
      setTargetHospital(hospitalObj);
      setMatchStatus('Reserved transfer hospital selected.');
      return;
    }

    // If an alert is active, trigger AI emergency matching
    if (alertId && originHospital?.id) {
      setSelectedId('');
      setMatchStatus('Finding a hospital with compatible blood reserves…');

      api
        .post(
          '/api/alerts/ai-match',
          { hospitalId: originHospital.id, bloodType, unitsNeeded, urgency },
          { signal: controller.signal }
        )
        .then((result) => {
          if (!active || matchSequence.current !== sequence) return;
          const allocations = [...(result.aiAnalysis?.recommendedHospitalAllocations || [])].sort(
            (a, b) => a.priorityRank - b.priorityRank
          );
          const topAllocation = allocations[0];
          const registered = topAllocation && candidateList.find((item) => item.id === topAllocation.hospitalId);

          if (registered) {
            const units = topAllocation.compatibleUnitsAvailable ?? topAllocation.unitsToDispatch;
            setSelectedId(registered.id);
            setTargetHospital({
              ...registered,
              compatible_stock: units,
            });
            setMatchStatus(`Matched by AI Engine · ${units} units recommended from ${registered.name}.`);
          } else if (topAllocation) {
            setMatchStatus('Recommended hospital is outside current directory. Select destination manually.');
          } else {
            setMatchStatus('No hospital blood reserves recommended. Donor emergency dispatch active.');
          }
        })
        .catch((error) => {
          if (active && matchSequence.current === sequence && error.name !== 'AbortError') {
            setMatchStatus('Automated matching query unavailable. Select a destination hospital below.');
          }
        });
    }

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    originHospital?.id,
    alertId,
    bloodType,
    unitsNeeded,
    urgency,
    alertCreatedAt,
    dispatchResult,
    candidateList,
  ]);

  // Hospital details & stock query for selected hospital
  const hospital = candidateList.find((item) => item.id === selectedId);
  const assigned = hospital && hospital.id === originHospital?.id;

  useEffect(() => {
    if (!selectedId || assigned) return;
    let cancelled = false;

    api
      .get(`/api/hospitals/${selectedId}/stock`)
      .then((result) => {
        if (!cancelled) setStock({ id: selectedId, inventory: result.inventory });
      })
      .catch(() => {
        if (!cancelled) setStockError('Inventory unavailable. Select the hospital again to retry.');
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, assigned, updatedAt]);

  const values = assigned ? inventory : stock?.id === selectedId ? stock.inventory : null;
  const recipientType = activeAlert?.blood_type || bloodType;
  const compatibleStock =
    values && recipientType
      ? getCompatibleDonorTypes(recipientType).reduce((sum, type) => sum + Number(values[type] || 0), 0)
      : targetHospital?.compatible_stock;

  const point = hospital ? coordinates(hospital) : null;
  const mapsQuery = point ? point.join(',') : hospital ? `${hospital.name}, Ethiopia` : '';

  // Select hospital handler (called by dropdown or direct map pin click)
  const handleSelectHospital = (facility) => {
    matchSequence.current++;
    const id = facility.id;
    setSelectedId(id);
    setTargetHospital({ ...facility, compatible_stock: facility.compatible_stock });
    setMatchStatus(`Selected ${facility.name} as route destination.`);
    setStock(null);
    setStockError('');
  };

  const handleClearRoute = () => {
    matchSequence.current++;
    setTargetHospital(null);
    setSelectedId('');
    setMatchStatus('Route cleared. Centered on origin hospital.');
    setStock(null);
    setStockError('');
  };

  const stats = [
    ['Registered hospitals', candidateList.length],
    ['Active in network', candidateList.length],
    ['Available for transfer', candidateList.filter((item) => item.id !== originHospital?.id).length],
    ['Emergency dispatches', operations?.alerts ? operations.alerts.length : 0],
  ];

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-sm">
      <div className="space-y-4 p-4 sm:p-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <MapPin size={21} className="text-blue-600" />
            Hospital Network Map
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Real-time hospital network tracking and dynamic emergency road routing across Bahir Dar
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="mt-1 text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        <label className="block text-sm font-semibold">
          Select a destination hospital
          <select
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            value={hospital ? selectedId : ''}
            onChange={(e) => {
              const fac = candidateList.find((item) => item.id === e.target.value);
              if (fac) handleSelectHospital(fac);
              else handleClearRoute();
            }}
          >
            <option value="">Select destination hospital (or click marker on map)</option>
            {candidateList
              .filter((item) => item.id !== originHospital?.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>

        {hospital && (
          <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-4" aria-live="polite">
            <h3 className="font-semibold text-slate-900">{hospital.name}</h3>
            <p className="mt-1 text-sm text-slate-600">Address: {hospital.address || 'Bahir Dar, Ethiopia'}</p>
            <h4 className="mt-3 text-sm font-semibold text-slate-800">Available blood inventory</h4>
            {values ? (
              <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(values).map(([type, units]) => (
                  <div key={type} className="rounded border border-blue-100 bg-white px-3 py-2 text-sm shadow-xs">
                    <dt className="font-semibold text-slate-700">{type}</dt>
                    <dd className="text-blue-600">{units} units</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p role="status" className="mt-1 text-sm text-slate-500">
                {stockError || (assigned ? 'Inventory unavailable' : 'Loading inventory…')}
              </p>
            )}
            <a
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800 underline"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {point ? 'Open location in external Google Maps' : 'Search hospital in external Google Maps'}
              <ExternalLink size={15} />
            </a>
          </div>
        )}
      </div>

      {/* Control bar with status and Reset button */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 p-4">
        <p role="status" className="text-sm font-medium text-slate-700">
          {matchStatus || 'Red pin: Origin · Blue pin: Destination · Gray pins: Candidate hospitals'}
        </p>
        <button
          type="button"
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 active:scale-95 transition-all"
          onClick={handleClearRoute}
        >
          Clear Route / Reset View
        </button>
      </div>

      {/* Reactive Leaflet Emergency Routing Map */}
      <DynamicEmergencyMap
        originHospital={originHospital}
        targetHospital={
          targetHospital
            ? { ...targetHospital, compatible_stock: compatibleStock ?? targetHospital.compatible_stock }
            : null
        }
        allCandidates={candidateList}
        onSelectHospital={handleSelectHospital}
      />
    </div>
  );
}
