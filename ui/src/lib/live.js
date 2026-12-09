/*
 * live.js — the API client and the live state hook.
 *
 * useLive() opens /ws, takes the hello snapshot, and applies every event to one state object:
 *   { connected, meta, device, tags: [..], alarms: { active, catalog }, faults: { active, random },
 *     scenarios: { defined, running }, postings: { defined, status, history }, clients, groups, model, log: [..] }
 * Tag history for sparklines is kept outside React state (historyRef) to avoid re-rendering on it.
 */
import { useEffect, useReducer, useRef } from 'react';

/* SIM_API_TOKEN: a simulator started with it refuses writes without the token. The UI asks once and keeps it in
   this browser (per simulator address); a refused token is asked for again. */
/* Where this page is served from: '' when the simulator serves it on its own port, or the path prefix a proxy put it under
   (the launch panel's /probe/<port>/, so every simulator's page is reachable through the panel's one port). The UI is
   built with relative asset paths (vite base './'); its API and WebSocket calls go through url() and wsUrl(). */
export const BASE = typeof location !== 'undefined' ? location.pathname.replace(/[^/]*$/, '').replace(/\/$/, '') : '';
export const url = p => (typeof p === 'string' && p.startsWith('/') ? BASE + p : p);
export const wsUrl = p => `${typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss' : 'ws'}://${typeof location !== 'undefined' ? location.host : 'localhost'}${url(p)}`;
const TOKEN_KEY = 'simApiToken:' + (typeof location !== 'undefined' ? location.host + BASE : '');
export const authHeaders = () => { try { const t = localStorage.getItem(TOKEN_KEY); return t ? { 'x-sim-token': t } : {}; } catch { return {}; } };
function askToken(again) {
  if (typeof window === 'undefined' || typeof window.prompt !== 'function') { return false; }
  const t = window.prompt(again ? 'That token was refused. API token for this simulator (SIM_API_TOKEN):' : 'This simulator needs its API token for changes (SIM_API_TOKEN):');
  if (!t) { return false; }
  try { localStorage.setItem(TOKEN_KEY, t.trim()); } catch { return false; }
  return true;
}

export async function api(method, path, body, type = 'application/json', retried = false) {
  const r = await fetch(url(path), {
    method,
    headers: { ...(body !== undefined ? { 'content-type': type } : {}), ...(method === 'GET' ? {} : authHeaders()) },
    body: body === undefined ? undefined : (type === 'application/json' ? JSON.stringify(body) : body)
  });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  if (r.status === 401 && json?.code === 'token' && !retried && askToken(Object.keys(authHeaders()).length > 0)) {
    return api(method, path, body, type, true);
  }
  if (!r.ok) {
    const e = new Error(json?.error || r.statusText);
    e.details = json?.details; e.status = r.status;
    throw e;
  }
  return json;
}

const HISTORY = 60;
const LOG_MAX = 1000;

function reducer(s, a) {
  switch (a.type) {
    case 'connected': return { ...s, connected: a.value };
    case 'hello': return { ...s, ...fromSnapshot(a.snapshot), meta: a.meta, log: s.log };
    case 'snapshot': return { ...s, ...fromSnapshot(a.snapshot) };
    case 'values': {
      const idx = new Map(s.tags.map((t, i) => [t.id, i]));
      const tags = s.tags.slice();
      for (const v of a.data) { const i = idx.get(v.id); if (i !== undefined) { tags[i] = { ...tags[i], value: v.value, quality: v.quality, ts: v.ts }; } }
      return { ...s, tags };
    }
    case 'structure': {
      if (a.data.op === 'reload' && a.snapshot) { return { ...s, ...fromSnapshot(a.snapshot) }; }
      const t = a.data.tag;
      if (!t) { return s; }
      if (a.data.op === 'add') { return { ...s, tags: [...s.tags, t] }; }
      if (a.data.op === 'update') { return { ...s, tags: s.tags.map(x => (x.id === t.id ? { ...x, ...t } : x)) }; }
      if (a.data.op === 'remove') { return { ...s, tags: s.tags.filter(x => x.id !== t.id) }; }
      return s;
    }
    case 'device': return { ...s, device: a.data };
    case 'settings': return { ...s, settings: a.data };
    case 'alarm': return { ...s, alarms: { ...s.alarms, active: a.active } };
    case 'fault': return { ...s, faults: { ...s.faults, active: a.active } };
    case 'scenario': return { ...s, scenarios: { ...s.scenarios, running: a.running } };
    case 'posting': return { ...s, postings: a.postings };
    case 'client': case 'clients': return { ...s, clients: a.clients };
    case 'log': { const log = s.log.length >= LOG_MAX ? s.log.slice(-LOG_MAX + 1) : s.log.slice(); log.push(a.data); return { ...s, log }; }
    case 'clearLog': return { ...s, log: [] };
    default: return s;
  }
}

function fromSnapshot(sn) {
  return {
    device: sn.device, tags: sn.tags, groups: sn.groups, model: sn.model, settings: sn.settings || {},
    alarms: sn.alarms, faults: sn.faults, scenarios: sn.scenarios, clients: sn.clients, app: sn.app,
    postings: sn.postings || { defined: [], status: [], history: [] }
  };
}

const INITIAL = { connected: false, meta: null, device: null, tags: [], groups: [], model: null, alarms: { active: [], catalog: [] }, faults: { active: [], random: [] }, scenarios: { defined: [], running: [] }, postings: { defined: [], status: [], history: [] }, clients: [], log: [] };

export function useLive() {
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const historyRef = useRef(new Map());

  useEffect(() => {
    let ws, stop = false, retry = null;
    const push = (id, value) => {
      const n = typeof value === 'number' ? value : (typeof value === 'boolean' ? (value ? 1 : 0) : NaN);
      if (!Number.isFinite(n)) { return; }
      const h = historyRef.current.get(id) || [];
      h.push(n); if (h.length > HISTORY) { h.shift(); }
      historyRef.current.set(id, h);
    };
    const connect = () => {
      ws = new WebSocket(wsUrl('/ws'));
      ws.onopen = () => dispatch({ type: 'connected', value: true });
      ws.onclose = () => { dispatch({ type: 'connected', value: false }); if (!stop) { retry = setTimeout(connect, 1500); } };
      ws.onmessage = ev => {
        const m = JSON.parse(ev.data);
        if (m.type === 'hello') { for (const t of m.snapshot.tags) { push(t.id, t.value); } dispatch({ type: 'hello', meta: m.meta, snapshot: m.snapshot }); return; }
        if (m.type === 'values') { for (const v of m.data) { push(v.id, v.value); } }
        if (m.type === 'config') { return; }
        dispatch(m);
      };
    };
    connect();
    /* the WebSocket only announces connects and disconnects; request counters (the gateway heartbeat) are re-read every 2 s */
    const poll = setInterval(async () => {
      if (document.hidden) { return; }
      try { dispatch({ type: 'clients', clients: await api('GET', '/api/clients') }); } catch { /* offline: the socket shows it */ }
    }, 2000);
    return () => { stop = true; clearTimeout(retry); clearInterval(poll); ws?.close(); };
  }, []);

  /* the snapshot is re-read after edits the WebSocket does not carry in full (groups, catalogs, scenarios) */
  const refresh = async () => dispatch({ type: 'snapshot', snapshot: await api('GET', '/api/snapshot') });
  return { state, historyRef, refresh, clearLog: () => dispatch({ type: 'clearLog' }) };
}
