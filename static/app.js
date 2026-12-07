import { MapView, routeCodes, KIND_NAME, sceneName } from './map.js';
import { Mixer } from './mixer.js';

// ------------------------------------------------------------ helpers
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opts = {}) {
  if (opts.json) { opts.body = JSON.stringify(opts.json); opts.headers = { 'Content-Type': 'application/json' }; opts.method = opts.method || 'POST'; }
  const r = await fetch(path, opts);
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch (e) {} throw new Error(m); }
  return r.json();
}
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
function busy(btn, on, label = 'Working') {
  if (!btn) return;
  if (btn.tagName === 'SELECT' || btn.tagName === 'INPUT') { btn.disabled = on; return; }
  btn.disabled = on; btn.dataset.label ??= btn.textContent; btn.textContent = on ? label : btn.dataset.label;
}
let toastT;
function toast(msg, ok = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('ok', ok); t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ok ? 3500 : 7000);
}
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------ state
const S = { me: null, routes: [], codes: new Map(), selected: store.get('selected', null), briefs: {}, samples: store.get('samples', []), jobs: new Map(),
            crateJobs: store.get('crateJobs', []), mash: null, mashJobs: [], mashRhythmUrl: null, seeds: [], fresh: new Set(),
            moment: 'box', stamp: '' };
const map = new MapView($('#map'), $('#tip'));
const mixer = new Mixer();
map.onPick(id => { if (S.moment === 'box') setMoment('out'); selectRoute(id); });
const currentRoute = () => S.routes.find(x => x.id === S.selected);

// ------------------------------------------------------------ the four moments
const MOMENTS = ['box', 'out', 'reshape', 'live'];
function setMoment(name, { instant = false } = {}) {
  if (!MOMENTS.includes(name)) name = 'box';
  const apply = () => {
    S.moment = name; document.body.dataset.moment = name;
    document.querySelectorAll('#rail button[data-moment]').forEach(b => b.classList.toggle('on', b.dataset.moment === name));
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    renderHead({ scramble: false }); renderStamp(); renderMomentBody();
    map.set({ mode: name === 'box' ? 'box' : 'routes' });
  };
  if (!instant && document.startViewTransition && !reduceMotion() && name !== S.moment) {
    const vt = document.startViewTransition(apply);
    vt.finished.then(() => layoutPoster());
  } else { apply(); layoutPoster(); }
}
document.querySelectorAll('#rail button[data-moment]').forEach(b => b.onclick = () => { document.body.classList.remove('more'); setMoment(b.dataset.moment); });
// a presenter's clicker sends PageDown / PageUp; the arrow keys do the same
document.addEventListener('keydown', e => {
  if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const i = MOMENTS.indexOf(S.moment);
  if (['PageDown', 'ArrowRight', 'ArrowDown'].includes(e.key) && i < 3) { e.preventDefault(); document.body.classList.remove('more'); setMoment(MOMENTS[i + 1]); }
  if (['PageUp', 'ArrowLeft', 'ArrowUp'].includes(e.key) && i > 0) { e.preventDefault(); document.body.classList.remove('more'); setMoment(MOMENTS[i - 1]); }
});
// the extras (escape radio, swap, mash) live in a drawer behind "On the go"
addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('more'); });
$('#moreBtn').onclick = () => { document.body.classList.toggle('more'); if (document.body.classList.contains('more')) renderListen(); };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('#extras .tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
});

// ------------------------------------------------------------ the headliner
// Fitted to its width (at most three lines), and scrambled in letter by letter when it changes.
const HEAD = $('#headline');
function fitHeadline() {
  const cs = getComputedStyle(HEAD);
  let size = parseFloat(cs.getPropertyValue('--t-head-max')), min = parseFloat(cs.getPropertyValue('--t-head-min'));
  const maxH = Math.min(300, window.innerHeight * 0.3);
  HEAD.style.fontSize = size + 'px';
  while (size > min && (HEAD.scrollWidth > HEAD.clientWidth + 1 || HEAD.offsetHeight > maxH)) { size -= 4; HEAD.style.fontSize = size + 'px'; }
}
let scrambleRaf;
function setHeadline(text, scramble) {
  const html = esc(text).replace(/ × /g, ' <span class="x">×</span> ');
  if (HEAD.dataset.text === text) return;
  HEAD.dataset.text = text;
  cancelAnimationFrame(scrambleRaf);
  HEAD.innerHTML = html; fitHeadline();
  if (!scramble || reduceMotion()) return;
  const glyphs = 'ABCDEFGHJKLMNOPRSTUVWXYZ0123456789/×#', target = text, t0 = performance.now(), dur = 520;
  const tick = now => {
    const p = Math.min(1, (now - t0) / dur), settled = Math.floor(p * target.length);
    let out = '';
    for (let i = 0; i < target.length; i++) {
      const ch = target[i];
      out += i < settled || ch === ' ' || ch === '×' ? ch : glyphs[Math.floor(Math.random() * glyphs.length)];
    }
    HEAD.innerHTML = esc(out).replace(/ × /g, ' <span class="x">×</span> ');
    if (p < 1) scrambleRaf = requestAnimationFrame(tick); else { HEAD.innerHTML = html; layoutPoster(); }
  };
  scrambleRaf = requestAnimationFrame(tick);
}
const coreOf = p => (p?.box?.centres || []).find(c => c.role === 'core');
function renderHead({ scramble = true } = {}) {
  const p = S.me, r = currentRoute(), bar = $('#databar'), line = $('#artistsLine');
  let head = 'Where are you stuck?', data = '', sub = '';
  if (S.moment === 'box' && p) {
    const lu = p.lineup, core = coreOf(p);
    head = (lu.headliners.length ? lu.headliners.map(a => a.name) : core?.anchors.length ? core.anchors : [p.label]).join(' ·\u00a0');
    data = lu.source || `${p.label}'s line-up`;
    sub = `<span class="stages"><span class="micro">On the bill</span>${lu.stages.map(t => `<span class="tag">${esc(t)}</span>`).join(' <b>/</b> ')}</span>`;
  } else if (S.moment === 'box') {
    sub = 'Map yourself below: your Last.fm, the artists you would be filed with, or your own words.';
  } else if (!p) {
    head = 'Map yourself first'; sub = 'Start at 01: your box.';
  } else if (S.moment === 'live') {
    head = 'Into Live';
    data = 'Device: Out of the Box';
    sub = S.staged ? `Your walk to ${esc(S.staged.title.replace(/^The/, 'the'))}: your sample and ${S.staged.steps.length} stations, loaded by the device over your Home clip.`
      : 'Render a walk in 03 Travel and press Send to Live.';
  } else if (!r) {
    head = `${S.routes.length} ways out`;
    data = 'Pick one from the line-up, or click a spoke';
    sub = `Measured from your core: ${esc((coreOf(p)?.anchors || []).join(', '))}.`;
  } else {
    head = sceneName(r);
    const kind = r.type === 'bridge' && r.flavour ? `towards ${r.flavour}` : (KIND_NAME[r.type] || r.type);
    data = `${S.codes.get(r.id)} · ${kind}${r.distance != null ? ` · distance ${r.distance} from your box` : ''}`;
    if (S.moment === 'reshape') { head = stageName(r); data = `${S.codes.get(r.id)} · ${kind}`; }
    if (S.moment === 'reshape') sub = 'The further you walk, the more it bleeds into your sound.';
    else sub = r.artists.slice(0, 5).map(a => `<a href="${a.links.youtube}" target="_blank" rel="noopener" title="${esc(a.tags.join(', '))}">${esc(a.name)}</a>`).join(', ')
      + (S.moment === 'out' ? `<span class="why">${esc(r.why)}</span>` : '');
  }
  setHeadline(head, scramble);
  bar.hidden = !data; bar.textContent = data;
  renderEngine();
  line.innerHTML = sub;
}

