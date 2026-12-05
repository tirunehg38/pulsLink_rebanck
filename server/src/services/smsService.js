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
const BASE_INTERVAL_MS = 5000;
const MAX_BACKOFF_MS = 60000;
const QUERY_TIMEOUT_MS = 30000;
let running = false;
let failures = 0;
let retryAt = 0;
let missingOutbox = false;
let worker;

function isMissingOutbox(error) {
  // PostgREST also reports a missing RPC when migrations have not been applied.
  return ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error?.code);
}
function isConnectionError(error) {
  const description = [error?.code, error?.message, error?.details,
    error?.cause?.code, error?.cause?.message].filter(Boolean).join(' ');
  return /fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|abort|timeout/i.test(description);
}
async function queueQuery(name, parameters) {
  const { data, error } = await db.rpc(name, parameters)
    .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
  if (error) throw error;
  return data;
}
function pauseQueue(error) {
  // No raw Supabase errors: they can contain request details or credentials.
  if (isMissingOutbox(error)) {
    if (!missingOutbox) console.warn('[SMS Queue] Outbox table not found. Waiting for migration.');
    missingOutbox = true;
    retryAt = Date.now() + MAX_BACKOFF_MS;
    return;
  }
  missingOutbox = false;
  failures = Math.min(failures + 1, 5);
  const delay = Math.min(BASE_INTERVAL_MS * 2 ** (failures - 1), MAX_BACKOFF_MS);
  retryAt = Date.now() + delay;
  if (isConnectionError(error)) {
    const causeErr = error?.cause?.errors?.[0] || error?.cause;
    const reason = causeErr?.message || causeErr?.code || error?.details || error?.message || error?.code || 'Connection failed';
    console.warn(`[SMS Queue] Network/Database connection unavailable. Retrying in ${delay / 1000}s...`, { reason });
  } else {
    const reason = error?.message || error?.code || 'Query failed';
    console.warn(`[SMS Queue] Database query failed. Retrying in ${delay / 1000}s...`, { reason });
  }
}

export async function drainSmsQueue() {
  // Controller-triggered drains must respect the same circuit as scheduled polls.
  if (running || Date.now() < retryAt) return;
  running = true;
  try {
    // The baseline uses dispatch_sms_outbox.state = 'queued' (not status =
    // 'pending'). This RPC atomically claims queued and expired in-flight jobs.
    const jobs = await queueQuery('claim_dispatch_sms');
    for (const job of jobs || []) {
      let sent = false;
      try {
        await sendSms(job.phone_number, job.message, job.id);
        sent = true;
      } catch {
        console.warn('[SMS Queue] SMS delivery failed; job scheduled for retry.', { jobId: job.id });
      }
      // An acknowledgement failure is a queue outage, not a gateway failure.
      // Leave the claim intact so the database lease controls redelivery.
      await queueQuery('finish_dispatch_sms', { p_id: job.id, p_sent: sent });
      if (sent && (process.env.SMS_PROVIDER || 'mock') === 'mock') {
        console.info('[SMS Queue] Mock dispatch processed.', { jobId: job.id, kind: job.kind });
      }
    }
    failures = 0;
    missingOutbox = false;
    retryAt = 0;
  } catch (error) {
    pauseQueue(error);
  } finally {
    running = false;
  }
}

export function startSmsWorker() {
  if (worker) return worker;
  let stopped = false;
  let timer;
  const handle = {
    stop() {
      stopped = true;
      clearTimeout(timer);
      if (worker === handle) worker = undefined;
    }
  };
  worker = handle;
  async function poll() {
    try {
      await drainSmsQueue();
    } finally {
      if (!stopped) {
        // Schedule after completion, so slow requests cannot pile up polls.
        const delay = retryAt > Date.now() ? retryAt - Date.now() : BASE_INTERVAL_MS;
        timer = setTimeout(poll, delay);
        timer.unref();
      }
    }
  }
  void poll();
  return handle;
}
