import { useEffect, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { api } from '../../lib/api.js';
import { coordinates } from '../../lib/hospitalCoordinates.js';

const EMBED_URL = 'https://www.google.com/maps/embed?pb=!1m16!1m12!1m3!1d109751.96821801181!2d37.406231433077956!3d11.617507320009429!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!2m1!1shospitals%20in%20ethiopia!5e1!3m2!1sen!2set!4v1794173857609!5m2!1sen!2set';

export default function HospitalNetworkMap({ hospitals = [], directoryAvailable = false, operations, inventory, updatedAt }) {
  const [selectedId, setSelectedId] = useState('');
  const [stock, setStock] = useState(null);
  const [stockError, setStockError] = useState('');
  const hospital = hospitals.find(item => item.id === selectedId);
  const assigned = hospital && hospital.id === operations?.hospital.id;
  useEffect(() => {
    if (!selectedId || assigned) return;
    let cancelled = false;
    api.get(`/api/hospitals/${selectedId}/stock`).then(result => {
      if (!cancelled) setStock({ id: selectedId, inventory: result.inventory });
    }).catch(() => { if (!cancelled) setStockError('Inventory unavailable. Select the hospital again to retry.'); });
    return () => { cancelled = true; };
  }, [selectedId, assigned, updatedAt]);
  const values = assigned ? inventory : stock?.id === selectedId ? stock.inventory : null;
  const point = hospital ? coordinates(hospital) : null;
  const mapsQuery = point ? point.join(',') : hospital ? `${hospital.name}, Ethiopia` : '';
  const stats = [
    ['Registered hospitals', directoryAvailable ? hospitals.length : 'Unavailable'],
    ['Active hospitals', 'Unavailable'],
    ['Hospitals with blood stock', 'Unavailable'],
    ['Emergency dispatches', operations ? operations.alerts.length : 'Unavailable']
  ];
  return <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-sm">
    <div className="space-y-4 p-4 sm:p-5">
      <div><h2 className="flex items-center gap-2 text-lg font-bold"><MapPin size={21} className="text-blue-600" />Hospital Network Map</h2><p className="mt-1 text-sm text-slate-500">Explore hospitals and healthcare facilities across Ethiopia</p></div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map(([label, value]) => <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-lg font-semibold">{value}</dd></div>)}</dl>
      <p className="text-xs text-slate-500">Dispatch count covers {operations?.hospital.name || 'the assigned hospital'} and all recorded statuses. Network activity and stock totals are not provided by the current API.</p>
      <label className="block text-sm font-semibold">Explore a registered hospital
        <select className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" value={hospital ? selectedId : ''} disabled={!directoryAvailable} onChange={event => { setSelectedId(event.target.value); setStock(null); setStockError(''); }}>
          <option value="">Select a hospital</option>{hospitals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {!directoryAvailable && <p role="status" className="text-sm text-slate-500">Hospital directory unavailable. Use the dashboard refresh to retry.</p>}
      {hospital && <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-4" aria-live="polite">
        <h3 className="font-semibold">{hospital.name}</h3><p className="mt-1 text-sm text-slate-600">Address: {hospital.address || 'Not recorded'}</p>
        <h4 className="mt-3 text-sm font-semibold">Available blood inventory</h4>
        {values ? <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(values).map(([type, units]) => <div key={type} className="rounded border border-blue-100 bg-white px-3 py-2 text-sm"><dt className="font-semibold">{type}</dt><dd>{units} units</dd></div>)}</dl> : <p role="status" className="mt-1 text-sm text-slate-500">{stockError || (assigned ? 'Inventory unavailable' : 'Loading inventory…')}</p>}
        <a className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 underline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`} target="_blank" rel="noopener noreferrer">{point ? 'Open location in Google Maps' : 'Search hospital in Google Maps'}<ExternalLink size={15} /></a>
      </div>}
    </div>
    <iframe title="Hospital Network Map — hospitals in Ethiopia" src={EMBED_URL} className="block h-[360px] w-full border-0 sm:h-[450px] lg:h-[500px]" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
    <p className="p-4 text-xs leading-relaxed text-slate-500">Google Maps shows a predefined hospital search area. Selecting a registered hospital displays its details above; it does not move this map. Custom network markers and emergency routing are not available.</p>
  </div>;
}
