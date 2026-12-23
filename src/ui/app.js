import { DAY, DEFAULTS, RANGES, SETUPS } from '../config.js';
import { readTrucks, writeTrucks } from '../csv.js';
import { applyMix, sampleDay } from '../schedule.js';
import { BENCHMARKS, buildDay, compareSetups, grade, summary, sweepShare } from '../score.js';
import { DockSim } from '../sim.js';
import { LAYOUTS, doorGroups } from '../site.js';
import { clock } from '../time.js';
import { lineChart } from './charts.js';
import { COLORS, drawGantt, drawYard, toSite, unitAt } from './draw.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const int = n => Math.round(n).toLocaleString('en-US'), usd = n => `$${int(n)}`;
const mins = v => v == null ? '–' : v >= 600 ? `${(v / 60).toFixed(1)} h` : `${Math.round(v)} min`, pct = v => v == null ? '–' : `${Math.round(v)}%`;
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', String(on(b))));

const FIRST_SEED = 2026, DAYS = 10;
const cfg = { ...DEFAULTS, ...SETUPS.yard.set };
const state = { seed: FIRST_SEED, base: null, own: null, sim: null, clock: 0, speed: 180, playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, selected: null, tab: 'compare' };

/* ---------- running a day ---------- */
const baseFor = seed => state.own ?? sampleDay(seed, cfg.volume);
const averageDays = () => Array.from({ length: DAYS }, (_, i) => ({ base: baseFor(state.seed + i), seed: state.seed + i }));
function restart(play = true) {
  state.base = baseFor(state.seed); state.sim = new DockSim(buildDay(state.base, cfg, state.seed), { ...cfg }); state.clock = 0; state.selected = null;
  if (play) setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  syncControls(); renderTrucks(); renderTab(); renderLive();
}
let pending = 0;
const changed = () => { clearTimeout(pending); pending = setTimeout(restart, 150); };
function setPlaying(on) { state.playing = on; $('#play').textContent = on ? 'Pause' : state.sim?.done ? 'Replay' : 'Play'; }

/* ---------- settings ---------- */
const UNITS = {
  share: v => `${v}%`, dropShare: v => `${v}%`, late: v => `${v}%`, assist: v => `${v}%`, driverSpread: v => `± ${v} min`, avSpread: v => `± ${v} min`,
  assistMin: v => `${v} min`, gateManual: v => `${v} min`, gateAuto: v => `${v} min`, launchMin: v => `${v} min`, shiftHours: v => `${v} h`, shiftStart: v => clock(v * 60),
  free: v => `${v / 60} h`, detRate: v => `$${v}/h`, wage: v => `$${v.toFixed(2)}/h`, robotDay: v => `$${v}/day each`, yardDay: v => `$${v}/day each`, gateDay: v => `$${v}/day`,
};
const show = key => (UNITS[key] ?? String)(cfg[key]);
for (const el of $$('[data-range]')) {
  const key = el.dataset.range, [min, max, step] = RANGES[key];
  el.className = 'f'; el.innerHTML = `<label for="${key}">${el.dataset.label}</label><output for="${key}"></output><input type="range" id="${key}" min="${min}" max="${max}" step="${step}">`;
  el.querySelector('input').addEventListener('input', e => { cfg[key] = +e.target.value; el.querySelector('output').textContent = show(key); syncControls(); changed(); });
}
for (const key of ['aroundClock', 'autoYard', 'autoGate']) $(`#${key}`).addEventListener('change', e => { cfg[key] = e.target.checked; changed(); });
for (const el of $$('[data-choice]')) el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cfg[el.dataset.choice] = b.dataset.v; changed(); syncControls(); } });
$('#setups').innerHTML = Object.entries(SETUPS).map(([k, s]) => `<button data-k="${k}"><b>${s.name}</b>${s.text}</button>`).join('');
$('#setups').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { Object.assign(cfg, SETUPS[b.dataset.k].set); restart(); } });
$('#lays').innerHTML = Object.entries(LAYOUTS).map(([k, L]) => `<button data-k="${k}" title="${L.text}"><span class="pic"></span>${L.name}</button>`).join('');
$('#lays').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cfg.layout = b.dataset.k; restart(); } });

