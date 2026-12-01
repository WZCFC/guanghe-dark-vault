(() => {
  'use strict';
  const full = 'https://guanghe-dark-vault.fc545123.chatgpt.site';
  const github = location.origin === 'https://wzcfc.github.io' && location.pathname.startsWith('/guanghe-dark-vault/');
  if ((!github && location.origin !== full) || !globalThis.crypto?.randomUUID) return;
  const endpoint = full + '/api/funnel';
  const prefix = 'vault-funnel-q:';
  const trafficKey = 'vault-funnel-traffic';
  const param = new URLSearchParams(location.search).get('traffic');
  let traffic = param === 'test' ? 'test' : 'live';
  try {
    if (param === 'test' || param === 'live') sessionStorage.setItem(trafficKey, param);
    traffic = sessionStorage.getItem(trafficKey) === 'test' ? 'test' : 'live';
  } catch {}
  if (navigator.webdriver) traffic = 'test';
  const pending = new Map();
  let visitor, timer, sending = false, retry = 1000, lastRoom = '';
  const early = [];

  function record(mode, run, steps) {
    if (!visitor) { early.push([mode, run, steps]); return; }
    for (const step of steps) {
      const event = { visitor, traffic, mode, run, step };
      const key = prefix + [traffic, visitor, mode, run, step].join(':');
      pending.set(key, event);
      try { localStorage.setItem(key, JSON.stringify(event)); } catch {}
    }
    schedule(100);
  }
  function schedule(delay) {
    if (!timer && !sending && pending.size) timer = setTimeout(() => { timer = null; void flush(); }, delay);
  }
  async function flush() {
    if (sending || !pending.size) return;
    sending = true;
    const batch = Array.from(pending.entries()).slice(0, 32);
    try {
      const response = await fetch(endpoint, { method: 'POST', credentials: 'omit', keepalive: true,
        referrerPolicy: 'no-referrer', body: JSON.stringify(batch.map(([, e]) => e)),
        signal: AbortSignal.timeout(12000) });
      if (response.status !== 204) throw new Error('pending');
      for (const [key] of batch) {
        pending.delete(key);
        try { localStorage.removeItem(key); } catch {}
      }
      retry = 250;
    } catch { retry = Math.min(60000, retry * 2); }
    finally { sending = false; schedule(retry); }
  }

  function solo(result, newReceipt, now) {
    const run = result.state.run;
    const receipt = result.report ?? newReceipt;
    const id = run?.trackingId ?? receipt?.trackingId;
    if (!id) return;
    const steps = [];
    if (result.effect === 'started') steps.push('start', 'enter1');
    if (result.effect === 'continued') steps.push('enter' + (run.index + 1));
    if (result.effect === 'revealed' || (receipt?.reason === 'limit' && !run)) {
      const outcomes = run?.outcomes ?? receipt.outcomes;
      steps.push('finish' + outcomes.length);
      if (Number.isInteger(outcomes.at(-1).bid)) steps.push('bid');
      if (outcomes.length === 3 && window.DarkVaultGame.participationProgress(outcomes, run.legacyEconomy).eligible) {
        steps.push('qualified3');
        if (window.DarkVaultGame.participationStatus(result.state, now).remaining) steps.push('awardable3');
      }
    }
    if (receipt && !run) {
      steps.push('settle');
      if (receipt.participation > 0) steps.push('paid');
    }
    if (steps.length) record('solo', id, steps);
  }

  function online(room) {
    if (!room.trackingId || room.phase === 'lobby') return;
    const own = room.players.find(p => p.seat === room.selfSeat);
    const stamp = [room.trackingId, room.phase, room.round, own?.submitted].join(':');
    if (!own || own.left || stamp === lastRoom) return;
    lastRoom = stamp;
    const steps = ['start', 'enter' + room.round];
    if (Number.isInteger(room.selfBid) || room.latest?.bids.some(b => b.seat === own.seat && Number.isInteger(b.bid))) steps.push('bid');
    if (room.latest) steps.push('finish' + room.latest.round);
    if (room.phase === 'done') steps.push('settle');
    record('online', room.trackingId, steps);
  }

  function initialize() {
    const idKey = 'vault-funnel-id:' + traffic;
    let id = crypto.randomUUID();
    try {
      id = localStorage.getItem(idKey) || id;
      localStorage.setItem(idKey, id);
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        try { pending.set(key, JSON.parse(localStorage.getItem(key))); } catch {}
      }
    } catch {}
    visitor = id;
    record('site', '', ['visit']);
    for (const args of early.splice(0)) record(...args);
  }
  window.DarkVaultFunnel = { solo, online };
  if (navigator.locks?.request) navigator.locks.request('vault-funnel-id', initialize).catch(initialize);
  else initialize();
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flush(); });
})();
