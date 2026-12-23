// Ties the page together: settings, the running day, the 3D view and the panels around it.
import { problems, nextMoves } from '../advisor.js';
import { DAY, DEFAULTS, EVENTS, FLEETS, FREIGHT, SECURITY, SETUPS, WEATHER, cleanConfig } from '../config.js';
import { DemoFleet } from '../link/fleet.js';
import { sampleDay } from '../schedule.js';
import { average, buildDay } from '../score.js';
import { DockSim } from '../sim.js';
import { clock } from '../time.js';
import { VIEWS, createScene } from '../view/scene.js';
import { CARDS, Dash, stateOf } from './dash.js';
import { dataDialog, dialog, linkDialog, messageDialog, shareDialog } from './dialogs.js';
import { $, button, h, icon, minutes, money, percent, put, store, toast } from './dom.js';
import { Improve } from './improve.js';
import { Setup } from './setup.js';

const SEED = 2026, PREVIEW = 7.4 * 60, START = 5.6 * 60, SPEEDS = [10, 20, 60, 300];
const framed = window.self !== window.top;   // inside another page, a link to this address would not open there
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = { cfg: { ...DEFAULTS, ...SETUPS.dark.set }, data: null, mode: 'setup', t: PREVIEW, playing: true, speed: 20, selected: null, hover: null, livery: '#17a673', seed: SEED };
let sim, day, ahead, scene = null, fleet = null, last = 0, drawn = 0, guess = null;

/* ---------- the day ---------- */
const base = (seed = state.seed) => (state.data ? state.data.day.trucks : sampleDay(seed, state.cfg.volume, state.cfg.pattern));
function days(n) {   // typical days for averages: sample days, or the client's own
  if (!state.data) return Array.from({ length: n }, (_, i) => ({ base: sampleDay(SEED + i, state.cfg.volume, state.cfg.pattern), seed: SEED + i }));
  const all = state.data.pick === 'typical' ? state.data.days : [state.data.day]; return Array.from({ length: n }, (_, i) => ({ base: all[i % all.length].trucks, seed: SEED + i }));
}
const siteKey = c => ['layout', 'doors', 'autoDoors', 'stalls', 'pads', 'yardTractors', 'autoGate', 'autoYard', 'lifts', 'carts', 'vanBays', 'sorters', 'sortRobots'].map(k => c[k]).join() + (c.lastMile > 0);
let built = '';
function rebuild(t = state.t, events = []) {
  day = buildDay(base(), state.cfg, state.seed); sim = new DockSim(day, state.cfg, events); sim.advance(t); state.t = t;
  if (scene && built !== siteKey(state.cfg)) { built = siteKey(state.cfg); scene.build(state.cfg); } foresee();
}
// Run the same day to its end once, for the small history lines, the marks on the time bar and the end time.
function foresee() {
  const run = new DockSim(day, state.cfg, sim.events), history = Object.fromEntries(Object.keys(CARDS).map(k => [k, []]));
  for (let t = 0; t <= DAY; t += 30) { run.advance(t); const k = run.kpis(); for (const [key, c] of Object.entries(CARDS)) history[key].push(t ? c.value(k, run) : null); }
  run.finish(1.75 * DAY); ahead = { history, end: Math.min(1.75 * DAY, Math.max(DAY, Math.ceil(run.t / 30) * 30)), arrivals: run.trucks.filter(u => u.tl.arrive >= 0 && u.tl.arrive < DAY).map(u => [u.tl.arrive, u.driverless, u.stranger]), alerts: run.log.filter(e => e.kind === 'bad' && e.t >= 0).map(e => e.t) };
  drawMarks();
}
function jump(t) { t = Math.max(0, Math.min(ahead.end, t)); if (t < state.t) { sim = new DockSim(day, state.cfg, sim.events); shown = Infinity; } sim.advance(t); state.t = t; refresh(true); }