function layoutIcon(key) {
  let s = '<svg viewBox="0 0 60 36" aria-hidden="true"><rect x="13" y="8" width="34" height="19" rx="1.5" fill="#24262c" stroke="rgba(255,255,255,.35)" stroke-width=".8"/>';
  const groups = doorGroups({ ...cfg, layout: key, doors: 6, autoDoors: 3 }), front = groups.filter(g => g[0] === 'S').reduce((n, g) => n + g[2], 0); let i = 0;
  for (const [wall, type, n] of groups) for (let k = 0; k < n; k++) {
    s += wall === 'E' ? `<rect x="47" y="${11 + k * 5}" width="4" height="3.4" rx=".5" fill="${COLORS[type]}"/>` : `<rect x="${wall === 'N' ? 23 + k * 5 : 30 - front * 2.5 + i++ * 5 + 0.8}" y="${wall === 'N' ? 4 : 27}" width="3.4" height="4" rx=".5" fill="${COLORS[type]}"/>`;
  }
  return `${s}</svg>`;
}
function syncControls() {
  for (const el of $$('[data-range]')) { const key = el.dataset.range; el.querySelector('input').value = cfg[key]; el.querySelector('output').textContent = show(key); }
  for (const key of ['aroundClock', 'autoYard', 'autoGate']) $(`#${key}`).checked = cfg[key];
  for (const el of $$('[data-choice]')) press([...el.children], b => b.dataset.v === cfg[el.dataset.choice]);
  press($$('#setups button'), b => Object.entries(SETUPS[b.dataset.k].set).every(([k, v]) => cfg[k] === v));
  $$('#lays button').forEach(b => { b.querySelector('.pic').innerHTML = layoutIcon(b.dataset.k); }); press($$('#lays button'), b => b.dataset.k === cfg.layout);
  const auto = $('[data-range=autoDoors]'), shared = cfg.layout === 'shared', input = auto.querySelector('input');
  input.max = cfg.doors - 1; if (cfg.autoDoors > cfg.doors - 1) { cfg.autoDoors = cfg.doors - 1; auto.querySelector('output').textContent = show('autoDoors'); }
  input.value = cfg.autoDoors; input.disabled = shared; auto.classList.toggle('off', shared);
  const volume = $('[data-range=volume]'); volume.querySelector('input').disabled = !!state.own; volume.classList.toggle('off', !!state.own); if (state.own) volume.querySelector('output').textContent = state.own.length;
  $('#layHint').textContent = LAYOUTS[cfg.layout].text;
}

/* ---------- playback ---------- */
$('#speed').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { state.speed = +b.dataset.v; press($$('#speed button'), x => x === b); } });
$('#play').onclick = () => { if (state.sim.done) { restart(); setPlaying(true); } else setPlaying(!state.playing); };
$('#restart').onclick = () => { restart(); setPlaying(true); };
$('#end').onclick = () => { state.sim.finish(); state.clock = state.sim.t; setPlaying(false); renderLive(); };
let last = performance.now(), painted = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; const sim = state.sim;
  if (state.playing) {
    state.clock += dt * state.speed / 60; sim.advance(state.clock);
    if (sim.done || state.clock > 3 * DAY) { setPlaying(false); renderLive(); }
  }
  drawYard($('#yard'), sim, state.clock, state.selected);
  if (now - painted > 250) { painted = now; renderLive(); }
  requestAnimationFrame(frame);
}