// Who does what, per moment: WASABI puts you on the map and finds the way out; Stable Audio 3 merges your
// production with the new genre; Live is where it lands. The name leads the data bar (the sentence is its
// tooltip); the matching credit at the bottom lights up too.
const PART = { box: 'map', out: 'map', reshape: 'sound', live: 'live' };
function renderEngine() {
  const el = $('#engine'), p = S.me, n = S.mapSize ? S.mapSize.toLocaleString('en-GB') : null;
  const say = {
    box: ['QM C4DM · WASABI', p ? `put you on its map${n ? ` of ${n} artists` : ''}, from who you listen to`
                                 : `places you on its map${n ? ` of ${n} artists` : ''}, from who you listen to`],
    out: ['QM C4DM · WASABI', p ? `found ${S.routes.length} ways out: real scenes and genre boundaries, measured across its artist graph`
                                : 'finds the scenes and genre boundaries around your box'],
    reshape: ['Stability AI · Stable Audio 3', 'starts from your own sample and pulls it towards this stage: your production, its genre'],
    live: ['Max for Live', 'loads the stations and blends them with your sample in time, as it plays'],
  }[S.moment];
  el.hidden = !say;
  if (say) { el.textContent = say[0]; el.title = say[1]; }
  document.querySelectorAll('#credits [data-part]').forEach(b => b.classList.toggle('on', b.dataset.part === PART[S.moment]));
}

// The sticker: one status line per moment, slapped on when it changes
function renderStamp() {
  const el = $('#stamp'), p = S.me, r = currentRoute();
  let html = '';
  if (p && S.moment === 'box' && p.coverage) html = `${Math.round(p.coverage.listening_matched * 100)}% mapped<small>${p.coverage.matched_artists} of ${p.coverage.artists} artists found</small>`;
  else if (p && S.moment === 'out') html = S.fresh.size ? `${S.fresh.size} new routes<small>rebuilt just now</small>` : `${S.routes.length} ways out<small>QM C4DM</small>`;
  else if (p && S.moment === 'reshape' && r) {
    const rs = rendersFor(r), done = rs.filter(x => x.done).length;
    html = !rs.length ? '' : done < rs.length ? `Rendering ${done}/${rs.length}<small>the walk, on SA3</small>` : `${done} stations ready<small>walk the path</small>`;
  } else if (S.moment === 'live') html = S.staged ? `Sent<small>${esc(S.staged.title)}</small>` : '';
  el.hidden = !html;
  if (html && html !== S.stamp) { el.innerHTML = html; el.classList.remove('slap'); void el.offsetWidth; if (!reduceMotion()) el.classList.add('slap'); }
  S.stamp = html;
}

// Where the column starts, and what the diagram's labels must keep out of
function layoutPoster() {
  fitHeadline();
  const poster = $('#poster').getBoundingClientRect(), head = $('#head').getBoundingClientRect();
  document.documentElement.style.setProperty('--lower-top', Math.round(head.bottom - poster.top + 22) + 'px');
  const range = document.createRange(); range.selectNodeContents(HEAD);
  const lines = [...range.getClientRects()];
  const rel = r => ({ x0: r.left - poster.left, x1: r.right - poster.left, y0: r.top - poster.top, y1: r.bottom - poster.top });
  const keep = [...lines.map(rel), rel($('#top').getBoundingClientRect()), rel($('#credits').getBoundingClientRect())];
  // diagram labels stay inside the diagram's zone: never up in the headline's band
  keep.push({ x0: 0, x1: poster.width, y0: 0, y1: rel($('#mapZone').getBoundingClientRect()).y0 });
  for (const sel of ['#databar', '#engine', '#artistsLine', '#stamp']) { const e = $(sel); if (!e.hidden && e.offsetHeight) keep.push(rel(e.getBoundingClientRect())); }
  const col = document.querySelector('.moment:not([hidden])[id="m-' + S.moment + '"]');
  if (col) { const r = col.getBoundingClientRect(); keep.push({ ...rel(r), x1: rel(r).x1 + 8 }); }
  map.setKeepOut(keep);
}
window.addEventListener('resize', () => requestAnimationFrame(layoutPoster));

function renderMomentBody() {
  if (S.moment === 'box') renderBox();
  if (S.moment === 'out') renderRoutes();
  if (S.moment === 'reshape') { renderBills(); renderBrief(); renderSamples(); renderCrate(); }
  if (S.moment === 'live') renderLive();
}

// ------------------------------------------------------------ the demo (?demo)
// 01 starts empty with the saved profile's Last.fm name filled in. "Sync Last.fm" plays the sync with that
// profile's real numbers, then loads it exactly as saved (years, hidden artists, core): nothing is fetched.
const DEMO = new URLSearchParams(location.search).has('demo');
async function startDemo(id) {
  const p = await api('/api/profile/' + id).catch(() => null);
  if (!p) return toast('Demo profile not found: check demo_profile in config.yaml');
  S.selected = null; store.set('selected', null);
  $('#lastfm').value = p.source?.lastfm || p.label;
  $('#goLastfm').textContent = 'Sync Last.fm';
  $('#goLastfm').onclick = e => demoSync(p, e.target);
  const want = S.health.demo_sample;   // the saved walk's sample, ticked in 03 so the replay can find it
  if (want && !S.samples.some(s => decodeURIComponent(s.url || '').endsWith(want + '.wav'))) {
    const u = (await api('/api/uploads').catch(() => [])).find(x => decodeURIComponent(x.url).endsWith(want + '.wav'));
    if (u) { S.samples.forEach(s => { s.on = false; }); S.samples.unshift({ ...u, on: true, role: 'drum loop' }); store.set('samples', S.samples); }
  }
}
async function demoSync(p, btn) {
  busy(btn, true, 'Syncing');
  const say = t => new Promise(res => { const li = document.createElement('li'); li.textContent = t; $('#syncLog').append(li); setTimeout(res, 650); });
  $('#syncLog').hidden = false; $('#syncLog').innerHTML = '';
  const plays = (p.lineup.source.match(/([\d,]+) Last\.fm plays/) || [])[1];
  const years = p.refine?.years?.length ? p.refine.years : null;
  const n = S.mapSize ? S.mapSize.toLocaleString('en-GB') : null;
  await say(`Connected to Last.fm as ${p.source?.lastfm || p.label}`);
  if (years) for (let y = years[0]; y <= years[years.length - 1]; y++) await say(`Reading ${y}`);
  if (plays) await say(`${plays} plays, ${p.coverage.artists} artists`);
  await say(`Placing you on QM's map${n ? ` of ${n} artists` : ''}: ${p.coverage.matched_artists} of ${p.coverage.artists} found`);
  await say('Building your box');
  await setMe(p); await refreshProfiles();
  $('#syncLog').hidden = true; busy(btn, false);
}

