// The online judges' demo: answers /api/* from recorded responses (static/api.json) and replays the saved
// walk's render progress in place of the WebSocket. Only the built static copy loads this file.
(() => {
  if (!new URLSearchParams(location.search).has('demo')) {
    location.replace(location.pathname + '?demo' + location.hash);
    return;
  }
  const REPO = 'https://github.com/scurt1s/out-of-the-box';
  const NEEDS = `The online demo replays saved output only. This needs the real app: see the README at ${REPO}`;
  // the one saved walk, and the Spotify playlist the real app made for it at the hackathon (must be public)
  const ROUTE = 'step:a-step-out-rap', ROUTE_TITLE = 'A step out: rap';
  const PLAYLIST = { url: 'https://open.spotify.com/playlist/38zfDSsmBoDa5c7c9vdPt2', tracks: 17, missing: [] };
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
      if (k.endsWith('#' + ROUTE)) { startWalk(d); return reply(d.crate.response); }
      return reply({ detail: `The online demo has one saved walk ("${ROUTE_TITLE}" in 02). ` + NEEDS }, 503);
    }
    if (k === 'GET /api/health') return reply({ ...d.api[k].body, demo_route: ROUTE, demo_route_title: ROUTE_TITLE });
    // Spotify: shown as connected; "Make a Spotify playlist" on the saved route opens the playlist made at the hackathon
    if (k === 'GET /api/spotify/status') return reply({ configured: true, connected: true, user: 'the hackathon demo' });
    if (/^POST \/api\/profile\/[^/]+\/listen\/spotify/.test(k)) {
      if (k.endsWith('#' + ROUTE)) { await new Promise(res => setTimeout(res, 1200)); return reply(PLAYLIST); }
      return reply({ detail: `The online demo has the playlist for "${ROUTE_TITLE}" only. ` + NEEDS }, 503);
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
    // plain words for non-technical visitors, as a full-screen intro in the app's own poster style (headline, bar,
    // sticker): shown once per visit before 01, and again from "About this demo" in the top line
    const about = document.createElement('dialog');
    about.id = 'demoAbout';
    about.style.cssText = 'width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;padding:78px var(--gap) 40px ' +
      'clamp(20px, 6vw, calc(var(--rail) + var(--gap)));background:var(--paper);color:var(--ink);font-family:var(--font-display);overflow:auto';
    about.innerHTML = `
      <style>@media (max-width: 760px) { #demoAbout .stamp { display: none; } }</style>
      <div class="stamp" style="top:84px;right:clamp(12px, 3vw, calc(var(--gap) + 6px))">Real saved output<small>replayed</small></div>
      <h1 style="margin:0;font-weight:900;font-stretch:125%;font-size:clamp(var(--t-head-min),9vw,var(--t-head-max));
        line-height:.84;letter-spacing:-.03em;text-transform:uppercase;max-width:980px">This is a replay</h1>
      <div class="barrow" style="flex-wrap:wrap"><div class="engine" style="padding:6px 10px">Music Hackspace London</div>
        <div class="databar micro">Shown live · 5 and 6 Dec 2026</div></div>
      <div style="max-width:var(--col);margin-top:26px;font-size:17px;line-height:1.45">
        <p><b>Out of the Box is a working app.</b> It was shown running live at the hackathon: it maps your listening
          history, finds ways out of your musical comfort zone, and uses AI to turn your own sample into the new sound.</p>
        <p><b>This page replays that demo</b>, step by step, with the real results it produced on the day: a real
          listening profile, real AI-generated audio and a real Spotify playlist.</p>
        <p><b>Nothing new is generated here.</b> There is no server behind this page, so the app's code stays private
          while it is developed further. Running the AI models for everyone needs paid GPU hosting, which comes later.</p>
        <p class="micro" style="margin-top:18px">To try it: press Sync Last.fm, see the ways out, then render the walk
          and press Play.</p>
        <form method="dialog" style="margin-top:22px"><button class="primary">Start the demo</button></form>
      </div>`;
    document.body.append(about);
    const open = () => { if (!about.open) { about.showModal(); about.scrollTop = 0; } };
    if (!sessionStorage.getItem('ootb-about-seen')) { sessionStorage.setItem('ootb-about-seen', '1'); open(); }

    const line = document.createElement('p');
    line.className = 'micro';
    line.style.cssText = 'position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:50;margin:0';
    line.innerHTML = 'Replay of the live hackathon demo. <a href="#" id="demoAboutLink">About this demo</a>';
    document.body.append(line);
    line.querySelector('a').onclick = e => { e.preventDefault(); open(); };
  });
})();