/* ---------- live panels ---------- */
const WORD = { good: '✓ meets', warn: '! close', bad: '✕ misses' };
const pill = g => g ? `<span class="pill ${g}">${WORD[g]}</span>` : '';
const target = key => `target ≤ ${BENCHMARKS[key].good}${BENCHMARKS[key].unit === '%' ? '%' : ' min'}`;
function renderLive() {
  const sim = state.sim, k = sim.kpis(), c = sim.cfg; $('#clock').textContent = clock(state.clock);
  const s = summary(k), worst = Object.keys(BENCHMARKS).filter(key => grade(key, k) === 'bad'), close = Object.keys(BENCHMARKS).filter(key => grade(key, k) === 'warn');
  const stuck = !k.finished && state.clock >= 3 * DAY - 1, names = l => l.map(key => BENCHMARKS[key].label.toLowerCase()).join(', ');
  $('#verdict').innerHTML = `<div class="verdict ${stuck || worst.length ? 'bad' : close.length ? 'warn' : s.of ? 'good' : ''}">${stuck ? 'This dock cannot keep up: trailers from today are still full two days later. Add crews, robots or doors.' : !s.of ? 'Nothing to score yet.' : `${k.finished ? 'Full day' : 'So far'}: meets ${s.met} of ${s.of} targets.${worst.length ? ` Misses: ${names(worst)}.` : ''}${close.length ? ` Close: ${names(close)}.` : ''}`}</div>`;
  const tile = (label, value, sub, key, full) => `<div class="k${full ? ' full' : ''}">${label}<div class="v">${value}</div>${sub}${key ? `<br>${pill(grade(key, k))}` : ''}</div>`;
  const num = v => v == null ? '–' : `${Math.round(v)}<small>min</small>`;
  $('#kpis').innerHTML = [
    tile('Trailers emptied', `${k.unloaded}<small>of ${k.total}</small>`, `${int(k.pallets)} pallets`),
    tile('Arrived off shift', `${k.night}<small>trucks</small>`, 'while no crew was working'),
    tile('Turn time, with driver', num(k.driver.turn), target('driverTurn'), 'driverTurn'),
    tile('Turn time, driverless', num(k.av.turn), target('avTurn'), 'avTurn'),
    tile('Held past free time', pct(k.all.heldPct), `${k.all.held} of ${k.arrived} trucks`, 'held'),
    tile('Arrival to empty trailer', num(k.toEmpty), `longest ${mins(k.toEmptyMax)}`, 'toEmpty'),
    tile('Unloading capacity used', pct(k.unloadUse), [k.crewUse != null && `crews ${pct(k.crewUse)}`, k.robotUse != null && `robots ${pct(k.robotUse)}`].filter(Boolean).join(' · '), 'unload'),
    tile('Yard tractors busy', pct(k.yardUse), `doors occupied ${pct(k.doorUse)}${k.turnedAway ? ` · ${k.turnedAway} could not drop` : ''}`),
    tile(k.finished ? 'Dock cost, full day' : 'Dock cost so far', usd(k.cost), `labor ${usd(k.labor)} · equipment ${usd(k.equipment)} · detention ${usd(k.detention)}${k.costPerPallet ? ` · $${k.costPerPallet.toFixed(2)} a pallet` : ''}`, null, true),
  ].join('');
  const dot = { driver: COLORS.driver, av: COLORS.av, warn: '#fab219', bad: COLORS.crit, info: COLORS.muted };
  const feed = sim.log.filter(e => e.t >= 0).slice(0, 40).map(e => `<li><time>${clock(e.t % DAY)}</time><i style="background:${dot[e.kind]}"></i><span>${esc(e.text)}</span></li>`).join('') || '<li><time></time><i></i><span>Nothing yet.</span></li>';
  if (feed !== renderLive.feed) { renderLive.feed = feed; $('#feed').innerHTML = feed; }
  renderCard(); if (state.tab === 'trucks') updateTrucks();
  drawGantt($('#gantt'), sim, state.clock);
}
const STATUS = {
  scheduled: 'Scheduled', gateQueue: 'In the gate queue', gate: 'Checking in', toDrop: 'Parking its trailer', waiting: 'Waiting for a door', toDoor: 'Backing in', docked: 'At the door, waiting to be unloaded', unloading: 'Unloading',
  paperwork: 'Signing out', hooking: 'Hooking up an empty', padQueue: 'Waiting for a launch pad', toPad: 'Going to a launch pad', launchCheck: 'Launch inspection', leaving: 'Leaving', gone: 'Left the site',
  fetching: 'Being moved to a door', pull: 'Empty, still at the door', pulling: 'Being moved to the yard', empty: 'Empty, in the yard', claimed: 'Empty, being picked up',
};
const truckOf = key => state.sim.trucks.find(u => u.key === key);
function renderCard() {
  const u = state.selected && truckOf(state.selected), row = (l, v) => `<div class="row"><b>${l}</b><span>${v}</span></div>`;
  if (!u) { $('#card').innerHTML = '<h2>Selected truck</h2><p class="hint">Click a truck in the yard or a row in the truck list.</p>'; return; }
  const on = u.tl.arrive != null, box = u.dropped;
  $('#card').innerHTML = `<h2>${esc(u.id)}</h2>${row('Type', u.driverless ? 'Driverless' : 'With driver')}${row('Carrier', esc(u.carrier))}${row('Appointment', clock((u.appt + DAY) % DAY))}${row('Arrived', on ? clock((u.tl.arrive + DAY) % DAY) : 'Not yet')}${row('Pallets', u.pallets)}${row('Truck', STATUS[u.st])}${box ? row('Trailer', STATUS[box.st] ?? 'Left the site') : ''}${on ? row('Truck time on site', mins((u.tl.out ?? state.clock) - u.tl.arrive)) : ''}${u.assist ? row('Remote help', `${u.assist} min`) : ''}`;
}
const yard = $('#yard'), tip = $('#tip');
yard.addEventListener('pointermove', e => {
  const u = unitAt(state.sim, state.clock, toSite(yard, e)); yard.style.cursor = u ? 'pointer' : ''; tip.hidden = !u; if (!u) return;
  tip.innerHTML = `<b>${esc(u.id)}</b> · ${u.trailer ? 'trailer' : u.driverless ? 'driverless' : 'with driver'}<br>${STATUS[u.st]}<br><span>${u.pallets} pallets${u.empty ? ' delivered' : ''}</span>`;
  const r = yard.closest('.yard').getBoundingClientRect(); tip.style.left = `${Math.min(e.clientX - r.left + 12, r.width - 220)}px`; tip.style.top = `${e.clientY - r.top + 12}px`;
});
yard.addEventListener('pointerleave', () => { tip.hidden = true; });
yard.addEventListener('click', e => { const u = unitAt(state.sim, state.clock, toSite(yard, e)); state.selected = u ? u.key : null; renderCard(); });