// ------------------------------------------------------------ boot
(async () => {
  try {
    const h = S.health = await api('/api/health');
    $('#status').textContent = `${h.backend === 'mock' ? 'fake renders' : 'SA3 local'} · words ${h.llm_label || (h.llm ? 'LLM' : 'templates')}`;
    if (DEMO && h.demo_profile && h.backend === 'mock') {   // make demo (no SA3): say plainly what is replayed
      $('#status').textContent = 'Judges\' demo: real saved output, replayed';
      $('#status').title = 'A real Last.fm profile and four real Stable Audio 3 renders of a real sample, made by this project and saved so you can see the whole flow without the models. Other routes and samples render as fake audio here. See the README to run it for real.';
    }
  } catch (e) { $('#status').textContent = 'server not reachable'; toast('The server is not reachable: start it with make run.'); }
  api('/api/map').then(p => { map.setPoints(p); S.mapSize = p.name.length; renderEngine(); requestAnimationFrame(layoutPoster); });
  await refreshProfiles();
  const last = store.get('profile', null);
  if (DEMO && S.health?.demo_profile) await startDemo(S.health.demo_profile);
  else if (last) await loadProfile(last).catch(() => {});
  await document.fonts?.ready;
  setMoment((location.hash || '#box').slice(1), { instant: true });
  connectWS();
})();

async function refreshProfiles() {
  const ps = await api('/api/profiles');
  const opts = ps.map(p => `<option value="${p.id}">${esc(p.label)}</option>`).join('');
  $('#profileSelect').innerHTML = `<option value="">choose a map</option>` + opts;
  $('#swapWith').innerHTML = `<option value="">or someone already mapped</option>` + opts;
  if (S.me) $('#profileSelect').value = S.me.id;
}
$('#profileSelect').onchange = e => e.target.value && loadProfile(e.target.value);

// ------------------------------------------------------------ 01 YOUR BOX: placing yourself
async function place(json, btn) {
  busy(btn, true, 'Mapping');
  try { const p = await api('/api/profile', { json }); await setMe(p); await refreshProfiles(); }
  catch (e) { toast(e.message); }
  busy(btn, false);
}
function withSeeds(json) { const extra = $('#seedInput').value.trim(); if (extra) S.seeds.push(extra); return { ...json, seeds: S.seeds }; }
$('#goLastfm').onclick = e => $('#lastfm').value.trim() && place(withSeeds({ lastfm: $('#lastfm').value.trim() }), e.target);
$('#goText').onclick = e => $('#textIn').value.trim() && place(withSeeds({ text: $('#textIn').value.trim() }), e.target);
$('#goSeeds').onclick = e => {
  const extra = $('#seedInput').value.trim(); if (extra) S.seeds.push(extra);
  S.seeds.length && place({ seeds: S.seeds }, e.target);
};
$('#goHist').onclick = async e => {
  const files = $('#histFiles').files; if (!files.length) return;
  const fd = new FormData(); [...files].forEach(f => fd.append('files', f));
  busy(e.target, true, 'Mapping');
  try { const p = await api('/api/profile/history', { method: 'POST', body: fd }); await setMe(p); await refreshProfiles(); }
  catch (err) { toast(err.message); }
  busy(e.target, false);
};
function artistSearch(input, out, onPick) {
  let t;
  input.oninput = () => {
    clearTimeout(t);
    const q = input.value.trim(); if (q.length < 2) { out.innerHTML = ''; return; }
    t = setTimeout(async () => {
      const hits = await api('/api/search?q=' + encodeURIComponent(q));
      out.innerHTML = hits.map(h => `<button data-n="${esc(h.name)}" data-u="${esc(h.uri)}">${esc(h.name)}</button>`).join('');
      out.querySelectorAll('button').forEach(b => b.onclick = () => onPick(b));
    }, 150);
  };
}
artistSearch($('#seedInput'), $('#seedSuggest'), b => { S.seeds.push(b.dataset.n); $('#seedInput').value = ''; $('#seedSuggest').innerHTML = ''; renderSeeds(); });
function renderSeeds() {
  $('#seedChips').innerHTML = S.seeds.map((s, i) => `<span data-i="${i}" title="remove">${esc(s)} ×</span>`).join('');
  $('#seedChips').querySelectorAll('span').forEach(c => c.onclick = () => { S.seeds.splice(+c.dataset.i, 1); renderSeeds(); });
}

async function loadProfile(id) { await setMe(await api('/api/profile/' + id)); }
function showPlaceForm(on) { $('#placeForm').hidden = !on; $('#mappedBar').hidden = on || !S.me; $('#youOut').hidden = on; }
$('#placeAgain').onclick = () => { showPlaceForm(true); layoutPoster(); };
const SOURCE = s => s.lastfm ? `Last.fm: ${s.lastfm}` : s.text ? `your words: ${s.text}` : s.tags ? `tags: ${s.tags.join(', ')}`
  : s.seeds ? `artists: ${s.seeds.join(', ')}` : s.upload ? 'your listening history' : '';
async function setMe(p) {
  // what changed since the last build of this same profile, so a rebuild is visible (names flip in on the line-up)
  const before = S.me && S.me.id === p.id ? new Set(S.routes.map(r => r.id)) : null;
  S.me = p; S.routes = p.routes; S.codes = routeCodes(p.routes); S.briefs = {}; store.set('profile', p.id);
  S.fresh = before ? new Set(p.routes.filter(r => !before.has(r.id)).map(r => r.id)) : new Set();
  if (!S.routes.some(r => r.id === S.selected)) S.selected = null;
  $('#profileSelect').value = p.id;
  $('#mappedFrom').textContent = `Mapped from ${SOURCE(p.source)}`;
  $('#stuckLine').textContent = `Home stage: ${(p.lineup.headliners.length ? p.lineup.headliners.map(a => a.name) : coreOf(p)?.anchors || []).join(' · ')}`;
  showPlaceForm(false);
  map.set({ box: p.box, routes: S.routes, selected: S.selected, other: null, meet: null, renders: [], blend: null });
  renderHead(); renderStamp(); renderMomentBody(); mapRenders();
  requestAnimationFrame(layoutPoster);
}