/* ---------- settings ---------- */
let wait = 0;
function change(set, focus) {
  if (focus && scene && VIEWS[focus]) scene.view(focus); if (!Object.keys(set).length) return;
  Object.assign(state.cfg, cleanConfig({ ...state.cfg, ...set })); store.set('cfg', state.cfg); history.replaceState(null, '', location.pathname + location.search); clearTimeout(wait);
  wait = setTimeout(() => { rebuild(); expect(); refresh(true); }, 70);
}
function apply(set, quiet) { Object.assign(state.cfg, cleanConfig({ ...state.cfg, ...set })); store.set('cfg', state.cfg); rebuild(state.mode === 'live' ? state.t : PREVIEW); expect(); setup.draw(); refresh(true); if (!quiet) toast('Changed. The day continues with the new set-up.', 'good'); }
const mixName = () => { const c = state.cfg, own = Object.values(SETUPS).find(x => Object.entries(x.set).every(([k, v]) => c[k] === v)); return own?.name ?? 'Your own set-up'; };

// What to expect from these settings, before the day starts.
function expect() {
  const k = average(days(4), state.cfg), before = guess; guess = k; const issues = problems(state.cfg, base()); if (!issues.length && !k.finished) issues.push('More arrives than this site can unload. Add robots, crews or hours.');
  const row = (name, f, show, eps) => { const v = f(k), d = before && f(before) != null && v != null ? v - f(before) : 0; return h('div', h('span', name), h('b', show(v)), Math.abs(d) > eps ? h(`i.${d < 0 ? 'down' : 'up'}`, `${d < 0 ? '▾' : '▴'} ${show(Math.abs(d))}`) : null); };
  put($('expect'), h('h2', mixName()), h('p', `${base().length} trucks a day${state.data ? ' from your data' : ''}, ${FREIGHT[Object.keys(FREIGHT).find(f => FREIGHT[f].set.reefer === state.cfg.reefer && FREIGHT[f].set.floor === state.cfg.floor)]?.name.toLowerCase() ?? 'your own mix'}`),
    h('div.nums', row('Truck time on site', x => x.all.turn, minutes, 1), row('Held past free time', x => x.all.heldPct, percent, 1), state.cfg.lastMile ? row('From truck to van', x => x.vans.handoff, minutes, 2) : row('Arrival to empty', x => x.toEmpty, minutes, 2), row('Cost a day', x => x.cost, money, 25)),
    issues.length ? h('p.warn', icon('alert', 15), issues[0]) : null, button('Start the day', () => mode('live'), { cls: 'primary big', ico: 'play' }));
}

