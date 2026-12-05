import React, { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { bloodTypes } from './useHospitalOperations.js';
import { useTheme } from '../../context/ThemeContext.jsx';

export default function HospitalDialogs({
  dialog,
  onClose,
  hospitalId,
  hospitalName,
  busy,
  mutate,
  notice,
  onCreated
}) {
  const { darkMode } = useTheme();
  const [bloodType, setBloodType] = useState(dialog.bloodType || 'O-');
  const [units, setUnits] = useState(1);
  const [urgency, setUrgency] = useState('critical');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [reviewed, setReviewed] = useState(false);

  const response = dialog.response;
  const name = response?.donors?.profiles?.full_name || 'Donor';

  async function submit(event) {
    event.preventDefault();
    let action;
    let message;
    if (dialog.kind === 'create') {
      action = async () => {
        const result = await api.post('/api/alerts', {
          hospitalId,
          bloodType,
          unitsNeeded: units,
          urgency,
          notes
        });
        onCreated?.(result);
        return result;
      };
      message = 'Emergency dispatch processed. See the dispatch list for its current status.';
    } else if (dialog.kind === 'verify') {
      action = () =>
        api.post(`/api/alerts/${response.alert_id}/confirm-donation`, {
          donorId: response.donor_id,
          unitsDonated: units
        });
      message = 'Donation confirmed and credited to inventory.';
    } else if (dialog.kind === 'no-show') {
      action = () =>
        api.post(`/api/alerts/${response.alert_id}/no-show`, {
          donorId: response.donor_id
        });
      message = 'Donor marked as no-show. The dispatch has been reopened.';
    } else {
      action = () =>
        api.patch(`/api/alerts/${dialog.alert.id}/cancel`, {
          reason: reason || 'Cancelled by hospital staff.'
        });
      message = 'Dispatch cancelled.';
    }
    if (await mutate(action, message)) onClose();
  }

  const title = {
    create: 'Create Emergency Dispatch',
    verify: 'Verify Donation',
    'no-show': 'Confirm Donor No-show',
    cancel: 'Cancel Dispatch'
  }[dialog.kind];

  return (
    <div
      className="portal-modal-backdrop backdrop-blur-md bg-slate-950/60"
      onClick={() => !busy && onClose()}
    >
      <section
        className="portal-modal hospital-dialog pl-modal-pop rounded-3xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hospital-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="portal-close"
          disabled={busy}
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X />
        </button>
        <h2 id="hospital-dialog-title">{title}</h2>
        <p>{hospitalName}</p>

        <form className="portal-form" onSubmit={submit}>
          {notice && (
            <div className="donor-notice" role="status">
              {notice}
            </div>
          )}

          {dialog.kind === 'create' ? (
            <>
              <div>
                <span className="block text-[13px] font-semibold mb-2">Blood type</span>
                <div className="grid grid-cols-4 gap-2">
                  {bloodTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setBloodType(type)}
                      className={`py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                        bloodType === type
                          ? 'bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] text-white border-transparent shadow-sm'
                          : darkMode
                            ? 'bg-[#090D16] border-slate-700 text-slate-300 hover:border-slate-500'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <label>
                Units required
                <input
                  type="number"
                  min="1"
                  max="1000"
                  required
                  value={units}
                  onChange={(event) => setUnits(Number(event.target.value))}
                />
              </label>

              <div>
                <span className="block text-[13px] font-semibold mb-2">Urgency level</span>
                <div className="grid grid-cols-4 gap-2">
                  {['critical', 'high', 'medium', 'low'].map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setUrgency(level)}
                      className={`py-2 rounded-xl border text-xs font-bold capitalize transition-all cursor-pointer ${
                        urgency === level
                          ? level === 'critical'
                            ? 'bg-red-600 text-white border-transparent shadow-sm'
                            : 'bg-[#1D63FF] text-white border-transparent shadow-sm'
                          : darkMode
                            ? 'bg-[#090D16] border-slate-700 text-slate-300 hover:border-slate-500'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <label>
                Clinical notes
                <textarea
                  maxLength={2000}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Department and clinical requirements"
                />
              </label>
            </>
          ) : dialog.kind === 'cancel' ? (
            <>
              <p>This will stop matching and queued dispatch messages.</p>
              <label>
                Cancellation reason
                <textarea
                  maxLength={2000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <div className="hospital-verification-details">
                <strong>{name}</strong>
                <span>Blood type: {response.donors?.blood_type}</span>
                <span>Request: {response.alert_id}</span>
              </div>
              {dialog.kind === 'verify' ? (
                <>
                  <label>
                    Confirmed units donated
                    <input
                      type="number"
                      min="1"
                      max="10"
                      required
                      value={units}
                      onChange={(event) => setUnits(Number(event.target.value))}
                    />
                  </label>
                  <label className="hospital-confirm-check">
                    <input
                      type="checkbox"
                      checked={reviewed}
                      onChange={(event) => setReviewed(event.target.checked)}
                      required
                    />
                    I verified this donor’s identity and completed donation against the hospital record.
                  </label>
                </>
              ) : (
                <p>Only mark this donor as a no-show after confirming that they did not attend.</p>
              )}
            </>
          )}

          <div className="portal-form-actions">
            <button
              type="button"
              className="donor-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Back
            </button>
            <button className="donor-primary" disabled={busy}>
              {busy
                ? 'Saving…'
                : dialog.kind === 'create'
                  ? 'Dispatch Emergency Call'
                  : 'Confirm'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