// ------------------------------------------------------------ 01 YOUR BOX: the box and refining it
function refineState(p) {
  return { years: p.refine.years, include: [...p.refine.include], exclude: [...p.refine.exclude],
           hide: p.refine.hide.map(h => h.uri), core: p.refine.core, flavours: p.refine.flavours };
}
async function refine(change, el) {
  busy(el, true, '…');
  try { await setMe(await api(`/api/profile/${S.me.id}/refine`, { json: { ...refineState(S.me), ...change } })); toast('Box rebuilt.', true); }
  catch (e) { toast(e.message); }
  busy(el, false);
}
function renderBox() {
  const p = S.me; if (!p) { showPlaceForm(true); return; }
  const fl = (p.box.centres || []).filter(c => c.role === 'flavour'), r = p.refine;
  const groups = p.groups.length > 1 ? p.groups.map(g => `<div class="group">
      <button class="pill${g.role === 'core' ? ' on' : ''}" data-core="${esc(g.id)}">Core</button>
      <button class="pill${g.role === 'flavour' ? ' on' : ''}" data-flavour="${esc(g.id)}">Flavour</button>
      <span class="names">${esc(g.artists.slice(0, 3).join(', '))} <small>${g.id === 'words' ? 'your words' : Math.round(g.share * 100) + '%'} · ${esc(g.tags.slice(0, 2).join(', ') || 'no words')}</small></span></div>`).join('') : '';
  const years = p.years.length > 1 ? (() => {
    const [y0, y1] = r.years || [p.years[0], p.years[p.years.length - 1]];
    const opts = v => p.years.map(y => `<option ${y === v ? 'selected' : ''}>${y}</option>`).join('');
    return `<div class="row"><span class="micro">Years</span><select id="yFrom">${opts(y0)}</select><span class="micro">to</span><select id="yTo">${opts(y1)}</select>
      ${r.years ? '<button class="link" id="yAll">All years</button>' : ''}</div>`;
  })() : '';
  const anchors = p.anchors.map(a => `<span data-anchor="${esc(a.uri)}" title="${a.excluded ? 'left out: click to put back' : 'click to leave out'}">${a.excluded ? '<s>' : ''}${a.seed ? '★ ' : a.included ? '+ ' : ''}${esc(a.name)}${a.excluded ? '</s>' : ''}</span>`).join('');
  const open = store.get('refineOpen', false);
  $('#youOut').innerHTML = `
    ${billHtml(p.lineup, { head: false })}
    <details class="refinebox"${open ? ' open' : ''}><summary>Refine the line-up</summary>
    ${fl.length ? '' : '<p class="lede">No flavours yet: make a group a flavour below.</p>'}
    ${groups ? `<div class="tier"><div class="tn"><i style="background:var(--ink)"></i>Your listening, as groups</div><div class="groups">${groups}</div></div>` : ''}
    <div class="tier"><div class="tn"><i style="background:var(--ring)"></i>Built from (click to leave out)</div>${years}<div class="anchors" id="anchorChips">${anchors}</div>
      <div class="row"><input id="incInput" placeholder="add an artist you'd be filed with" autocomplete="off"></div><div id="incSuggest" class="suggest"></div>
      ${r.hide.length ? `<label>Hidden (click to show again)</label><div class="chips">${r.hide.map(h => `<span data-unhide="${esc(h.uri)}">${esc(h.name)} ×</span>`).join('')}</div>` : ''}</div>
    </details>
    <div class="cta"><button class="primary" id="seeRoutes">See the ways out</button></div>`;
  $('#seeRoutes').onclick = () => setMoment('out');
  $('#youOut .refinebox').ontoggle = e => { store.set('refineOpen', e.target.open); layoutPoster(); };
  const st = refineState(p), ids = role => p.groups.filter(g => g.role === role).map(g => g.id);
  const toggle = (list, id) => list.includes(id) ? list.filter(x => x !== id) : [...list, id];
  $('#youOut').querySelectorAll('[data-core]').forEach(b => b.onclick = () => {
    const core = toggle(ids('core'), b.dataset.core); if (!core.length) return toast('Your box needs at least one core group.');
    refine({ core, flavours: ids('flavour').filter(x => !core.includes(x)) }, b);
  });
  $('#youOut').querySelectorAll('[data-flavour]').forEach(b => b.onclick = () => {
    const flavours = toggle(ids('flavour'), b.dataset.flavour), core = ids('core').filter(x => !flavours.includes(x));
    if (!core.length) return toast('Your only core group cannot become a flavour.');
    refine({ core, flavours }, b);
  });
  const setYears = el => { const a = +$('#yFrom').value, b = +$('#yTo').value; refine({ years: [Math.min(a, b), Math.max(a, b)] }, el); };
  if ($('#yFrom')) { $('#yFrom').onchange = e => setYears(e.target); $('#yTo').onchange = e => setYears(e.target); }
  if ($('#yAll')) $('#yAll').onclick = e => refine({ years: null }, e.target);
  $('#youOut').querySelectorAll('[data-anchor]').forEach(s => s.onclick = () => {
    const u = s.dataset.anchor, a = p.anchors.find(x => x.uri === u);
    if (a.included) refine({ include: st.include.filter(x => x !== u) }, s);
    else refine({ exclude: a.excluded ? st.exclude.filter(x => x !== u) : [...st.exclude, u] }, s);
  });
  $('#youOut').querySelectorAll('[data-unhide]').forEach(s => s.onclick = () => refine({ hide: st.hide.filter(x => x !== s.dataset.unhide) }, s));
  artistSearch($('#incInput'), $('#incSuggest'), b => refine({ include: [...st.include.filter(x => x !== b.dataset.u), b.dataset.u],
                                                               exclude: st.exclude.filter(x => x !== b.dataset.u) }, b));
}

// ------------------------------------------------------------ the line-up (your box as a festival bill)
// Artist names come only from QM and your own history, in the order the server gives (plays or closeness).
const stageName = r => `The ${sceneName(r)} stage`;
function actHtml(a, cls) {
  const plays = a.plays != null ? `<small>${a.plays.toLocaleString('en-GB')}</small>` : '';
  return `<a class="${cls}${a.shared ? ' shared' : ''}" href="${a.links?.youtube || '#'}" target="_blank" rel="noopener"
    title="${a.shared ? 'on both line-ups' : a.plays != null ? a.plays + ' plays' : esc((a.tags || []).join(', '))}">${a.shared ? '<i>●</i>' : ''}${esc(a.name)}${plays}</a>`;
}
// { head: show the headliners (off when the poster's headline already is them), title, compact }
function billHtml(lu, { head = true, title = '', compact = false } = {}) {
  if (!lu) return '';
  const tier = (acts, cls) => acts?.length ? `<div class="bt ${cls}">${acts.map(a => actHtml(a, 'ba')).join(' <b>/</b> ')}</div>` : '';
  return `<div class="bill${compact ? ' compact' : ''}">
    ${title ? `<div class="tn">${title}</div>` : ''}
    ${head ? tier(lu.headliners, 'b1') : ''}
    ${tier(compact ? lu.support?.slice(0, 4) : lu.support, 'b2')}
    ${!compact && lu.flavours?.length ? `<div class="bt b3"><span class="micro">plus</span>${lu.flavours.map(a => actHtml(a, 'ba')).join(' <b>/</b> ')}</div>` : ''}
    ${compact && lu.stages?.length ? `<div class="bstages">${lu.stages.slice(0, 4).map(esc).join(' / ')}</div>` : ''}
    ${lu.source && compact ? `<div class="bsrc">${esc(lu.source)}</div>` : ''}
  </div>`;
}
// The destination's line-up: the route's own artists from QM, nearest the scene first
function routeLineup(r) {
  return { headliners: r.artists.slice(0, 2), support: r.artists.slice(2, 6), stages: (r.prompt_tags || []).slice(0, 4),
           source: `${r.artists.length} artists from QM's map` };
}
// 03: your home stage beside the stage you're walking to
function renderBills() {
  const p = S.me, r = currentRoute();
  $('#travelBills').innerHTML = !p ? '' : `<div class="pair">
    ${billHtml(p.lineup, { title: 'Your home stage', compact: true })}
    ${r ? billHtml(routeLineup(r), { title: `Now on ${esc(stageName(r).replace(/^The/, 'the'))}`, compact: true }) : '<div class="bill compact"><div class="tn">Heading to</div><p class="lede">Pick a way out first (02).</p></div>'}
  </div>`;
}

// ------------------------------------------------------------ 02 A WAY OUT: the line-up
const TIERS = [['near', 'Next door', '--k-near'], ['step', 'A step out', '--k-step'], ['far', 'Far out', '--k-far'],
               ['bridge', 'Towards a flavour', '--k-flavour'], ['uncharted', 'Uncharted', '--k-uncharted']];