/* ---------- steps ---------- */
function mode(next) {
  if (next === state.mode) return; const from = state.mode; state.mode = next; document.body.dataset.mode = next; improve.stop(); select(null); $('throw').hidden = true;
  if (next === 'setup') { rebuild(PREVIEW); state.speed = 20; state.playing = true; setup.draw(); scene?.view('overview'); if (!still) scene?.orbit(0.25); }
  if (next === 'live') { if (from === 'setup' || state.t < 1) { rebuild(START); state.speed = 20; } state.playing = true; shown = sim.log.length; scene?.orbit(0); scene?.view('overview'); }
  if (next === 'improve') { state.playing = false; improve.show(); }
  drawModes(); drawPlayer(); resize(); refresh(true);
}
const drawModes = () => put($('modes'), ...[['setup', 'Set up'], ['live', 'Watch it run'], ['improve', 'Improve']].map(([k, n], i) => h('button', { type: 'button', 'aria-current': state.mode === k ? 'step' : null, onclick: () => mode(k) }, h('i', String(i + 1)), h('span', n))));
function drawTools() {
  put($('tools'), button('Your data', openData, { ico: 'upload', title: 'Use your own receiving data' }), button('Fleet link', linkDialog, { ico: 'shield', title: 'How trucks connect' }), button('Share', share, { ico: 'share', title: 'Send this set-up to someone' }));
}
function openData() { dataDialog({ data: state.data, sample: () => [{ date: '2026-11-16', trucks: buildDay(sampleDay(1, 20), state.cfg, 1) }, { date: '2026-11-17', trucks: buildDay(sampleDay(2, 26), state.cfg, 2) }], use: d => { state.data = d; toast(`Your data is loaded: ${d.day.trucks.length} trucks.`, 'good'); reload(); }, clear: () => { state.data = null; reload(); } }); }
function reload() { rebuild(state.mode === 'live' ? START : PREVIEW); expect(); setup.draw(); if (state.mode === 'improve') improve.show(); refresh(true); }
function share() {
  const code = String(new URLSearchParams(Object.entries(state.cfg).filter(([k, v]) => v !== DEFAULTS[k]))), url = framed ? null : `${location.href.split('#')[0]}#${code}`; if (url) history.replaceState(null, '', url);
  shareDialog({ code: code || 'share=0', url, open: text => { const found = Object.fromEntries(new URLSearchParams(text.trim().replace(/^.*#/, ''))); if (!Object.keys(found).some(k => k in DEFAULTS)) return false; state.cfg = cleanConfig(found); store.set('cfg', state.cfg); history.replaceState(null, '', location.pathname + location.search); reload(); return true; } });
}

/* ---------- playback ---------- */
function drawPlayer() {
  const play = button('', () => { if (state.t >= ahead.end) jump(START); state.playing = !state.playing; drawPlayer(); }, { ico: state.playing ? 'pause' : 'play', title: state.playing ? 'Pause' : 'Play', cls: 'round' });
  const track = h('input', { type: 'range', id: 'track', min: 0, max: ahead.end, step: 1, value: Math.round(state.t), 'aria-label': 'Time of day', oninput: e => jump(+e.target.value) });
  put($('player'), play, button('', () => { const n = sim.trucks.filter(u => ['scheduled', 'planned', 'approach'].includes(u.st) && u.arrive > state.t + 2).sort((a, b) => a.arrive - b.arrive)[0]; if (n) { jump(n.arrive - 1); state.playing = true; scene?.view('gate'); drawPlayer(); } }, { ico: 'next', title: 'Skip to the next arrival', cls: 'round' }),
    h('div.bar', h('div', { id: 'marks' }), track), h('div.speeds', { role: 'group', 'aria-label': 'Speed' }, SPEEDS.map(v => h('button', { type: 'button', 'aria-pressed': String(state.speed === v), onclick: () => { state.speed = v; state.playing = true; drawPlayer(); } }, `${v}×`))),
    button('Test it', () => { const x = $('throw'); x.hidden = !x.hidden; }, { ico: 'bolt', title: 'Throw a problem at the site' })); drawMarks();
}
function drawMarks() {
  const box = $('marks'); if (!box) return; const end = ahead.end, x = m => `${m / end * 100}%`, night = [[0, 360], [1200, 1800], [2640, 3240]].map(([a, b]) => [a, Math.min(b, end)]).filter(([a, b]) => b > a);
  put(box, ...night.map(([a, b]) => h('i.night', { style: { left: x(a), width: x(b - a) } })), ...ahead.arrivals.map(([t, av, bad]) => h(`i.${bad ? 'bad' : av ? 'av' : 'driver'}`, { style: { left: x(t) } })), ...sim.events.map(e => h('i.event', { style: { left: x(e.t) } })), ...Array.from({ length: Math.floor(end / 360) + 1 }, (_, i) => h('span', { style: { left: x(i * 360) } }, i === 4 ? '24:00' : clock(i * 360)))); $('track').max = end;
}
$('throw').append(h('h3', 'What if…'), ...Object.entries(EVENTS).map(([k, e]) => h('button', { type: 'button', onclick: () => { sim.inject(k); foresee(); $('throw').hidden = true; if (k === 'fake' || k === 'seal' || k === 'rush' || k === 'link') scene?.view('gate'); if (k === 'fake' || k === 'seal') { dash.tab = 'security'; dash.drawTabs(); } state.playing = true; drawPlayer(); refresh(true); } }, h('b', e.name), h('small', e.text))));

/* ---------- one truck ---------- */
const unitOf = key => sim.lastMile.vans.find(v => v.key === key && v.st !== 'gone') ?? sim.trucks.find(u => u.key === key) ?? sim.tractors.find(T => T.id === key) ?? [...sim.stalls, ...sim.doors].map(p => p.unit).concat(sim.tractors.map(T => T.towing)).find(u => u?.trailer && `${u.key}|t` === key);
function select(key) { state.selected = key; if (!key) scene?.follow(null); drawTruck(); }
function drawTruck() {
  const box = $('truck'), u = state.selected && unitOf(state.selected); box.hidden = !u; if (!u) { state.selected = null; return; }
  const follow = button(scene?.following === state.selected ? 'Stop following' : 'Follow', () => { scene?.follow(scene.following === state.selected ? null : state.selected); drawTruck(); }, { ico: 'target', cls: 'small' }), close = button('', () => select(null), { ico: 'close', cls: 'ghost small', title: 'Close' });
  if (u.home) { put(box, h('header', h('b', `Yard tractor ${u.id.slice(1)}`), close), h('p', u.st ? { fetch: 'Fetching a trailer', tow: `Towing ${u.towing?.id ?? 'a trailer'}`, home: 'Driving back' }[u.st] : 'Ready'), h('dl', h('dt', 'Moves so far'), h('dd', String(u.jobs.filter(j => j[0] >= 0).length))), h('div.row', follow)); return; }
  if (u.van) {
    put(box, h('header', h('b', `Van ${u.id}`), h(`span.tag${state.cfg.fleet === 'auto' ? '.av' : '.driver'}`, FLEETS[state.cfg.fleet].name.replace(/s$/, '')), close), h('p', stateOf(u)), h('dl', h('dt', 'Leaves at'), h('dd', clock(u.due)), u.load ? [h('dt', 'Load'), h('dd', `${Math.round(u.load * 40)} parcels`), h('dt', 'Oldest freight'), h('dd', `in since ${clock(Math.min(...u.freight.map(f => f.arrive)))}`)] : null),
      u.st === 'loading' ? h('div.meter', h('div', h('span', 'Loaded'), h('b', percent(Math.min(100, (state.t - u.tl.start) / u.tl.need * 100)))), h('i', h('em', { style: { width: `${Math.min(100, (state.t - u.tl.start) / u.tl.need * 100)}%` } }))) : null, h('div.row', follow)); return;
  }
  const tl = u.tl, stay = tl.arrive != null ? (tl.out ?? state.t) - tl.arrive : null, free = state.cfg.free, kind = { dry: 'Dry pallets', reefer: 'Refrigerated', floor: 'Loose cases' }[u.type];
  put(box, h('header', h('b', u.id), h(`span.tag${u.driverless ? '.av' : '.driver'}`, u.trailer ? 'Trailer' : u.driverless ? 'Driverless' : 'With a driver'), close), h('p', stateOf(u)), h('dl', h('dt', 'Carrier'), h('dd', u.carrier), u.stranger ? null : [h('dt', 'Load'), h('dd', `${u.pallets} pallets, ${kind.toLowerCase()}`)], h('dt', 'Slot'), h('dd', `${clock(u.appt)}${u.paced ? `, moved ${Math.round(u.paced)} min` : ''}`), h('dt', tl.arrive != null ? 'Arrived' : 'Due'), h('dd', clock(tl.arrive ?? u.arrive ?? u.appt))),
    stay != null && !u.trailer && !u.stranger ? h('div.meter', h('div', h('span', 'Time on site'), h('b', minutes(stay))), h('i', h('em', { class: stay > free ? 'bad' : stay > free * 0.75 ? 'warn' : '', style: { width: `${Math.min(100, stay / free * 100)}%` } })), h('small', stay > free ? `${Math.round(stay - free)} min past free time` : `${Math.round(free - stay)} min of free time left`)) : null,
    h('div.row', follow, u.driverless && !u.trailer && tl.arrive != null ? button('Security', () => verify(u).then(r => messageDialog(u, r)), { ico: 'shield', cls: 'small' }) : null));
}
const verify = async u => { fleet ??= DemoFleet.create(); return (await fleet).check(u); };
const checked = () => { const pick = state.selected && sim.trucks.find(u => u.key === state.selected); return pick?.driverless && pick.tl.arrive != null ? pick : sim.trucks.filter(u => u.driverless && u.tl.arrive >= 0 && ['gate', 'toBay', 'review', 'flagged'].includes(u.st) || (u.driverless && u.tl.gate >= 0 && (u.scored || u.stranger))).sort((a, b) => b.tl.arrive - a.tl.arrive)[0]; };

/* ---------- advice ---------- */
let advised = { key: '' };
const fixKey = () => JSON.stringify(state.cfg) + (state.data?.name ?? '') + (state.data?.pick ?? '');
function advice() { if (advised.key !== fixKey()) { const r = nextMoves(days(5), state.cfg); advised = { key: fixKey(), ...r, met: r.now.miss < 0.002 }; } return advised; }

/* ---------- drawing ---------- */
const app = { select, apply, mode, advice, fixKey, verify, checked, days, refresh: f => refresh(f), config: () => ({ ...state.cfg }), checksInUse: () => SECURITY[state.cfg.security].checks, message: u => verify(u).then(r => messageDialog(u, r)) };
const dash = new Dash({ app, store }), improve = new Improve({ app, store });
const setup = new Setup({ cfg: () => state.cfg, change, hasData: () => state.data?.name ?? null, openData, livery: { get value() { return state.livery; }, set(c) { state.livery = c; store.set('livery', c); scene?.colors({ av: c }); } } });

let shown = 0;
function feed() {   // new alerts slide in over the dock and leave again
  const fresh = Math.max(0, sim.log.length - shown); if (shown > sim.log.length || fresh > 12) { shown = sim.log.length; return; }
  for (const e of sim.log.slice(0, fresh).reverse()) if (e.kind === 'bad' || e.kind === 'warn' || (e.kind === 'av' && /eases off/.test(e.text))) { const el = h(`div.${e.kind}`, h('time', clock(e.t)), h('span', e.text)); $('feed').append(el); setTimeout(() => el.remove(), 9000); while ($('feed').children.length > 4) $('feed').firstChild.remove(); } shown = sim.log.length;
}
function refresh(force) {
  const now = performance.now(); if (!force && now - drawn < 220) return; drawn = now; if (state.mode === 'improve') return; const k = sim.kpis(), t = state.t, wx = sim.weather(t);
  const kind = wx ? Object.values(WEATHER).find(w => w === wx) : WEATHER.clear, night = t % DAY < 6 * 60 || t % DAY > 20 * 60; put($('time'), h('b', clock(t)), h('span', icon(wx ? Object.keys(WEATHER).find(x => WEATHER[x] === wx) : night ? 'moon' : 'sun', 16), state.mode === 'setup' ? 'Live preview' : t >= DAY ? 'Next day' : kind.name));
  if (state.mode !== 'live') return; dash.drawCards(k, sim, ahead.history, t); dash.drawPanel(k, sim, t); feed(); drawTruck(); const track = $('track'); if (track && document.activeElement !== track) track.value = Math.round(t); if (track) track.style.setProperty('--p', `${t / ahead.end * 100}%`);
}
const draw = dt => { const wx = sim.weather(); scene.render(sim, state.t, { dt, speed: state.playing ? state.speed : 20, selected: state.selected, hover: state.hover, sky: wx && Object.keys(WEATHER).find(k => WEATHER[k] === wx) }); };
let slow = 0, quality = Math.min(devicePixelRatio || 1, 1.75);
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; if (state.mode === 'improve' || document.hidden) return;
  if (state.playing) {
    let t = state.t + dt * state.speed / 60; if (state.mode === 'setup' && t > 20 * 60) { rebuild(PREVIEW); t = PREVIEW; }
    if (t >= ahead.end) { t = ahead.end; state.playing = false; drawPlayer(); const k = sim.kpis(); toast(k.finished ? `The day is done: ${k.unloaded} trucks unloaded, ${minutes(k.all.turn)} on site on average.` : 'The day is over, and the site never caught up.', k.finished ? 'good' : 'bad'); } sim.advance(t); state.t = t;
  }
  if (scene) {
    draw(dt);
    const key = state.hover ?? state.selected, at = key && scene.screen(key), u = at && unitOf(key), tag = $('label'); tag.hidden = !u; if (u) { tag.style.transform = `translate(${at.x}px,${at.y}px)`; const text = u.home ? `Yard tractor ${u.id.slice(1)}` : `${u.van ? 'Van ' : ''}${u.id} · ${stateOf(u)}`; if (tag.textContent !== text) tag.textContent = text; }
    slow = slow * 0.95 + dt * 0.05; if (slow > 0.045 && quality > 0.8 && now > 6000) { quality = Math.max(0.8, quality - 0.3); slow = 0; resize(); }   // a slow graphics card gets fewer pixels
  }
  refresh();
}
function resize() {   // draws at once, because a canvas goes blank when its size changes
  const r = $('stage').getBoundingClientRect(); if (scene && r.width && r.height) { scene.resize(Math.round(r.width), Math.round(r.height), quality); draw(0); } if (state.mode === 'live') dash.key = null;
}

/* ---------- start ---------- */
const saved = location.hash.length > 1 ? Object.fromEntries(new URLSearchParams(location.hash.slice(1))) : store.get('cfg'); if (saved) state.cfg = cleanConfig(saved); state.livery = store.get('livery') ?? state.livery;
try { scene = createScene($('scene')); scene.colors({ av: state.livery }); if (!still) scene.orbit(0.25); } catch (e) { console.warn(e); $('stage').classList.add('flat'); $('stage').append(h('p.nogl', 'This browser cannot draw 3D here, so the dock itself is hidden. The numbers and panels below still work.')); }
rebuild(PREVIEW); drawModes(); drawTools(); drawPlayer(); setup.mount($('setup-tabs'), $('setup-body')); dash.mount($('cards'), $('dash-tabs'), $('panel')); improve.mount($('improve-tabs'), $('improve-body')); expect();
$('dash').append(button('', () => dialog('Your dashboard', 'Choose what you want to see while the site runs.', dash.chooser()), { ico: 'tune', title: 'Choose the numbers', cls: 'ghost choose' }));
$('views').append(...Object.entries(VIEWS).map(([k, v]) => h('button', { type: 'button', onclick: () => { scene?.orbit(0); scene?.view(k); } }, v.name)), ...(() => { let roof = false, lines = true; const r = button('', () => { roof = !roof; scene?.roof(roof); r.setAttribute('aria-pressed', String(roof)); }, { ico: 'roof', title: 'Roof', pressed: false, cls: 'ghost' }), l = button('', () => { lines = !lines; scene?.routes(lines); l.setAttribute('aria-pressed', String(lines)); }, { ico: 'route', title: 'Planned routes', pressed: true, cls: 'ghost' }); return [r, l]; })());
const canvas = $('scene'); let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }); canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) select(scene.pick(e.clientX, e.clientY)); down = null; });
let peek = 0; canvas.addEventListener('pointermove', e => { if (e.pointerType === 'touch' || e.buttons || performance.now() - peek < 60) return; peek = performance.now(); state.hover = scene.pick(e.clientX, e.clientY); canvas.style.cursor = state.hover ? 'pointer' : 'grab'; }); canvas.addEventListener('pointerleave', () => { state.hover = null; });
addEventListener('keydown', e => { if (e.target.closest('input,select,textarea,button,dialog') || state.mode !== 'live') return; if (e.key === ' ') { e.preventDefault(); state.playing = !state.playing; drawPlayer(); } else if (e.key === 'ArrowRight') jump(state.t + 10); else if (e.key === 'ArrowLeft') jump(state.t - 10); else if (e.key === 'Escape') select(null); });
new ResizeObserver(resize).observe($('stage')); resize(); refresh(true); requestAnimationFrame(loop);
function restore(old) {   // puts a visitor back where they were, after the page was replaced by a newer version
  state.cfg = cleanConfig(old.cfg); state.data = old.data ?? null; expect(); setup.draw(); if (old.mode && old.mode !== 'setup') mode(old.mode); else reload(); if (old.mode === 'live') jump(old.t);
}
window.dock = { state, get sim() { return sim; }, scene, jump, mode, restore };
