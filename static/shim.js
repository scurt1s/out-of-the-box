// The online judges' demo: answers /api/* from recorded responses (static/api.json) and replays the saved
// walk's render progress in place of the WebSocket. Only the built static copy loads this file.
(() => {
  if (!new URLSearchParams(location.search).has('demo')) {
    location.replace(location.pathname + '?demo' + location.hash);
    return;
  }
  const REPO = 'https://github.com/scurt1s/out-of-the-box';
  const NEEDS = `The online demo replays saved output only. This needs the real app: see the README at ${REPO}`;
  const ready = fetch('static/api.json').then(r => r.json());
  const realFetch = window.fetch.bind(window);
  const sockets = new Set();
  let started = null, timers = [];

  const keyOf = (method, url, body) => {
    const u = new URL(url, location.href);
    let k = `${method} ${u.pathname.slice(u.pathname.indexOf('/api/'))}${u.search}`;
    if (body) { try { const r = JSON.parse(body).route; if (r) k += '#' + (r.id || r); } catch (e) {} }
    return k;
  };
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const jobOf = f => JSON.parse(f.data).job;

  function startWalk(d) {
    started = performance.now(); timers.forEach(clearTimeout);
    timers = d.crate.frames.map(f => setTimeout(() => sockets.forEach(ws => ws.onmessage?.({ data: f.data })), f.t * 1000));
  }
  function jobNow(d, id) {
    let job = d.crate.response.find(j => j.id === id);
    if (started == null) return job;
    const t = (performance.now() - started) / 1000;
    for (const f of d.crate.frames) { if (f.t > t) break; const j = jobOf(f); if (j.id === id) job = j; }
    return job;
  }

  window.fetch = async (input, opts = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!new URL(url, location.href).pathname.includes('/api/')) return realFetch(input, opts);
    const d = await ready, method = (opts.method || 'GET').toUpperCase();
    const k = keyOf(method, url, opts.body);
    const job = k.match(/^GET \/api\/jobs\/([^/?#]+)$/);
    if (job) { const j = jobNow(d, job[1]); return j ? reply(j) : reply({ detail: NEEDS }, 404); }
    if (k.startsWith('POST /api/crate')) {
      if (k === d.crateKey || k.endsWith('#step:a-step-out-rap')) { startWalk(d); return reply(d.crate.response); }
      return reply({ detail: 'The online demo has the rap walk saved ("A step out: rap" in 02). ' + NEEDS }, 503);
    }
    const hit = d.api[k];
    return hit ? reply(hit.body, hit.status) : reply({ detail: NEEDS }, 503);
  };

  window.WebSocket = class {
    constructor() { this.readyState = 1; sockets.add(this); }
    send() {}
    close() { sockets.delete(this); }
  };

  addEventListener('DOMContentLoaded', () => {
    const line = document.createElement('p');
    line.className = 'micro';
    line.style.cssText = 'position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:50;margin:0';
    line.innerHTML = `Online demo: real saved output, replayed. Run it yourself: <a href="${REPO}">GitHub</a>`;
    document.body.append(line);
  });
})();