function renderRoutes() {
  if (!S.me) { $('#routeList').innerHTML = '<p class="lede">Map yourself first (01).</p>'; return; }
  const known = new Set(TIERS.map(t => t[0]));
  const tiers = [...TIERS, ['other', 'More routes', '--ink']];
  $('#routeList').innerHTML = tiers.map(([k, name, ink]) => {
    const rs = S.routes.filter(r => k === 'other' ? !known.has(r.type) : r.type === k);
    if (!rs.length) return '';
    return `<div class="tier"><div class="tn"><i style="background:var(${ink})"></i>${name}<span class="count">${String(rs.length).padStart(2, '0')}</span></div>
      <div class="tl">${rs.map(r => `<button class="act${r.id === S.selected ? ' sel' : ''}${S.fresh.has(r.id) ? ' fresh' : ''}" style="--k:var(${ink})" data-id="${esc(r.id)}"><i>${esc(S.codes.get(r.id))}</i>${esc(sceneName(r))}</button>`).join('<b>/</b>')}</div></div>`;
  }).join('') + (S.selected ? `<div class="cta"><button class="primary" id="toReshape">Hear it on my sample</button></div>` : '');
  $('#routeList').querySelectorAll('.act').forEach(b => b.onclick = () => selectRoute(b.dataset.id));
  if ($('#toReshape')) $('#toReshape').onclick = () => setMoment('reshape');
}
async function selectRoute(id) {
  const r = S.routes.find(x => x.id === id); if (!r) return;
  S.selected = id; store.set('selected', id); map.set({ selected: id, waypoints: r.waypoints || null, blend: null }); mapRenders();
  renderHead(); renderStamp(); renderMomentBody(); requestAnimationFrame(layoutPoster);
  if (!S.briefs[id]) {
    try { S.briefs[id] = await api('/api/brief', { json: { profile: S.me.id, route: r } }); }
    catch (e) { S.briefs[id] = { brief: 'No brief: ' + e.message, prompt_words: r.prompt_tags }; }
    if (S.selected === id && S.moment === 'reshape') renderBrief();
  }
}
$('#goPlace').onclick = async e => {
  const text = $('#placeIn').value.trim(); if (!text || !S.me) return;
  busy(e.target, true, '…');
  try {
    const r = await api(`/api/profile/${S.me.id}/place`, { json: { text } });
    S.routes = [r, ...S.routes.filter(x => x.id !== r.id)]; S.codes = routeCodes(S.routes);
    map.set({ routes: S.routes }); await selectRoute(r.id);
  } catch (err) { toast(err.message); }
  busy(e.target, false);
};

