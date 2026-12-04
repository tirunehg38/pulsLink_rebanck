import React, { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDonorPortal } from './portalContext.js';
const questions = [
  [['chronicIllness', 'Do you have any chronic illness?'], ['medication', 'Are you currently taking medication?'], ['recentDonation', 'Have you donated blood in the last 3 months?']],
  [['feelingUnwell', 'Are you currently feeling unwell?'], ['recentTravel', 'Have you recently travelled outside your usual area?']],
  [['recentProcedure', 'Have you recently had surgery or another medical procedure?']]
];
export default function HealthScreeningPage() {
  const { records, mutate, busy } = useDonorPortal();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [consent, setConsent] = useState(false);
  const [started, setStarted] = useState(false);
  const labels = ['Health Info', 'Lifestyle', 'Medical', 'Review'];
  async function submit(event) {
    event.preventDefault();
    if (await mutate(() => api.post('/api/donors/me/screenings', { answers, consent }), 'Questionnaire submitted for staff review. This does not establish donation eligibility.')) { setStarted(false); setStep(0); setAnswers({}); setConsent(false); }
  }
  const screeningStatus = records?.screening?.status;
  const screeningTitle = screeningStatus === 'cleared'
    ? 'Cleared by Blood Bank Staff'
    : screeningStatus === 'deferred'
      ? 'Deferred by Blood Bank Staff'
      : 'Submitted for staff review';
  return <><div className="portal-page-title"><h1>Health Screening</h1><p>Complete your health questionnaire for donation staff to review.</p></div>{!started && records?.screening && <section className="donor-detail"><ClipboardCheck size={35} /><h2>{screeningTitle}</h2><p>Last submitted: {new Date(records.screening.created_at).toLocaleString()}</p>{records.screening.review_notes && <p><strong>Staff note:</strong> {records.screening.review_notes}</p>}<p>Your questionnaire has been saved. Final eligibility is determined at the blood bank.</p><button className="donor-primary" onClick={() => setStarted(true)}>Complete a new questionnaire</button></section>}
    {(started || !records?.screening) && <><ol className="portal-steps">{labels.map((label, index) => <li key={label} className={step === index ? 'active' : ''}><span>{index + 1}</span>{label}</li>)}</ol><form className="portal-screening" onSubmit={submit}><h2>{step === 3 ? 'Review your answers' : ['General Health Information','Lifestyle & Wellbeing','Medical Information'][step]}</h2>{step < 3 ? questions[step].map(([key, question]) => <fieldset className="portal-question" key={key}><legend>{question}</legend><div>{[true,false].map(value => <label key={String(value)}><input required type="radio" name={key} checked={answers[key] === value} onChange={() => setAnswers(previous => ({ ...previous, [key]: value }))} />{value ? 'Yes' : 'No'}</label>)}</div></fieldset>) : <><dl className="portal-review">{questions.flat().map(([key, question]) => <React.Fragment key={key}><dt>{question}</dt><dd>{answers[key] ? 'Yes' : 'No'}</dd></React.Fragment>)}</dl><label className="portal-consent"><input required type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />I confirm these answers are accurate and consent to storing them for donation staff review.</label><p>This questionnaire supports staff assessment and does not automatically clear you to donate.</p></>}<div className="portal-form-actions"><button type="button" className="donor-secondary" onClick={() => step > 0 ? setStep(step - 1) : (setAnswers({}), setConsent(false))}>{step > 0 ? 'Back' : 'Clear'}</button>{step < 3 ? <button key="next" type="button" className="donor-primary" disabled={!questions[step].every(([key]) => typeof answers[key] === 'boolean')} onClick={() => setStep(step + 1)}>Next →</button> : <button key="submit" className="donor-primary" disabled={busy || !consent || !records}>Submit for review</button>}</div></form></>}
  </>;
}
