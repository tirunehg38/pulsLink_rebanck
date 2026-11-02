import axios from 'axios';
import { supabaseAdmin as db } from '../config/supabaseAdmin.js';

export async function sendSms(to, text, id) {
  const provider = process.env.SMS_PROVIDER || 'mock';
  if (provider === 'mock') {
    if (process.env.NODE_ENV === 'production') throw new Error('Configure a live SMS provider in production');
    return { id: `mock-${id}` };
  }
  if (provider === 'twilio') {
    const { data } = await axios.post(
      `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
      new URLSearchParams({ To: to, From: process.env.SMS_FROM, Body: text }),
      { auth: { username: process.env.TWILIO_ACCOUNT_SID, password: process.env.TWILIO_AUTH_TOKEN }, timeout: 10000 }
    );
    return { id: data.sid };
  }
  if (provider === 'afromessage') {
    const { data } = await axios.post('https://api.afromessage.com/api/send',
      { to, message: text, from: process.env.SMS_FROM, sender: process.env.SMS_SENDER },
      { headers: { Authorization: `Bearer ${process.env.AFROMESSAGE_TOKEN}` }, timeout: 10000 });
    if (data.acknowledge !== 'success') throw new Error('SMS gateway rejected message');
    return { id: data.response?.message_id };
  }
  throw new Error('Unsupported SMS provider');
}
let running = false;
export async function drainSmsQueue() {
  if (running) return;
  running = true;
  try {
    const { data: jobs, error } = await db.rpc('claim_dispatch_sms');
    if (error) throw error;
    for (const job of jobs || []) {
      try {
        await sendSms(job.phone_number, job.message, job.id);
        const { error: finishError } = await db.rpc('finish_dispatch_sms', { p_id: job.id, p_sent: true });
        if (finishError) throw finishError;
      } catch (error) {
        console.error('SMS job failed', { jobId: job.id, code: error.code || 'SMS_ERROR' });
        const { error: retryError } = await db.rpc('finish_dispatch_sms', { p_id: job.id, p_sent: false });
        if (retryError) console.error('SMS retry update failed', { jobId: job.id });
      }
    }
  } catch (error) {
    console.error('SMS queue failed', { code: error.code || 'QUEUE_ERROR' });
  } finally { running = false; }
}
export function startSmsWorker() {
  void drainSmsQueue();
  const timer = setInterval(() => { void drainSmsQueue(); }, 5000);
  timer.unref();
  return timer;
}