// ------------------------------------------------------------ 03 RESHAPE: your sample along the route
function renderBrief() {
  const r = currentRoute(), b = r && S.briefs[r.id];
  $('#briefOut').innerHTML = !r ? '<p class="lede">Pick a way out first (02).</p>'
    : !b ? '<p class="micro">Writing the brief…</p>'
    : `<b>${esc(b.name || '')}</b>${esc(b.brief)}${b.try ? `<ul>${b.try.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<div class="words">Prompt: ${esc((b.prompt_words || []).join(', '))}</div>`;
}
async function uploadFile(f) { const fd = new FormData(); fd.append('file', f, f.name); return api('/api/upload', { method: 'POST', body: fd }); }
$('#sampleFiles').onchange = async e => {
  for (const f of e.target.files) { try { const u = await uploadFile(f); S.samples.forEach(s => { s.on = false; }); S.samples.unshift({ ...u, on: true }); } catch (err) { toast(err.message); } }
  store.set('samples', S.samples); renderSamples(); e.target.value = '';
};
function renderSamples() {
  $('#sampleList').innerHTML = S.samples.slice(0, 6).map((s, i) => `
    <div class="sample"><input type="checkbox" data-i="${i}" ${s.on ? 'checked' : ''} aria-label="use ${esc(s.name)}"><span class="nm" title="${esc(s.name)}">${esc(s.name)}</span>
    <input class="role" data-role="${i}" list="roleList" placeholder="what is it?" value="${esc(s.role || '')}">
    <button class="ghost" data-listen="${i}">Listen</button></div>`).join('') || '<p class="lede">Add one of your own loops or samples.</p>';
  $('#sampleList').querySelectorAll('input[type=checkbox]').forEach(c => c.onchange = () => { S.samples[+c.dataset.i].on = c.checked; store.set('samples', S.samples); });
  $('#sampleList').querySelectorAll('input[data-role]').forEach(c => c.onchange = () => { S.samples[+c.dataset.role].role = c.value.trim(); store.set('samples', S.samples); });
  $('#sampleList').querySelectorAll('[data-listen]').forEach(b => b.onclick = () => { const a = new Audio(S.samples[+b.dataset.listen].url); a.play(); });
  fillSampleSelects();
}
let rec = null;
$('#recBtn').onclick = async () => {
  if (rec) { rec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = []; rec = new MediaRecorder(stream);
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const type = rec.mimeType || 'audio/webm', ext = type.includes('mp4') ? 'mp4' : 'webm';
      const u = await uploadFile(new File(chunks, `capture-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${ext}`, { type }));
      S.samples.unshift({ ...u, on: true }); store.set('samples', S.samples); renderSamples();
      rec = null; $('#recBtn').textContent = 'Record';
    };
    rec.start(); $('#recBtn').textContent = 'Stop';
  } catch (e) { toast('No microphone here: ' + e.message); rec = null; }
};
$('#goCrate').onclick = async e => {
  S.setupOpen = false;   // the new walk takes the column again
  let r = currentRoute(); if (!r) return toast('Pick a way out first (02).');
  // the online demo (static, see scripts/static_demo/shim.js) has one saved walk: take the judge to it
  const saved = DEMO && S.health?.demo_route;
  if (saved && r.id !== saved && S.routes.some(x => x.id === saved)) {
    toast(`The online demo has one saved walk: ${S.health.demo_route_title || 'A step out: rap'}. Taking you there.`, true);
    await selectRoute(saved); r = currentRoute();
  }
  const samples = S.samples.filter(s => s.on).map(s => s.path); if (!samples.length) return toast('Add a sample first.');
  const checked = [...document.querySelectorAll('#m-reshape .checks input:checked')].map(c => c.value);
  const modes = checked.filter(m => m !== 'ladder'), ladder = checked.includes('ladder') ? LADDER : [];
  if (!modes.length && !ladder.length) return toast('Tick at least one way to render under More ways.');
  const sample_roles = Object.fromEntries(S.samples.filter(s => s.on && s.role).map(s => [s.path, s.role]));
  const b = S.briefs[r.id] || {};
  busy(e.target, true, 'Sending');
  try {
    const jobs = await api('/api/crate', { json: { profile: S.me.id, route: r, samples, modes, ladder, sample_roles,
                                                   style: b.sa3_style || null, words: b.prompt_words || [] } });
    jobs.forEach(j => S.jobs.set(j.id, j));
    S.crateJobs = [...jobs.map(j => j.id), ...S.crateJobs].slice(0, 60); store.set('crateJobs', S.crateJobs);
    renderCrate();
  } catch (err) { toast(err.message); }
  busy(e.target, false);
};
async function renderCrate() {
  for (const id of S.crateJobs) if (!S.jobs.has(id)) { try { S.jobs.set(id, await api('/api/jobs/' + id)); } catch (e) {} }
  mapRenders(); renderStamp();
  if (S.moment !== 'reshape') return;
  const r = currentRoute();
  const jobs = S.crateJobs.map(id => S.jobs.get(id)).filter(j => j && r && j.meta.route === r.id);
  const groups = {};
  for (const j of jobs) (groups[j.meta.sample] ||= []).push(j);
  $('#crateOut').innerHTML = Object.entries(groups).map(([sample, js]) => {
    const steps = js.filter(j => j.meta.kind === 'ladder');
    return `<div class="mix"><h3>${esc(sample)}</h3>${steps.length ? blendHtml(steps) : ''}
      ${js.filter(j => j.meta.kind !== 'ladder').map(jobHtml).join('')}</div>`;
  }).join('');
  bindCandidates($('#crateOut')); bindBlends($('#crateOut'));
  // once there is a walk it owns the column: the sample tools and Render fold behind one button
  $('#m-reshape').classList.toggle('haswalk', jobs.length > 0 && !S.setupOpen);
}
$('#setupBtn').onclick = () => { S.setupOpen = true; $('#m-reshape').classList.remove('haswalk'); };
// The selected route's blend steps (from here or from Live), drawn as ticks on its spoke
function rendersFor(r) {
  const steps = new Map();
  for (const j of S.jobs.values()) {
    if (j.meta?.route !== r.id || j.meta.noise == null || j.meta.kind !== 'ladder') continue;
    const done = j.status === 'done';
    if (!steps.has(j.meta.noise) || done) steps.set(j.meta.noise, { noise: j.meta.noise, done });
  }
  return [...steps.values()];
}
function mapRenders() {
  const r = currentRoute(), rs = r ? rendersFor(r).sort((p, q) => p.noise - q.noise) : [];
  rs.forEach((x, i) => { x.label = stationName(i + 1, rs.length).toUpperCase(); });
  map.set({ renders: rs });
}

// ------------------------------------------------------------ the walk (the revoice ladder as stations)
// Station 0 is your untouched sample (your home stage); each render is a step closer to the other stage.
const LADDER = [0.3, 0.4, 0.48, 0.55];
function stationName(i, n) {
  if (i === 0) return 'Home';
  if (i === n) return 'Arrived';
  const f = i / n;
  return f < 0.4 ? 'Leaving' : f <= 0.55 ? 'Halfway' : 'In earshot';
}
const blendMixer = new Mixer();
let blendKey = null;
const blendPos = {};
function blendHtml(steps) {
  steps = [...steps].sort((a, b) => a.meta.noise - b.meta.noise);
  const done = steps.filter(j => j.status === 'done').length, ready = done === steps.length, key = steps.map(j => j.id).join(',');
  if (!ready) return `<div class="micro">Rendering the walk: ${done} of ${steps.length} stations</div><div class="progress"><div style="width:${Math.round(100 * (done + (steps.find(j => j.status === 'running')?.progress || 0)) / steps.length)}%"></div></div>`;
  const v = blendPos[key] ?? 0, n = steps.length;
  const stops = ['your sample', ...steps.map(j => 'noise ' + j.meta.noise.toFixed(2))];
  return `<div class="blendbox" data-jobs="${key}">
    <div class="blend"><button class="play${blendKey === key && blendMixer.playing ? ' on' : ''}" data-blendplay>${blendKey === key && blendMixer.playing ? 'Stop' : 'Play'}</button>
      <div class="path"><input type="range" min="0" max="${n}" step="0.01" value="${v}" data-blendpos aria-label="Walk from your sample to the route's sound" style="--p:${v / n * 100}%">
      <div class="stops">${stops.map((l, i) => `<span data-stop="${i}"><b>${stationName(i, n)}</b>${l}</span>`).join('')}</div></div></div>
    <div class="row walkrow"><span class="micro here" data-here></span>
      <button class="ghost" data-keepstation>Keep</button><button class="go" data-tolive>Send to Live</button></div></div>`;
}
function blendGains(v, n) {
  const g = new Array(n + 1).fill(0), i = Math.min(Math.floor(v), n), f = v - i;
  g[i] = Math.cos(f * Math.PI / 2); if (i < n) g[i + 1] = Math.sin(f * Math.PI / 2);
  return g;
}
function bindBlends(root) {
  root.querySelectorAll('[data-jobs]').forEach(el => {
    const play = el.querySelector('[data-blendplay]'), pos = el.querySelector('[data-blendpos]');
    if (!play) return;
    const key = el.dataset.jobs, steps = key.split(',').map(id => S.jobs.get(id)).sort((a, b) => a.meta.noise - b.meta.noise);
    const keepBtn = el.querySelector('[data-keepstation]'), here = el.querySelector('[data-here]');
    // the station you're standing at (nearest), and whether its render is kept
    const station = () => steps[Math.round(+pos.value) - 1];
    const show = v => {
      const i = Math.round(v), j = steps[i - 1], c = j?.candidates?.[0];
      pos.style.setProperty('--p', `${v / steps.length * 100}%`);
      el.querySelectorAll('[data-stop]').forEach(s => s.classList.toggle('on', +s.dataset.stop === i));
      here.textContent = i === 0 ? 'At your home stage: your sample, untouched' : `${stationName(i, steps.length)}: noise ${j.meta.noise.toFixed(2)}`;
      keepBtn.disabled = !c; keepBtn.textContent = c?.kept ? 'Kept' : 'Keep'; keepBtn.classList.toggle('on', !!c?.kept);
      if (steps[0].meta.route === S.selected) map.set({ blend: v });
    };
    keepBtn.onclick = async () => {
      const j = station(), c = j?.candidates?.[0]; if (!c) return;
      try { Object.assign(c, await api(`/api/jobs/${j.id}/candidates/${c.id}/keep`, { json: { kept: !c.kept } })); show(+pos.value);
            if (c.kept) toast('Kept in your crate.', true); }
      catch (e) { toast(e.message); }
    };
    // the walk you rendered here goes to Live as it is: your sample and each station, nothing re-rendered
    el.querySelector('[data-tolive]').onclick = async e => {
      busy(e.target, true, 'Sending');
      try { S.staged = await api('/api/live/stage', { json: { jobs: steps.map(j => j.id) } }); toast('Sent. In Live, press Get walk on the device.', true); setMoment('live'); }
      catch (err) { toast(err.message); }
      busy(e.target, false);
    };
    const apply = () => { const v = +pos.value; blendGains(v, steps.length).forEach((g, i) => blendMixer.level(i, g)); show(v); };
    show(+pos.value);
    play.onclick = async () => {
      if (blendKey === key && blendMixer.playing) { blendMixer.stop(); play.textContent = 'Play'; play.classList.remove('on'); return; }
      if (blendKey !== key) {
        const src = steps[0].meta.source, srcUrl = S.samples.find(s => s.path === src)?.url || 'uploads/' + src.split('/').pop();
        await blendMixer.load([{ url: srcUrl }, ...steps.map(j => ({ url: j.candidates[0].url }))]);
        blendMixer.space(0); blendKey = key;
      }
      apply(); blendMixer.play(); play.textContent = 'Stop'; play.classList.add('on');
    };
    pos.oninput = () => { blendPos[key] = +pos.value; if (blendKey === key) apply(); else show(+pos.value); };
  });
}
function jobHtml(j) {
  const running = j.status === 'queued' || j.status === 'running';
  return `<div class="micro">${esc(j.meta.kind || j.meta.layer || j.recipe)} · ${j.status}</div>
    ${running ? `<div class="progress"><div style="width:${Math.round(j.progress * 100)}%"></div></div>` : ''}
    ${j.error ? `<div class="err">${esc(j.error)}</div>` : ''}
    <div class="cands">${(j.candidates || []).map(c => `<div class="cand"><audio controls preload="none" src="${c.url}"></audio>
      <span class="btns"><button class="ghost ${c.kept ? 'on' : ''}" data-keep="${j.id}|${c.id}">${c.kept ? 'Kept' : 'Keep'}</button>
      <button class="ghost" data-share="${c.url}|${esc(j.meta.route_title)}-${esc(j.meta.sample)}-${c.seed}">Share</button></span></div>`).join('')}</div>`;
}
function bindCandidates(root) {
  root.querySelectorAll('[data-keep]').forEach(b => b.onclick = async () => {
    const [jid, cid] = b.dataset.keep.split('|'), j = S.jobs.get(jid), c = j.candidates.find(x => x.id === cid);
    const out = await api(`/api/jobs/${jid}/candidates/${cid}/keep`, { json: { kept: !c.kept } });
    Object.assign(c, out); renderCrate(); renderMash();
  });
  root.querySelectorAll('[data-share]').forEach(b => b.onclick = () => { const [url, name] = b.dataset.share.split('|'); share(url, name); });
}
async function share(url, name) {
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], `${name.replace(/[^\w×-]+/g, '-').slice(0, 60)}.wav`, { type: 'audio/wav' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
}

// ------------------------------------------------------------ 04 INTO LIVE
// The walk sent from 03 (Send to Live): Get walk adds Home as a clip and loads the stations; all five files are also in the User Library.
async function renderLive() {
  try { S.staged = await api('/api/live/staged'); } catch (e) { S.staged = null; }
  const w = S.staged;
  $('#liveOut').innerHTML = !w ? '' : `<div class="tn"><i style="background:var(--ink)"></i>Sent to Live</div>
    <div class="item"><span class="code">Home</span><span>+ ${w.steps.map(s => esc(s.station)).join(' / ')}</span><span class="micro">${w.home.seconds.toFixed(1)} s</span></div>
    <p class="micro">All five files in Live's browser: User Library / ${esc(w.folder.split('/User Library/').pop())}</p>`;
  renderHead({ scramble: false }); renderStamp();
}

// ------------------------------------------------------------ MASH (extras)
function gotoMash() {
  const r = currentRoute();
  if (r?.combo) { $('#mashA').value = r.combo[0]; $('#mashB').value = r.combo[1]; }
  document.body.classList.add('more');
}
$('#goMash').onclick = async e => {
  const a = $('#mashA').value.trim(), b = $('#mashB').value.trim(); if (!a || !b) return;
  busy(e.target, true, '…');
  try { S.mash = await api('/api/mash', { json: { a, b } }); S.mashJobs = []; renderMash(); }
  catch (err) { toast(err.message); }
  busy(e.target, false);
};
function fillSampleSelects() {
  const opts = S.samples.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('');
  document.querySelectorAll('.sampleSel').forEach(sel => { const v = sel.value; sel.innerHTML = opts; if (v) sel.value = v; });
}
function renderMash() {
  const m = S.mash; if (!m) { $('#mashOut').innerHTML = ''; return; }
  const dims = Object.entries(m.dimensions || {});
  const jobs = S.mashJobs.map(id => S.jobs.get(id)).filter(Boolean);
  const ready = jobs.length && jobs.every(j => j.status === 'done');
  $('#mashOut').innerHTML = `
    <div class="card"><h4>${esc(m.name)}</h4>
      <div class="meta">${esc(m.a)}: ${esc(m.a_character.slice(0, 4).join(', '))}<br>${esc(m.b)}: ${esc(m.b_character.slice(0, 4).join(', '))}</div>
      <table class="dims"><tr><th></th><th>${esc(m.a)}</th><th>${esc(m.b)}</th></tr>
      ${dims.map(([d, v]) => `<tr><th>${d}</th><td>${esc(v.a)}</td><td>${esc(v.b)}</td></tr>`).join('')}</table>
      ${m.source === 'template' ? '<p class="meta">Template words: no LLM reachable.</p>' : ''}
    </div>
    <div class="card"><h4>Your layers</h4>
      <label>Rhythm: your loop</label><select class="sampleSel" id="mashRhythm"></select>
      <label><input type="checkbox" id="rhythmToB" ${S.rhythmToB ? 'checked' : ''}> also re-voice the rhythm towards ${esc(m.b)}</label>
      <label>Texture: a sample to take towards ${esc(m.b)}</label><select class="sampleSel" id="mashTexture"></select>
      <div class="btns"><button class="go" id="goMashRender">Render the mash</button></div>
      ${jobs.map(jobHtml).join('')}
    </div>
    ${ready ? `<div class="card"><h4>Mixer</h4><div id="lanes"></div>
      <div class="lane"><span>space</span><input type="range" min="0" max="1" step="0.01" value="0.25" id="space"><span></span></div>
      <div class="btns"><button class="go" id="mixPlay">Play</button><button class="go" id="mixStop">Stop</button><button class="go" id="mixBounce">Bounce and share</button></div></div>` : ''}`;
  fillSampleSelects();
  const [rs, ts] = store.get('mashSel', [0, 0]);
  $('#mashRhythm').value = rs ?? 0; $('#mashTexture').value = ts ?? 0;
  $('#goMashRender').onclick = renderMashJobs;
  $('#rhythmToB').onchange = e => { S.rhythmToB = e.target.checked; };
  bindCandidates($('#mashOut'));
  if (ready) setupMixer(jobs);
}
let mixerKey = null;
async function renderMashJobs(e) {
  const r = S.samples[+$('#mashRhythm').value], t = S.samples[+$('#mashTexture').value];
  if (!r || !t) return toast('Add samples in 03 Reshape first.');
  store.set('mashSel', [+$('#mashRhythm').value, +$('#mashTexture').value]);
  busy(e.target, true, '…');
  try {
    const out = await api('/api/mash/render', { json: { profile: S.me.id, mash: S.mash, rhythm: r.path, texture: t.path, rhythm_to_b: $('#rhythmToB').checked } });
    out.jobs.forEach(j => S.jobs.set(j.id, j)); S.mashJobs = out.jobs.map(j => j.id); S.mashRhythmUrl = out.rhythm_url;
    renderMash();
  } catch (err) { toast(err.message); }
}
async function setupMixer(jobs) {
  const key = jobs.map(j => j.id).join();
  let lanes;
  if (key === mixerKey) lanes = mixer.lanes.map(l => ({ ...l, level: l.gain.gain.value }));
  else {
    lanes = [{ name: 'your loop', url: S.mashRhythmUrl, level: 0.9 }];
    for (const j of jobs) (j.candidates || []).forEach(c => lanes.push({ name: `${j.meta.layer} s${c.seed}`, url: c.url, level: j.meta.layer === 'texture' && c.seed === 1 ? 0.7 : 0 }));
    await mixer.load(lanes); mixerKey = key;
  }
  $('#lanes').innerHTML = lanes.map((l, i) => `<div class="lane"><span>${esc(l.name)}</span><input type="range" min="0" max="1" step="0.01" value="${l.level}" data-i="${i}"><span>${Math.round(l.level * 100)}</span></div>`).join('');
  $('#lanes').querySelectorAll('input').forEach(s => s.oninput = () => { mixer.level(+s.dataset.i, +s.value); s.nextElementSibling.textContent = Math.round(s.value * 100); });
  $('#space').oninput = e => mixer.space(+e.target.value);
  $('#mixPlay').onclick = () => mixer.play();
  $('#mixStop').onclick = () => mixer.stop();
  $('#mixBounce').onclick = async () => {
    const blob = await mixer.bounce();
    const u = await uploadFile(new File([blob], `${S.mash.name.replace(/[^\w×-]+/g, '-')}.wav`, { type: 'audio/wav' }));
    S.samples.unshift({ ...u, on: false }); store.set('samples', S.samples); renderSamples();
    share(u.url, S.mash.name);
  };
}

// ------------------------------------------------------------ SWAP (extras)
async function doSwap(otherId) {
  const s = await api(`/api/swap/${S.me.id}/${otherId}`);
  const joint = s.joint_uncharted.map(r => ({ ...r, from: S.me.box.xy }));
  S.routes = [...joint, ...S.routes.filter(r => !r.id.startsWith('uncharted:neither'))]; S.codes = routeCodes(S.routes);
  map.set({ other: { member_xy: s.b.member_xy }, meet: s.meeting_xy, routes: S.routes });
  renderRoutes();
  const nShared = ['a', 'b'].map(k => ['headliners', 'support', 'flavours'].reduce((n, t) => n + s.lineups[k][t].filter(x => x.shared).length, 0));
  $('#swapOut').innerHTML = `
    <div class="card"><h4>Two line-ups</h4>
      <div class="pair">${billHtml(s.lineups.a, { title: esc(s.a.label), compact: true })}${billHtml(s.lineups.b, { title: esc(s.b.label), compact: true })}</div>
      <div class="meta">${nShared[0] || nShared[1] ? `<i class="sharedmark">●</i> on both bills: ${nShared[0]} of ${esc(s.a.label)}'s acts, ${nShared[1]} of ${esc(s.b.label)}'s` : 'No acts in common.'}</div></div>
    <div class="card"><h4>${esc(s.a.label)} and ${esc(s.b.label)}</h4>
      <div class="meta">distance ${s.distance} · you: ${esc(s.a.tags.slice(0, 3).join(', '))} · them: ${esc(s.b.tags.slice(0, 3).join(', '))}</div>
      <div class="meta">shared artists: ${esc(s.shared_artists.slice(0, 8).join(', ') || 'none')}</div></div>
    <div class="card"><h4>Where you meet</h4><div class="artists">${s.meeting_point.map(a => `<a href="${a.links.youtube}" target="_blank" rel="noopener">${esc(a.name)}</a>`).join('')}</div></div>
    <div class="card"><h4>Genres neither of you is in yet</h4>${joint.map(r => `<div class="row"><span>${esc(r.combo.join(' × '))} <span class="meta">${esc(r.artists.slice(0, 3).map(a => a.name).join(', '))}</span></span><button class="go" data-id="${esc(r.id)}">Open</button></div>`).join('') || '<p class="meta">none found</p>'}</div>`;
  $('#swapOut').querySelectorAll('[data-id]').forEach(b => b.onclick = () => { document.body.classList.remove('more'); setMoment('out'); selectRoute(b.dataset.id); });
}
async function swapWithNew(json, btn) {
  if (!S.me) return toast('Map yourself first.');
  busy(btn, true, '…');
  try { const o = await api('/api/profile', { json }); await refreshProfiles(); await doSwap(o.id); }
  catch (e) { toast(e.message); }
  busy(btn, false);
}
$('#goSwapLastfm').onclick = e => $('#swapLastfm').value.trim() && swapWithNew({ lastfm: $('#swapLastfm').value.trim() }, e.target);
$('#goSwapSeeds').onclick = e => { const s = $('#swapSeeds').value.split(',').map(x => x.trim()).filter(Boolean); s.length && swapWithNew({ seeds: s }, e.target); };
$('#goSwapExisting').onclick = () => $('#swapWith').value && S.me && doSwap($('#swapWith').value).catch(e => toast(e.message));

// ------------------------------------------------------------ ON THE GO: the escape radio (extras)
$('#goRadio').onclick = async e => {
  if (!S.me) return toast('Map yourself first.');
  busy(e.target, true, '…');
  const place = $('#radioPlace').value.trim();
  try {
    const days = await api(`/api/profile/${S.me.id}/radio?days=7${place ? '&place=' + encodeURIComponent(place) : ''}`);
    $('#radioOut').innerHTML = days.map(d => `<div class="card"><h4>Day ${d.day}</h4><div class="artists">${d.artists.map(a =>
      `<a href="${a.links.youtube}" target="_blank" rel="noopener">${esc(a.name)}</a>`).join('')}</div>
      <div class="meta">${esc([...new Set(d.artists.flatMap(a => a.tags.slice(0, 2)))].slice(0, 5).join(' · '))}</div></div>`).join('');
  } catch (err) { toast(err.message); }
  busy(e.target, false);
};
// The picked way out as a Spotify playlist: the stage's acts, then its scene; one track each, private
async function renderListen(out) {
  const r = currentRoute(), row = $('#spotifyRow'), box = $('#listenOut');
  if (!S.me || !r) { row.hidden = true; box.innerHTML = '<p class="micro">Pick a way out first (02).</p>'; return; }
  if (!out) {
    try { S.listen = await api(`/api/profile/${S.me.id}/listen`, { json: { route: r } }); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    const acts = new Set(r.artists.map(a => a.name));
    box.innerHTML = `<div class="card"><h4>${esc(S.listen.title)}</h4><div class="artists">${S.listen.artists.map(a =>
      `<a href="${a.links.youtube}" target="_blank" rel="noopener"${acts.has(a.name) ? ' class="act1"' : ''}>${esc(a.name)}</a>`).join('')}</div>
      <div class="meta">${S.listen.artists.length} artists: the stage's ${acts.size} acts first, then its scene</div></div>`;
  }
  let st; try { st = await api('/api/spotify/status'); } catch (e) { row.hidden = true; return; }
  row.hidden = !st.configured;
  if (!st.configured) return;
  if (!st.connected) {
    row.innerHTML = `<button class="go" id="spConnect">Connect Spotify</button><span class="micro">to keep it as a playlist</span>`;
    $('#spConnect').onclick = () => { store.set('moment', S.moment); location.href = '/api/spotify/login?back=' + encodeURIComponent(location.origin + location.pathname); };
    return;
  }
  row.innerHTML = out ? `<a class="go btnlink" href="${esc(out.url)}" target="_blank" rel="noopener">Open in Spotify</a>
      <span class="micro">${out.tracks} tracks${out.missing.length ? `, ${out.missing.length} not on Spotify` : ''}</span>`
    : `<button class="go" id="spMake">Make a Spotify playlist</button><span class="micro">as ${esc(st.user || 'you')}</span>`;
  if ($('#spMake')) $('#spMake').onclick = async e => {
    busy(e.target, true, 'Finding tracks…');
    try { renderListen(await api(`/api/profile/${S.me.id}/listen/spotify`, { json: { route: r } })); toast('Playlist made.', true); }
    catch (err) { toast(err.message); busy(e.target, false); }
  };
}
// back from Spotify's sign-in: open On the go on the playlist again
if (location.hash === '#onthego') {
  history.replaceState(null, '', '#' + (store.get('moment', 'out')));
  document.body.classList.add('more');
  const wait = setInterval(() => { if (S.me && currentRoute()) { clearInterval(wait); renderListen(); } }, 300);
  setTimeout(() => clearInterval(wait), 15000);
}

// ------------------------------------------------------------ live job updates
function connectWS() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data); if (m.type !== 'job') return;
    S.jobs.set(m.job.id, m.job);
    if (S.crateJobs.includes(m.job.id)) renderCrate(); else mapRenders();
    if (S.mashJobs.includes(m.job.id)) renderMash();
  };
  ws.onclose = () => setTimeout(connectWS, 3000);
  setInterval(() => ws.readyState === 1 && ws.send('ping'), 20000);
}
setInterval(async () => {
  const pending = [...S.crateJobs, ...S.mashJobs].map(id => S.jobs.get(id)).filter(j => j && (j.status === 'queued' || j.status === 'running'));
  if (!pending.length) return;
  for (const j of pending) { try { S.jobs.set(j.id, await api('/api/jobs/' + j.id)); } catch (e) {} }
  renderCrate(); if (pending.some(j => S.mashJobs.includes(j.id))) renderMash();
}, 2000);
