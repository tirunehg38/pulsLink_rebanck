import React, { useState } from 'react';
import { Check, ClipboardCheck, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
import { useTheme } from '../../context/ThemeContext.jsx';

const QUESTIONS = [
  [
    ['chronicIllness', 'Do you have any chronic illness?'],
    ['medication', 'Are you currently taking medication?'],
    ['recentDonation', 'Have you donated blood in the last 3 months?']
  ],
  [
    ['feelingUnwell', 'Are you currently feeling unwell?'],
    ['recentTravel', 'Have you recently travelled outside your usual area?']
  ],
  [['recentProcedure', 'Have you recently had surgery or another medical procedure?']]
];

const STEP_LABELS = ['Health Info', 'Lifestyle', 'Medical', 'Review'];

export default function HealthScreeningPage() {
  const { records, mutate, busy } = useDonorPortal();
  const { darkMode } = useTheme();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [consent, setConsent] = useState(false);
  const [started, setStarted] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (
      await mutate(
        () => api.post('/api/donors/me/screenings', { answers, consent }),
        'Questionnaire submitted for staff review. This does not establish donation eligibility.'
      )
    ) {
      setStarted(false);
      setStep(0);
      setAnswers({});
      setConsent(false);
    }
  }

  const screeningStatus = records?.screening?.status;
  const screeningTitle =
    screeningStatus === 'cleared'
      ? 'Cleared by Blood Bank Staff'
      : screeningStatus === 'deferred'
        ? 'Deferred by Blood Bank Staff'
        : 'Submitted for staff review';

  const progressPct = ((step + 1) / STEP_LABELS.length) * 100;
  const flaggedCount = Object.values(answers).filter(Boolean).length;

  return (
    <>
      <div className="portal-page-title">
        <h1>Health Screening</h1>
        <p>Complete your health questionnaire for donation staff to review.</p>
      </div>

      {!started && records?.screening && (
        <section className="donor-detail space-y-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                screeningStatus === 'cleared'
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : screeningStatus === 'deferred'
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-blue-500/15 text-[#1D63FF]'
              }`}
            >
              {screeningStatus === 'cleared' ? (
                <ShieldCheck size={24} />
              ) : screeningStatus === 'deferred' ? (
                <ShieldAlert size={24} />
              ) : (
                <ClipboardCheck size={24} />
              )}
            </div>
            <div>
              <h2 style={{ margin: 0 }}>{screeningTitle}</h2>
              <small className="opacity-75">
                Last submitted: {new Date(records.screening.created_at).toLocaleString()}
              </small>
            </div>
          </div>

          {records.screening.review_notes && (
            <p className="p-3 rounded-xl bg-blue-50/70 dark:bg-slate-800/70 text-xs">
              <strong>Staff note:</strong> {records.screening.review_notes}
            </p>
          )}
          <p>Your questionnaire has been saved. Final eligibility is determined at the blood bank.</p>
          <button className="donor-primary" onClick={() => setStarted(true)}>
            Complete a new questionnaire
          </button>
        </section>
      )}

      {(started || !records?.screening) && (
        <div className="max-w-[850px] space-y-4">
          {/* Interactive Progress Stepper */}
          <div className="space-y-3">
            <ol className="portal-steps" style={{ margin: '10px 0 8px' }}>
              {STEP_LABELS.map((label, index) => {
                const completed = index < step;
                const active = index === step;
                return (
                  <li key={label} className={active || completed ? 'active' : ''}>
                    <button
                      type="button"
                      disabled={index > step}
                      onClick={() => index < step && setStep(index)}
                      className="flex flex-col items-center gap-2 bg-transparent border-0 cursor-pointer disabled:cursor-default"
                    >
                      <span>{completed ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : index + 1}</span>
                      {label}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className={`h-1.5 rounded-full overflow-hidden ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#1D63FF] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <form className="portal-screening" onSubmit={submit}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <h2 style={{ margin: 0 }}>
                {step === 3
                  ? 'Review your answers'
                  : ['General Health Information', 'Lifestyle & Wellbeing', 'Medical Information'][step]}
              </h2>
              {step === 3 && (
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    flaggedCount === 0
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {flaggedCount === 0 ? 'All responses clear' : `${flaggedCount} item(s) for staff review`}
                </span>
              )}
            </div>

            {step < 3 ? (
              QUESTIONS[step].map(([key, question]) => (
                <fieldset className="portal-question" key={key}>
                  <legend>{question}</legend>
                  <div className="flex items-center gap-2">
                    {[true, false].map((value) => {
                      const selected = answers[key] === value;
                      return (
                        <label
                          key={String(value)}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-semibold cursor-pointer transition-all ${
                            selected
                              ? 'bg-[#1D63FF] text-white border-transparent shadow-sm'
                              : darkMode
                                ? 'bg-[#090D16] border-slate-700 text-slate-300 hover:border-slate-500'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <input
                            required
                            type="radio"
                            name={key}
                            checked={selected}
                            onChange={() => setAnswers((previous) => ({ ...previous, [key]: value }))}
                            className="sr-only"
                          />
                          {value ? 'Yes' : 'No'}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))
            ) : (
              <>
                <dl className="portal-review">
                  {QUESTIONS.flat().map(([key, question]) => (
                    <React.Fragment key={key}>
                      <dt>{question}</dt>
                      <dd>{answers[key] ? 'Yes' : 'No'}</dd>
                    </React.Fragment>
                  ))}
                </dl>
                <label className="portal-consent">
                  <input
                    required
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  I confirm these answers are accurate and consent to storing them for donation staff review.
                </label>
                <p>This questionnaire supports staff assessment and does not automatically clear you to donate.</p>
              </>
            )}

            <div className="portal-form-actions">
              <button
                type="button"
                className="donor-secondary"
                onClick={() =>
                  step > 0 ? setStep(step - 1) : (setAnswers({}), setConsent(false))
                }
              >
                {step > 0 ? 'Back' : 'Clear'}
              </button>
              {step < 3 ? (
                <button
                  key="next"
                  type="button"
                  className="donor-primary"
                  disabled={!QUESTIONS[step].every(([key]) => typeof answers[key] === 'boolean')}
                  onClick={() => setStep(step + 1)}
                >
                  Next →
                </button>
              ) : (
                <button key="submit" className="donor-primary" disabled={busy || !consent || !records}>
                  Submit for review
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </>
  );
}