/* ---------- tabs ---------- */
$$('.tabs button').forEach(b => { b.onclick = () => { state.tab = b.dataset.t; $$('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b))); $$('[data-tab]').forEach(p => { p.hidden = p.dataset.tab !== state.tab; }); renderTab(); }; });
function renderTab() { if (state.tab === 'compare') renderCompare(); else if (state.tab === 'share') renderShare(); else updateTrucks(); }

const ROWS = [
  ['Turn time, with driver', k => mins(k.driver.turn), 'driverTurn'], ['Turn time, driverless', k => mins(k.av.turn), 'avTurn'], ['Trucks held past free time', k => pct(k.all.heldPct), 'held'],
  ['Arrival to empty trailer', k => mins(k.toEmpty), 'toEmpty'], ['Longest, on the worst day', k => mins(Math.max(...k.runs.map(r => r.toEmptyMax ?? 0)))], ['Unloading capacity used', k => pct(k.unloadUse), 'unload'],
  ['Trucks received off shift', k => k.night.toFixed(1)], ['Labor hours a day', k => int(k.laborHours)], ['Labor', k => usd(k.labor)], ['Equipment', k => usd(k.equipment)], ['Detention', k => usd(k.detention)], ['Dock cost a day', k => usd(k.cost)],
];
function renderCompare() {
  const list = compareSetups(averageDays(), cfg), by = key => list.find(x => x.key === key).k, today = by('today'), same = by('arrivals'), yardK = by('yard'), lights = by('lights');
  const change = (a, b, f) => f(a) === f(b) ? `stay at ${f(a)}` : `go from ${f(a)} to ${f(b)}`;
  $('#cmpLead').innerHTML = `The same trucks through each set-up, averaged over ${DAYS} days. Putting driverless trucks on today's dock makes trucks held past free time ${change(today.all.heldPct, same.all.heldPct, pct)}. With a drop yard and an automated gate a driverless truck turns in <b>${mins(yardK.av.turn)}</b> instead of ${mins(same.av.turn)}, but trailers take ${mins(yardK.toEmpty)} to be emptied. Adding robots at night makes that <b>${mins(lights.toEmpty)}</b>.`;
  $('#cmp').innerHTML = `<table class="num"><thead><tr><th>Average day</th>${list.map(x => `<th${x.key === 'yours' ? ' class="you"' : ''}>${x.name}</th>`).join('')}</tr></thead><tbody>${ROWS.map(([name, f, key]) => `<tr><th scope="row">${name}${key ? ` <span class="hint">${target(key).replace('target ', '')}</span>` : ''}</th>${list.map(x => { const g = key && grade(key, x.k); return `<td class="${g ?? ''}${x.key === 'yours' ? ' you' : ''}">${g ? `${WORD[g][0]} ` : ''}${f(x.k)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>${list.some(x => !x.k.finished) ? '<p class="hint">At least one set-up could not empty every trailer within two days, so its times are too low and its detention keeps growing.</p>' : ''}`;
}
function renderShare() {
  const { shares, drop, door } = sweepShare(averageDays(), cfg);
  const two = f => [{ name: 'Dropping the trailer', color: COLORS.av, values: drop.map(f) }, { name: 'Waiting at a door', color: '#9085e9', dash: true, values: door.map(f) }];
  $('#shareLead').innerHTML = state.own?.some(t => t.fixedDriverless != null) ? 'Your list says which trucks are driverless, so only rows left blank change with the share.' : `Everything on the left stays the same except how many trucks are driverless and how they hand over. Averages over ${DAYS} days.`;
  $('#charts').innerHTML = '<div class="chart"></div><div class="chart"></div><div class="chart"></div><div class="chart"></div>'; const [a, b, c, d] = $$('#charts .chart');
  const common = { x: shares, xLabel: v => `${v}%` };
  lineChart(a, { ...common, title: 'Turn time, driverless trucks', note: 'Minutes, by driverless share', series: two(k => k.av.turn), format: v => String(Math.round(v)), target: { value: BENCHMARKS.avTurn.good, label: 'target' } });
  lineChart(b, { ...common, title: 'Trucks held past free time', note: 'Percent of all trucks', series: two(k => k.all.heldPct), format: v => `${Math.round(v)}%`, target: { value: BENCHMARKS.held.good, label: 'target' } });
  lineChart(c, { ...common, title: 'Arrival to empty trailer', note: 'Minutes, average of all trailers', series: two(k => k.toEmpty), format: v => String(Math.round(v)), target: { value: BENCHMARKS.toEmpty.good, label: 'target' } });
  lineChart(d, { ...common, title: 'Dock cost a day', note: 'Labor, equipment and detention', series: two(k => k.cost), format: v => `$${(v / 1000).toFixed(1)}k` });
  $('#shareTable').innerHTML = `<table class="num"><thead><tr><th>Driverless share</th><th>Turn, drop</th><th>Turn, wait</th><th>Held, drop</th><th>Held, wait</th><th>To empty, drop</th><th>To empty, wait</th><th>Cost, drop</th><th>Cost, wait</th></tr></thead><tbody>${shares.map((s, i) => `<tr><th scope="row">${s}%</th>${[[k => mins(k.av.turn)], [k => pct(k.all.heldPct)], [k => mins(k.toEmpty)], [k => usd(k.cost)]].map(([f]) => `<td>${f(drop[i])}</td><td>${f(door[i])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/* ---------- truck list ---------- */
function renderTrucks() {
  const mix = applyMix(state.base, cfg), tog = (f, on, a, b) => `<span class="tog"><button data-f="${f}" data-v="1" aria-pressed="${on}">${a}</button><button data-f="${f}" data-v="0" aria-pressed="${!on}">${b}</button></span>`;
  $('#trucks').innerHTML = `<thead><tr><th>Truck</th><th>Carrier</th><th>Booked</th><th>Appointment</th><th>Pallets</th><th>Truck type</th><th>Hand-over</th><th>Status</th><th>On site</th></tr></thead><tbody>${mix.map(t => `<tr data-k="${esc(t.id)}"><td><b>${esc(t.id)}</b></td><td>${esc(t.carrier)}</td><td>${clock(t.booked)}</td><td>${clock(t.appt)}</td><td>${t.pallets}</td><td>${tog('fixedDriverless', t.driverless, 'Driverless', 'Driver')}</td><td>${t.driverless ? (t.mode === 'drop' ? 'Drops' : 'Waits') : tog('fixedMode', t.mode === 'drop', 'Drops', 'Waits')}</td><td class="st"></td><td class="on"></td></tr>`).join('')}</tbody>`;
  updateTrucks();
}
function updateTrucks() {
  for (const tr of $$('#trucks tr[data-k]')) {
    const u = truckOf(`0|${tr.dataset.k}`); if (!u) continue;
    tr.querySelector('.st').textContent = STATUS[u.st]; tr.querySelector('.on').textContent = u.tl.arrive != null ? mins((u.tl.out ?? state.clock) - u.tl.arrive) : ''; tr.classList.toggle('sel', state.selected === u.key);
  }
}
$('#trucks').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-k]'); if (!tr) return; const b = e.target.closest('button');
  if (!b) { state.selected = `0|${tr.dataset.k}`; renderCard(); updateTrucks(); return; }
  state.own ??= state.base.map(t => ({ ...t })); const t = state.own.find(x => x.id === tr.dataset.k), on = b.dataset.v === '1';   // editing a sample day makes it the user's own list
  t[b.dataset.f] = b.dataset.f === 'fixedMode' ? (on ? 'drop' : 'live') : on; $('#sample').hidden = false; restart();
});
$('#newDay').onclick = () => { state.own = null; state.seed++; $('#sample').hidden = true; $('#fileMsg').innerHTML = ''; restart(); };
$('#sample').onclick = () => { state.own = null; $('#sample').hidden = true; $('#fileMsg').innerHTML = ''; restart(); };
$('#save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([writeTrucks(applyMix(state.base, cfg))], { type: 'text/csv' })); a.download = 'inbound_trucks.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; const { trucks, errors } = readTrucks(await f.text()); e.target.value = '';
  if (errors.length) { $('#fileMsg').innerHTML = `<div class="msg err">${esc(f.name)} was not loaded.<ul>${errors.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}${errors.length > 8 ? `<li>and ${errors.length - 8} more</li>` : ''}</ul></div>`; return; }
  state.own = trucks; $('#sample').hidden = false; $('#fileMsg').innerHTML = `<div class="msg">Running ${trucks.length} trucks from ${esc(f.name)}. Rows with a blank driverless column follow the share on the left.</div>`; restart();
});

new ResizeObserver(() => state.sim && drawGantt($('#gantt'), state.sim, state.clock)).observe($('#gantt').parentElement);
restart(); state.clock = 5.5 * 60; state.sim.advance(state.clock); renderLive();   // open just before the first shift, with the night's trailers in the yard
requestAnimationFrame(frame);
