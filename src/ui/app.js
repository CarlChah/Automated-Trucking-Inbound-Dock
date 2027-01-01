// Ties the page together: settings, the running day, the 3D view and the panels around it.
import { problems, nextMoves } from '../advisor.js';
import { DAY, DEFAULTS, EVENTS, FLEETS, FREIGHT, SECURITY, SETUPS, WEATHER, cleanConfig } from '../config.js';
import { BUSINESSES } from '../business.js';
import { defaults, packFigures, unpackFigures } from '../figures.js';
import { DemoFleet } from '../link/fleet.js';
import { resizeDay, sampleDay } from '../schedule.js';
import { average, buildDay } from '../score.js';
import { canMatch, matchSite, withTimes } from '../match.js';
import { buildDays, companyIn, guessColumns, across, typicalDay, workdays, usual } from '../data.js';
import { sampleMonth } from '../facts.js';
import { sampleCompany } from '../sites.js';
import { fitTo, setupFor } from '../size.js';
import { sampleTrial } from '../trial.js';
import { DockSim } from '../sim.js';
import { clock } from '../time.js';
import { Pace, density } from '../view/pace.js';
import { VIEWS, createScene } from '../view/scene.js';
import { CARDS, Dash, stateOf } from './dash.js';
import { dataDialog, dialog, linkDialog, matchDialog, messageDialog, shareDialog } from './dialogs.js';
import { $, button, h, icon, minutes, money, percent, put, store, toast } from './dom.js';
import { Case } from './case.js';
import { Improve } from './improve.js';
import { Setup } from './setup.js';
import { QUESTIONS } from '../answers.js';
import { PLACES } from '../traffic.js';
import { Versus } from './versus.js';
import { PAGES, welcome } from './welcome.js';
import { lookAround } from './around.js';
import { Film, plan as planFilm } from './present.js';
import { planTour, stepTour, tourSpeed } from './tour.js';
import { STEPS, mind } from '../mind.js';

const SEED = 2026,
  PREVIEW = 7.4 * 60,
  MIXED = 8.7 * 60, // both kinds of trucks stand at the doors, and the next ones are about to move
  START = 5.6 * 60,
  SPEEDS = [3, 20, 60, 300];
const framed = window.self !== window.top; // inside another page, a link to this address would not open there
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = {
  cfg: { ...DEFAULTS, ...SETUPS.lane.set }, // a mix of trucks with and without a driver, because that is what this is about
  data: null,
  mode: 'setup',
  t: PREVIEW,
  playing: true,
  speed: 20,
  selected: null,
  hover: null,
  livery: '#17a673',
  seed: SEED,
  goal: null,
  story: null, // one of the made-up businesses
};

let sim,
  day,
  ahead,
  scene = null,
  fleet = null,
  last = 0,
  drawn = 0,
  guess = null;

/* ---------- the day ---------- */
const base = (seed = state.seed) =>
  state.data ? state.data.day.trucks : sampleDay(seed, state.cfg.volume, state.cfg.pattern);
function days(n, volume) {
  // typical days for averages: sample days, or the client's own, with another number of trucks if asked
  if (!state.data)
    return Array.from({ length: n }, (_, i) => ({
      base: sampleDay(SEED + i, volume ?? state.cfg.volume, state.cfg.pattern),
      seed: SEED + i,
    }));
  const all = state.data.pick === 'typical' && n > 1 ? across(workdays(state.data.days), n) : [state.data.day];
  return Array.from({ length: n }, (_, i) => ({
    base: volume ? resizeDay(all[i % all.length].trucks, volume, SEED + i) : all[i % all.length].trucks,
    seed: SEED + i,
  }));
}

function volumes() {
  // the numbers of trucks a day to try, from a quiet site to more than twice the plan
  if (!state.data) return { from: state.cfg.volume, values: Array.from({ length: 17 }, (_, i) => 10 + i * 5) };
  const n = usual(state.data.pick === 'typical' ? workdays(state.data.days) : [state.data.day]),
    step = Math.ceil(Math.max(60, n * 2.4) / 16),
    low = ((n - 1) % step) + 1;
  return { from: n, values: Array.from({ length: 17 }, (_, i) => low + i * step) };
}

const siteKey = c =>
  [
    'layout',
    'doors',
    'autoDoors',
    'stalls',
    'pads',
    'yardTractors',
    'autoGate',
    'autoYard',
    'lifts',
    'carts',
    'vanBays',
    'sorters',
    'sortRobots',
  ]
    .map(k => c[k])
    .join() +
  (c.lastMile > 0);
let built = '';
function rebuild(t = state.t, events = []) {
  day = buildDay(base(), state.cfg, state.seed);
  sim = new DockSim(day, state.cfg, events);
  sim.advance(t);
  state.t = t;
  if (scene && built !== siteKey(state.cfg)) {
    built = siteKey(state.cfg);
    scene.build(state.cfg);
  }
  versus.reset();
  foresee();
}

// Run the same day to its end once, for the small history lines, the marks on the time bar and the end time.
function foresee() {
  const run = new DockSim(day, state.cfg, sim.events),
    history = Object.fromEntries(Object.keys(CARDS).map(k => [k, []]));
  for (let t = 0; t <= DAY; t += 30) {
    run.advance(t);
    const k = run.kpis();
    for (const [key, c] of Object.entries(CARDS)) history[key].push(t ? c.value(k, run) : null);
  }
  run.finish(1.75 * DAY);
  ahead = {
    history,
    end: Math.min(1.75 * DAY, Math.max(DAY, Math.ceil(run.t / 30) * 30)),
    arrivals: run.trucks
      .filter(u => u.tl.arrive >= 0 && u.tl.arrive < DAY)
      .map(u => [u.tl.arrive, u.driverless, u.stranger]),
    alerts: run.log.filter(e => e.kind === 'bad' && e.t >= 0).map(e => e.t),
  };
  drawMarks();
}

function jump(t) {
  t = Math.max(0, Math.min(ahead.end, t));
  if (t < state.t) {
    sim = new DockSim(day, state.cfg, sim.events);
    shown = Infinity;
  }
  sim.advance(t);
  state.t = t;
  refresh(true);
}

/* ---------- settings ---------- */
let wait = 0;
function change(set, focus) {
  if (focus && scene && VIEWS[focus]) scene.view(focus);
  if (!Object.keys(set).length) return;
  Object.assign(state.cfg, cleanConfig({ ...state.cfg, ...set }));
  store.set('cfg', state.cfg);
  history.replaceState(null, '', location.pathname + location.search);
  clearTimeout(wait);
  wait = setTimeout(() => {
    rebuild();
    expect();
    refresh(true);
    if (state.mode === 'case') worth.touch();
  }, 70);
}

// Picking a question also loads a site that suits it, unless the visitor already made one of their own.
function aim(goal) {
  state.goal = goal;
  store.set('goal', goal);
  if (goal && !state.data && !state.story && mixName() !== 'Your own set-up') {
    Object.assign(
      state.cfg,
      cleanConfig({
        ...state.cfg,
        outbound: DEFAULTS.outbound,
        ...setupFor(QUESTIONS[goal].start, state.cfg.volume),
        ...QUESTIONS[goal].set,
      }),
    );
    store.set('cfg', state.cfg);
    rebuild(PREVIEW);
  }
  if (goal) scene?.view(QUESTIONS[goal].view);
  expect();
  refresh(true);
}

function watch(x) {
  apply(x.set ?? {}, true);
  mode('live');
  if (x.events) {
    sim = new DockSim(day, state.cfg, x.events);
    foresee();
  }
  jump(Math.max(0, x.from - 20));
  toast(`Watching: ${x.name.toLowerCase()}. ${x.text}.`);
}

function apply(set, quiet) {
  Object.assign(state.cfg, cleanConfig({ ...state.cfg, ...set }));
  store.set('cfg', state.cfg);
  rebuild(state.mode === 'live' ? state.t : PREVIEW);
  expect();
  setup.draw();
  refresh(true);
  if (!quiet) toast('Changed. The day continues with the new set-up.', 'good');
}

// One of the made-up businesses, with its site, its question and its figures. null: back to a site without a story.
function tell(key) {
  const old = BUSINESSES[state.story],
    b = BUSINESSES[key],
    plain = defaults();
  state.story = b ? key : null;
  store.set('story', state.story);
  if (b) {
    worth.set({ ...b.figures }, false);
    if (['sites', 'figures'].includes(worth.tab)) worth.tab = 'plan';
    state.goal = QUESTIONS[b.ask] ? b.ask : null;
    store.set('goal', state.goal);
    state.cfg = cleanConfig(b.cfg);
    store.set('cfg', state.cfg);
    rebuild(PREVIEW);
    scene?.view('overview');
    expect();
    refresh(true);
  } else if (old) worth.set(Object.fromEntries(Object.keys(old.figures).map(k => [k, plain[k]])), false);
}

const untouched = () => Object.entries(BUSINESSES[state.story].cfg).every(([k, v]) => state.cfg[k] === v);

// Is the site one of the ready-made ones, as it is or with the people for these trucks?
const isSetup = key =>
  [SETUPS[key].set, setupFor(key, volumes().from)].some(set =>
    Object.entries(set).every(([k, v]) => state.cfg[k] === v),
  );

const mixName = () => {
  const b = BUSINESSES[state.story];
  if (b) return untouched() ? b.name : `${b.name}, changed`;
  const own = Object.keys(SETUPS).find(key => isSetup(key));
  return SETUPS[own]?.name ?? 'Your own set-up';
};

// What to expect from these settings, before the day starts.
function expect() {
  const k = average(days(4), state.cfg),
    before = guess;
  guess = k;
  const issues = problems(state.cfg, base());
  if (!issues.length && !k.finished) issues.push('More arrives than this site can unload. Add robots, crews or hours.');
  const row = (name, f, show, eps) => {
    const v = f(k),
      d = before && f(before) != null && v != null ? v - f(before) : 0;
    return h(
      'div',
      h('span', name),
      h('b', show(v)),
      Math.abs(d) > eps ? h(`i.${d < 0 ? 'down' : 'up'}`, `${d < 0 ? '▾' : '▴'} ${show(Math.abs(d))}`) : null,
    );
  };
  const b = BUSINESSES[state.story],
    ask = QUESTIONS[state.goal]?.name ?? b?.question;
  put(
    $('expect'),
    ask ? h('p.goal', ask) : null,
    h('h2', mixName()),
    h(
      'p',
      b && untouched()
        ? `Made up. ${b.problem}`
        : `${base().length} ${base().length === 1 ? 'truck' : 'trucks'} a day${state.data ? ' from your data' : `, ${FREIGHT[Object.keys(FREIGHT).find(f => FREIGHT[f].set.reefer === state.cfg.reefer && FREIGHT[f].set.floor === state.cfg.floor)]?.name.toLowerCase() ?? 'your own mix'}`}`,
    ),
    h(
      'div.nums',
      // with both kinds of trucks, how they compare is what counts
      k.av.turn != null && k.driver.turn != null
        ? [
            row('On site, with a driver', x => x.driver.turn, minutes, 1),
            row('On site, driverless', x => x.av.turn, minutes, 1),
            row('Held past free time', x => x.all.heldPct, percent, 1),
          ]
        : [
            row('Truck time on site', x => x.all.turn, minutes, 1),
            row('Held past free time', x => x.all.heldPct, percent, 1),
            state.cfg.lastMile
              ? row('From truck to van', x => x.vans.handoff, minutes, 2)
              : row('Arrival to empty', x => x.toEmpty, minutes, 2),
          ],
      row('Cost a day', x => x.cost, money, 25),
    ),
    issues.length ? h('p.warn', icon('alert', 15), issues[0]) : null,
    h(
      'div.go',
      button('Start the day', () => mode('live'), { cls: 'primary big', ico: 'play' }),
      ask ? button('Get the answer', () => mode(state.goal ? 'improve' : 'case'), { ico: 'target' }) : null,
      button(
        'Follow one load',
        () => {
          mode('live');
          startTour();
        },
        { ico: 'route', title: 'A short tour from the highway to the delivery van' },
      ),
      scene
        ? button('Watch the film', present, {
            ico: 'full',
            title: 'One load and one day, full screen. It runs by itself',
          })
        : null,
    ),
  );
}

/* ---------- steps ---------- */
const onPaper = () => state.mode === 'improve' || state.mode === 'case'; // pages without the 3D view
function mode(next) {
  if (next === state.mode) return;
  if (tour) endTour();
  const from = state.mode;
  state.mode = next;
  document.body.dataset.mode = next;
  improve.stop();
  worth.stop();
  select(null);
  $('throw').hidden = true;
  if (next !== 'live') {
    flow(false);
    both(false);
  }
  if (next === 'setup') {
    rebuild(PREVIEW);
    state.speed = 20;
    state.playing = true;
    setup.draw();
    scene?.view('overview');
    if (!still) scene?.orbit(0.25);
  }
  if (next === 'live') {
    if (from === 'setup' || state.t < 1) {
      rebuild(START);
      state.speed = 20;
    }
    state.playing = true;
    shown = sim.log.length;
    scene?.orbit(0);
    scene?.view('overview');
  }
  if (next === 'improve') {
    state.playing = false;
    improve.show(state.goal ?? 'all');
  }
  if (next === 'case') {
    state.playing = false;
    worth.show();
  }
  drawModes();
  drawPlayer();
  resize();
  refresh(true);
}

const drawModes = () =>
  put(
    $('modes'),
    ...[
      ['setup', 'Set up'],
      ['live', 'Watch it run'],
      ['improve', 'Get answers'],
      ['case', 'Make the case'],
    ].map(([k, n], i) =>
      h(
        'button',
        { type: 'button', 'aria-current': state.mode === k ? 'step' : null, onclick: () => mode(k) },
        h('i', String(i + 1)),
        h('span', n),
      ),
    ),
  );
function drawTools() {
  put(
    $('tools'),
    button('Show me around', around, {
      ico: 'help',
      cls: store.get('around') ? '' : 'new',
      title: 'A walkthrough of how to use this',
    }),
    button('Your data', openData, { ico: 'upload', title: 'Use your own receiving data' }),
    button('Fleet link', linkDialog, { ico: 'shield', title: 'How trucks connect' }),
    button('Share', share, { ico: 'share', title: 'Send this set-up to someone' }),
  );
}

// The traffic map: color on the ground, and what it adds up to.
let heatOn = null,
  bothOn = null,
  flowText = '';
function flow(on) {
  if (!scene) return;
  scene.traffic(on, sim);
  if (versus.on) versus.scene.traffic(on, versus.sim);
  heatOn?.setAttribute('aria-pressed', String(on));
  $('flow').hidden = !on;
  flowText = '';
  if (on) {
    if (state.mode !== 'live') mode('live');
    draw(0);
    drawFlow();
  }
}

function drawFlow() {
  const f = scene?.flow;
  if (!f) return;
  const people = f.stops.reduce((a, s) => a + s.min, 0),
    wait = f.waits.reduce((a, s) => a + s.min, 0),
    [place, min] = f.busiest,
    share = Math.min(100, (min / Math.max(30, state.t)) * 100),
    text = [f.moves, f.stops.length, people, wait, place, share].join();
  if (text === flowText) return;
  flowText = text;
  put(
    $('flow'),
    h('h3', 'Traffic since midnight'),
    h(
      'dl',
      h('dt', 'Drives on the site'),
      h('dd', String(f.moves)),
      h('dt', h('i.red'), 'Stops for people'),
      h('dd', `${f.stops.length}, ${minutes(people)}`),
      h('dt', h('i.amber'), 'Waits for a clear path'),
      h('dd', `${f.waits.length}, ${minutes(wait)}`),
    ),
    h(
      'p',
      min > 1 ? `Busiest: ${PLACES[place]}, in use about ${Math.round(share)}% of the time.` : 'Nothing has moved yet.',
    ),
    h('div.ramp', h('span', 'Quiet'), h('i'), h('span', 'Busy')),
  );
}

// Two sites side by side, on the same clock.
const versus = new Versus({
  stage: $('stage'),
  scene: () => scene,
  day: () => ({ base: base(), cfg: state.cfg, seed: state.seed, livery: state.livery }),
  numbers: () => sim.kpis(),
  name: () => mixName(),
  resize: () => resize(),
  draw: () => draw(0),
});

function both(on) {
  if (!scene || (!on && !versus.on)) return;
  if (on) {
    if (state.mode !== 'live') mode('live');
    if (tour) endTour();
    versus.open(mixName() === SETUPS.today.name ? 'hub' : 'today');
    if (scene.flow) versus.scene.traffic(true, versus.sim);
  } else {
    versus.scene.traffic(false);
    versus.close();
    resize();
  }
  bothOn?.setAttribute('aria-pressed', String(on));
}

// What this is for, as the first thing anybody sees.
let hello = null;
// leave: what the button out of here says
function greet(leave) {
  if (hello || walk || tour || film) return;
  const stage = state.mode === 'setup'; // a day that runs goes on behind it
  if (stage) {
    opening = 0;
    scene?.orbit(0);
    jump(MIXED);
  }
  hello = welcome({
    leave,
    seen: !!store.get('around'),
    around,
    ask: key => {
      if (key === 'case') return mode('case');
      if (QUESTIONS[key]) {
        aim(key);
        setup.draw();
      }
      mode('improve');
      if (improve.tab !== key) improve.show(key);
    },
    done: () => {
      hello = null;
      resize();
      if (!stage) return;
      scene?.view('overview', still, 2600);
      if (!still) scene?.orbit(0.25);
    },
  });
  resize();
  if (stage) scene?.look([196, 30, 150], [120, 62, 286], 0);
}

let walk = null;
function around() {
  if (walk || tour) return;
  walk = lookAround({
    mode,
    step: s => setup.go(s),
    look: view => scene?.view(view),
    done: () => {
      walk = null;
      select(null);
      store.set('around', 1);
      document.querySelector('#tools .new')?.classList.remove('new');
      mode('setup');
      setup.go('ask');
    },
    at: t => jump(t),
    questions: () => greet('Go to the set-up'),
    site: () => app.site(),
    pick: () => {
      const on = u => !['scheduled', 'planned', 'approach', 'gone'].includes(u.st),
        u =
          sim.trucks.find(u => on(u) && u.driverless && u.move) ??
          sim.trucks.find(u => on(u) && u.driverless) ??
          sim.trucks.find(on);
      if (u) select(u.key);
      else if (sim.tractors[0]) select(sim.tractors[0].id);
    },
  });
}

// The site as it was before it was sized for a file, as long as nobody has changed it since.
function ownSite() {
  const { before, basis } = state.data ?? {};
  return before && JSON.stringify(basis) === JSON.stringify(state.cfg) ? before : state.cfg;
}
function openData() {
  dataDialog({
    data: state.data,
    sample: () => [
      { date: '2026-11-16', trucks: withTimes(buildDay(sampleDay(1, 20), state.cfg, 1), state.cfg) },
      { date: '2026-11-17', trucks: withTimes(buildDay(sampleDay(2, 26), state.cfg, 2), state.cfg) },
    ],
    cfg: () => state.cfg,
    fit: list => fitTo(ownSite(), usual(workdays(list))),
    use: d => {
      tell(null);
      const before = ownSite(),
        fits = !d.compare && fitTo(before, usual(workdays(d.days)));
      state.cfg = fits ? cleanConfig({ ...before, ...fits.set }) : { ...before };
      state.data = { ...d, basis: { ...state.cfg }, ...(fits ? { before } : {}) };
      if (d.compare) {
        toast(`Your data is loaded: ${d.sites.length} sites.`, 'good');
        worth.tab = 'sites';
        if (state.mode === 'case') worth.show();
        else mode('case');
        return;
      }
      const n = d.days.reduce((a, x) => a + x.trucks.length, 0);
      toast(
        `Your data is loaded: ${n.toLocaleString('en-US')} trucks${d.days.length > 1 ? ` on ${d.days.length} days` : ''}.`,
        'good',
      );
      if (worth.tab === 'sites') worth.tab = 'plan';
      reload();
      if (!canMatch(d.days) || (state.mode === 'case' && worth.tab === 'trial')) return;
      if (state.mode === 'case') openMatch();
      else app.answer('facts');
    },
    clear: () => {
      state.cfg = { ...ownSite() };
      state.data = null;
      reload();
    },
  });
}

// One site out of several, with the whole tool on it. r: what the ranking found.
function openSite({ name, cfg, match }, list) {
  state.data = { ...state.data, site: name, days: list, day: typicalDay(list), pick: 'typical', match };
  worth.set({ start: 'mine' }, false);
  apply(cfg, true);
  worth.show('plan');
  toast(`This is ${name}. "Which site first?" takes you back to all of them.`, 'good');
}

// A made-up file, as if it was uploaded.
function useSample(table) {
  const map = guessColumns(table.headers, table.rows),
    days = buildDays(table, map).days;
  tell(null);
  state.data = {
    ...{ table, map, name: table.name, madeUp: true },
    ...{ days, day: typicalDay(days), pick: 'typical', basis: { ...state.cfg } },
  };
}

// The site as it is today, found from the times in the client's file.
function openMatch() {
  let last = performance.now();
  matchDialog({
    find: onStep =>
      matchSite(workdays(state.data.days), state.cfg, {
        onStep,
        pause: async () => {
          if (performance.now() - last < 28) return;
          await new Promise(r => setTimeout(r));
          last = performance.now();
        },
      }),
    use: (m, next) => {
      const { site, ...rest } = m;
      state.data.match = rest;
      worth.set({ start: 'mine' }, false);
      apply(site, true);
      if (next) mode(next);
      else {
        if (state.mode === 'improve') improve.show();
        toast('This is your site today. Change it, or watch it run.', 'good');
      }
    },
  });
}
// How well the model fits the file, as long as nothing it found was changed.
const matched = () => {
  const m = state.data?.match;
  return m?.found && Object.entries(m.found).every(([k, v]) => state.cfg[k] === v) ? m : null;
};

function picture() {
  // the site at noon, for the report
  if (!scene) return null;
  const noon = new DockSim(day, state.cfg);
  noon.advance(12 * 60);
  scene.view('overview', true);
  scene.resize(1280, 640, 1);
  scene.render(noon, 12 * 60, { dt: 0 });
  const url = $('scene').toDataURL('image/jpeg', 0.86);
  resize();
  return url;
}

function reload() {
  rebuild(state.mode === 'live' ? START : PREVIEW);
  expect();
  setup.draw();
  if (state.mode === 'improve') improve.show();
  if (state.mode === 'case') worth.show();
  refresh(true);
}

function share() {
  const parts = Object.entries(state.cfg).filter(([k, v]) => v !== DEFAULTS[k]),
    code = String(new URLSearchParams(state.mode === 'case' ? [...parts, ['case', packFigures(worth.f)]] : parts)),
    url = framed ? null : `${location.href.split('#')[0]}#${code}`;
  if (url) history.replaceState(null, '', url);
  shareDialog({
    code: code || 'share=0',
    url,
    figures: state.mode === 'case',
    open: text => {
      const found = Object.fromEntries(new URLSearchParams(text.trim().replace(/^.*#/, '')));
      if (!Object.keys(found).some(k => k in DEFAULTS || k === 'case')) return false;
      tell(null);
      state.cfg = cleanConfig(found);
      store.set('cfg', state.cfg);
      history.replaceState(null, '', location.pathname + location.search);
      if (found.case) worth.load(unpackFigures(found.case));
      if (found.case && state.mode !== 'case') {
        reload();
        mode('case');
      } else reload();
      return true;
    },
  });
}

/* ---------- playback ---------- */
function drawPlayer() {
  const play = button(
    '',
    () => {
      if (state.t >= ahead.end) jump(START);
      state.playing = !state.playing;
      drawPlayer();
    },
    { ico: state.playing ? 'pause' : 'play', title: state.playing ? 'Pause' : 'Play', cls: 'round' },
  );
  const track = h('input', {
    type: 'range',
    id: 'track',
    min: 0,
    max: ahead.end,
    step: 1,
    value: Math.round(state.t),
    'aria-label': 'Time of day',
    oninput: e => jump(+e.target.value),
  });
  put(
    $('player'),
    play,
    button(
      '',
      () => {
        const n = sim.trucks
          .filter(u => ['scheduled', 'planned', 'approach'].includes(u.st) && u.arrive > state.t + 2)
          .sort((a, b) => a.arrive - b.arrive)[0];
        if (n) {
          jump(n.arrive - 1);
          state.playing = true;
          scene?.view('gate');
          drawPlayer();
        }
      },
      { ico: 'next', title: 'Skip to the next arrival', cls: 'round' },
    ),
    h('div.bar', h('div', { id: 'marks' }), track),
    h(
      'div.speeds',
      { role: 'group', 'aria-label': 'Speed' },
      SPEEDS.map(v =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(state.speed === v),
            onclick: () => {
              state.speed = v;
              state.playing = true;
              drawPlayer();
            },
          },
          `${v}×`,
        ),
      ),
    ),
    button('Follow a load', startTour, {
      ico: 'route',
      title: 'A short tour from the highway to the delivery van',
      cls: 'tour-go',
    }),
    button(
      'Test it',
      () => {
        const x = $('throw');
        x.hidden = !x.hidden;
      },
      { ico: 'bolt', title: 'Throw a problem at the site' },
    ),
  );
  drawMarks();
}

function drawMarks() {
  const box = $('marks');
  if (!box) return;
  const end = ahead.end,
    x = m => `${(m / end) * 100}%`,
    night = [
      [0, 360],
      [1200, 1800],
      [2640, 3240],
    ]
      .map(([a, b]) => [a, Math.min(b, end)])
      .filter(([a, b]) => b > a);
  put(
    box,
    ...night.map(([a, b]) => h('i.night', { style: { left: x(a), width: x(b - a) } })),
    ...ahead.arrivals.map(([t, av, bad]) => h(`i.${bad ? 'bad' : av ? 'av' : 'driver'}`, { style: { left: x(t) } })),
    ...sim.events.map(e => h('i.event', { style: { left: x(e.t) } })),
    ...Array.from({ length: Math.floor(end / 360) + 1 }, (_, i) =>
      h('span', { style: { left: x(i * 360) } }, i === 4 ? '24:00' : clock(i * 360)),
    ),
  );
  $('track').max = end;
}
$('throw').append(
  h('h3', 'What if…'),
  ...Object.entries(EVENTS).map(([k, e]) =>
    h(
      'button',
      {
        type: 'button',
        onclick: () => {
          sim.inject(k);
          foresee();
          $('throw').hidden = true;
          if (k === 'fake' || k === 'seal' || k === 'rush' || k === 'link') scene?.view('gate');
          if (k === 'fake' || k === 'seal') {
            dash.tab = 'security';
            dash.drawTabs();
          }
          state.playing = true;
          drawPlayer();
          refresh(true);
        },
      },
      h('b', e.name),
      h('small', e.text),
    ),
  ),
);

/* ---------- one truck ---------- */
const unitOf = key =>
  sim.lastMile.vans.find(v => v.key === key && v.st !== 'gone') ??
  sim.trucks.find(u => u.key === key) ??
  sim.tractors.find(T => T.id === key) ??
  [...sim.stalls, ...sim.doors]
    .map(p => p.unit)
    .concat(sim.tractors.map(T => T.towing))
    .find(u => u?.trailer && `${u.key}|t` === key);
const FEET = 1.5; // one unit of the site plan
function select(key) {
  if (key !== state.selected) camera(null);
  state.selected = key;
  drawTruck();
}

// The camera that stays with a vehicle. Riding along runs close to real speed, and the old speed comes back afterwards.
let before = null;
function camera(way) {
  const now = scene?.riding,
    close = !!way && way !== 'follow';
  if (!scene || way === now) return;
  scene.orbit(0);
  scene.follow(way ? state.selected : null, way ?? undefined);
  if (close && before == null) {
    before = state.speed;
    state.speed = SPEEDS[0];
    drawPlayer();
  }
  if (!close && before != null) {
    state.speed = before;
    before = null;
    drawPlayer();
  }
  document.body.classList.toggle('sensing', way === 'sensors');
  if (state.selected) drawTruck();
}

const selfDriving = u =>
  u.van ? state.cfg.fleet === 'auto' : u.home ? state.cfg.autoYard : u.driverless && !u.trailer;
function drawRide() {
  // speed, gear and distance to go, and a name on everything the scanner tracks
  const way = scene?.riding,
    u = way && way !== 'follow' && state.mode === 'live' && unitOf(state.selected),
    tags = $('tracks');
  const sees = way === 'sensors' || way === 'camera';
  $('ride').hidden = !u;
  drawMind(u);
  if (!u || !sees) {
    if (tags.childElementCount) put(tags);
  }
  if (!u) return;
  const road = u.st === 'approach',
    at = t => scene.pose(sim, u, t),
    t = state.t,
    a = at(t),
    b = at(t + 0.01),
    p = a.cab ?? a,
    q = b.cab ?? b,
    run = ((q.x - p.x) * Math.cos(p.h) + (q.y - p.y) * Math.sin(p.h)) / 0.01,
    mph = (Math.abs(run) * FEET * 60) / 5280,
    togo = u.move
      ? u.move.route
          .ahead(t - u.move.t0)
          .reduce((s, x, i, all) => s + (i ? Math.hypot(x.x - all[i - 1].x, x.y - all[i - 1].y) : 0), 0) * FEET
      : 0;
  const near = sees ? scene.near().length : 0;
  put(
    $('ride'),
    h('div.speedo', h('b', mph < 0.3 ? '0' : mph.toFixed(mph < 10 ? 1 : 0)), h('span', 'mph')),
    h(
      'div.gear',
      ['P', 'R', 'D'].map(g => h(`i${g === (mph < 0.3 ? 'P' : run < 0 ? 'R' : 'D') ? '.on' : ''}`, g)),
    ),
    h(
      'div.what',
      h('b', stateOf(u)),
      h('span', road || a.fast ? 'On the highway' : togo > 5 ? `${Math.round(togo)} ft to go` : 'Standing still'),
    ),
    sees
      ? h(
          'div.what',
          h('b', `Tracking ${near}`),
          h(
            'span',
            way === 'sensors' ? 'Laser scan of the scene around it' : scene.rear ? 'Rear camera' : 'Front camera',
          ),
        )
      : null,
  );
  if (sees) {
    const placed = [];
    put(
      tags,
      ...scene
        .tracks()
        .filter(o => !placed.some(p => Math.abs(p.sx - o.sx) < 96 && Math.abs(p.sy - o.sy) < 24) && placed.push(o))
        .map(o =>
          h(
            'span',
            {
              style: {
                transform: `translate(${o.sx.toFixed(1)}px,${o.sy.toFixed(1)}px) translate(-50%,-100%)`,
                '--c': o.color,
              },
            },
            o.name,
            h('i', `${Math.round(o.far * FEET)} ft`),
          ),
        ),
    );
  }
}

// What a self-driving vehicle is doing, why, and what it is watching for.
let thought = '';
function drawMind(u) {
  const box = $('mind');
  if (!u || !selfDriving(u) || document.body.dataset.mode !== 'live') {
    box.hidden = true;
    thought = '';
    return;
  }
  const m = mind(
      sim,
      u,
      state.t,
      scene.near().map(o => ({ name: o.name, far: o.far * FEET, person: o.name === 'Person' })),
    ),
    key = JSON.stringify(m);
  box.hidden = false;
  if (key === thought) return;
  const fresh = !thought || JSON.parse(thought).doing !== m.doing;
  thought = key;
  put(
    box,
    h(
      'div.stage',
      STEPS.map((name, i) => h(`i${i < m.step ? '.done' : i === m.step ? '.on' : ''}`, { title: name })),
    ),
    h('small', `${STEPS[m.step]} · step ${m.step + 1} of ${STEPS.length}`),
    h('h3', { style: fresh ? { animation: 'tick .35s both' } : {} }, m.doing),
    h('p', h('b', 'Why: '), m.why),
    h('h4', 'Watching for'),
    h(
      'ul',
      m.watch.map(w => h(`li.${w.state}`, h('b', w.what), h('span', w.text))),
    ),
  );
}

function drawTruck() {
  const box = $('truck-info'),
    u = state.selected && unitOf(state.selected);
  $('truck').hidden = !u;
  if (!u) {
    if (state.selected) camera(null);
    state.selected = null;
    return;
  }
  const way = scene?.following === state.selected ? scene?.riding : null,
    follow = h(
      'div.speeds.cams',
      { role: 'group', 'aria-label': 'Camera' },
      [
        ['follow', 'Follow'],
        ['ride', 'Ride along'],
        ...(selfDriving(u)
          ? [
              ['camera', 'Its camera'],
              ['sensors', 'Its laser'],
            ]
          : []),
      ].map(([k, n]) =>
        h(
          'button',
          { type: 'button', 'aria-pressed': String(way === k), onclick: () => camera(way === k ? null : k) },
          n,
        ),
      ),
    ),
    security = u.driverless && !u.trailer && !u.home && u.tl.arrive != null,
    acts = `${state.selected}|${way}|${security}`,
    close = button('', () => select(null), { ico: 'close', cls: 'ghost small', title: 'Close' });
  if ($('truck-acts').dataset.for !== acts) {
    // the buttons stay in place while the text above them changes, so a click is never lost
    $('truck-acts').dataset.for = acts;
    put(
      $('truck-acts'),
      follow,
      security
        ? button('See its signed message', () => verify(u).then(r => messageDialog(u, r)), {
            ico: 'shield',
            cls: 'small',
          })
        : null,
    );
  }
  if (u.home) {
    put(
      box,
      h('header', h('b', `Yard tractor ${u.id.slice(1)}`), close),
      h('p', stateOf(u)),
      h('dl', h('dt', 'Moves so far'), h('dd', String(u.jobs.filter(j => j[0] >= 0).length))),
    );
    return;
  }
  if (u.van) {
    put(
      box,
      h(
        'header',
        h('b', `Van ${u.id}`),
        h(`span.tag${state.cfg.fleet === 'auto' ? '.av' : '.driver'}`, FLEETS[state.cfg.fleet].name.replace(/s$/, '')),
        close,
      ),
      h('p', stateOf(u)),
      h(
        'dl',
        h('dt', 'Leaves at'),
        h('dd', clock(u.due)),
        u.load
          ? [
              h('dt', 'Load'),
              h('dd', `${Math.round(u.load * 40)} parcels`),
              h('dt', 'Oldest freight'),
              h('dd', `in since ${clock(Math.min(...u.freight.map(f => f.arrive)))}`),
            ]
          : null,
      ),
      u.st === 'loading'
        ? h(
            'div.meter',
            h('div', h('span', 'Loaded'), h('b', percent(Math.min(100, ((state.t - u.tl.start) / u.tl.need) * 100)))),
            h('i', h('em', { style: { width: `${Math.min(100, ((state.t - u.tl.start) / u.tl.need) * 100)}%` } })),
          )
        : null,
    );
    return;
  }
  const tl = u.tl,
    stay = tl.arrive != null ? (tl.out ?? state.t) - tl.arrive : null,
    free = sim.freeFor(u),
    kind = { dry: 'Dry pallets', reefer: 'Refrigerated', floor: 'Loose cases' }[u.type];
  put(
    box,
    h(
      'header',
      h('b', u.id),
      h(
        `span.tag${u.driverless ? '.av' : '.driver'}`,
        u.trailer ? 'Trailer' : u.driverless ? 'Driverless' : 'With a driver',
      ),
      close,
    ),
    h('p', stateOf(u)),
    h(
      'dl',
      h('dt', 'Carrier'),
      h('dd', u.carrier),
      u.stranger
        ? null
        : [
            h('dt', 'Load'),
            h('dd', `${u.pallets} pallets, ${kind.toLowerCase()}`),
            u.full || u.st === 'loading' ? [h('dt', 'Going out'), h('dd', `${state.cfg.outPallets} pallets`)] : null,
          ],
      h('dt', 'Slot'),
      h('dd', `${clock(u.appt)}${u.paced ? `, moved ${Math.round(u.paced)} min` : ''}`),
      h('dt', tl.arrive != null ? 'Arrived' : 'Due'),
      h('dd', clock(tl.arrive ?? u.arrive ?? u.appt)),
    ),
    stay != null && !u.trailer && !u.stranger
      ? h(
          'div.meter',
          h('div', h('span', 'Time on site'), h('b', minutes(stay))),
          h(
            'i',
            h('em', {
              class: stay > free ? 'bad' : stay > free * 0.75 ? 'warn' : '',
              style: { width: `${Math.min(100, (stay / free) * 100)}%` },
            }),
          ),
          h(
            'small',
            stay > free
              ? `${Math.round(stay - free)} min past free time`
              : `${Math.round(free - stay)} min of free time left`,
          ),
        )
      : null,
  );
}

const verify = async u => {
  fleet ??= DemoFleet.create();
  return (await fleet).check(u);
};

const checked = () => {
  const pick = state.selected && sim.trucks.find(u => u.key === state.selected);
  return pick?.driverless && pick.tl.arrive != null
    ? pick
    : sim.trucks
        .filter(
          u =>
            (u.driverless && u.tl.arrive >= 0 && ['gate', 'toBay', 'review', 'flagged'].includes(u.st)) ||
            (u.driverless && u.tl.gate >= 0 && (u.scored || u.stranger)),
        )
        .sort((a, b) => b.tl.arrive - a.tl.arrive)[0];
};

/* ---------- follow one load ---------- */
let tour = null;
function startTour() {
  both(false);
  const next = scene && planTour(() => new DockSim(day, state.cfg, sim.events), state.t);
  if (!next) {
    toast('No truck makes the whole trip on this day.', 'bad');
    return;
  }
  select(null);
  tour = next;
  $('throw').hidden = true;
  document.body.classList.add('touring');
  aside();
  showStep(0);
}

// keeps the subject clear of the tour's panel
const aside = () => {
  if (tour) innerWidth > 760 ? scene.shift(0.13, 0) : scene.shift(0, 0.16);
  else scene?.shift(0, 0);
};
function endTour() {
  tour = null;
  aside();
  document.body.classList.remove('touring');
  scene?.follow(null);
  state.selected = null;
  state.speed = 20;
  state.playing = true;
  scene?.view('overview');
  shown = sim.log.length;
  drawPlayer();
  resize();
  refresh(true);
}

function showStep(i) {
  if (i >= tour.steps.length) {
    endTour();
    toast('That was one load. Click any truck or van to follow it yourself.', 'good');
    return;
  }
  const s = tour.steps[(tour.i = Math.max(0, i))];
  tour.hold = 0;
  jump(s.t0);
  state.playing = true;
  state.speed = tourSpeed(s);
  const c = s.cam,
    ride = c.ride ?? c.sensors;
  state.selected = ride ?? c.near ?? null;
  scene.render(sim, state.t, {});
  if (ride) scene.follow(ride, c.sensors ? 'sensors' : 'ride');
  else if (c.near) {
    scene.follow(null);
    scene.follow(c.near);
  } else if (c.close) {
    // from above the lane to the next stall, so the truck that stands there is not in the way
    const p = scene.spot(c.close)?.cab,
      at = (along, side, up) => [
        p.x + Math.cos(p.h) * along - Math.sin(p.h) * side,
        up,
        p.y + Math.sin(p.h) * along + Math.cos(p.h) * side,
      ];
    if (p) scene.look(at(2.2, 0.6, 3.2), at(7.5, 11, 12.5));
  } else if (c.view) scene.view(c.view);
  else if (c.door)
    scene.look(
      [c.door.x - c.door.nx * 6, 2, c.door.y - c.door.ny * 6],
      [c.door.x + c.door.nx * 66 + c.door.ny * 34, 44, c.door.y + c.door.ny * 66 + c.door.nx * 34],
    );
  else if (c.sort) scene.look([c.sort, 1, 36], [c.sort + 24, 30, 76]);
  else if (c.bay) scene.look([c.bay + 4, 2, 2], [c.bay + 44, 22, -66]);
  drawTour();
}

function drawTour() {
  const s = tour.steps[tour.i],
    last = tour.i === tour.steps.length - 1;
  put(
    $('tour'),
    h(
      'div.dots',
      tour.steps.map((x, k) =>
        h(`button${k < tour.i ? '.done' : ''}`, {
          type: 'button',
          'aria-label': x.title,
          title: x.title,
          'aria-current': k === tour.i ? 'step' : null,
          onclick: () => showStep(k),
        }),
      ),
    ),
    h('h2', s.title),
    h('p', s.text),
    s.checks
      ? h(
          'ul.ticks',
          s.checks.map((name, k) => h('li', { style: { '--d': `${0.8 + k * 0.7}s` } }, icon('check', 14), name)),
        )
      : null,
    h(
      'div.row',
      button('Back', () => showStep(tour.i - 1), { cls: 'small', disabled: !tour.i }),
      button(last ? 'Finish' : 'Next', () => showStep(tour.i + 1), { cls: 'small primary' }),
      h('span.since', { id: 'since' }),
      button('Leave the tour', endTour, { cls: 'small ghost' }),
    ),
  );
}

/* ---------- the site as a film ---------- */
let film = null;
function present() {
  if (!scene || film) return;
  if (walk) walk.end();
  const from = state.mode;
  mode('live');
  if (tour) endTour();
  both(false);
  flow(false);
  select(null);
  $('throw').hidden = true;
  sim = new DockSim(day, state.cfg);
  foresee();
  const shots = planFilm({
    tour: planTour(() => new DockSim(day, state.cfg), 0),
    name: mixName(),
    trucks: base().length,
    spot: key => scene.spot(key),
    from: START,
    end: ahead.end,
  });
  scene.orbit(0);
  film = new Film(
    {
      stage: $('stage'),
      jump: t => {
        jump(t);
        scene.render(sim, state.t, { dt: 0 }); // so that the next camera knows where everything is
      },
      film: make => scene.film(make),
      laser: key => scene.follow(key, 'sensors'),
      traffic: on => scene.traffic(on, sim),
      numbers: finals,
      done: () => {
        film = null;
        scene.traffic(false);
        state.speed = 20;
        state.playing = true;
        if (from !== 'live') mode(from === 'improve' ? 'live' : from);
        rebuild(state.mode === 'live' ? START : PREVIEW);
        scene.view('overview');
        drawPlayer();
        resize();
        refresh(true);
      },
    },
    shots,
  );
}

// the numbers a film ends on
function finals() {
  const k = sim.kpis(),
    one = (value, name) => h('div', h('b', value), h('span', name));
  return h(
    'div.finals',
    one(String(k.unloaded), k.unloaded === 1 ? 'truck unloaded' : 'trucks unloaded'),
    one(minutes(k.all.turn), 'on site for each truck'),
    one(percent(k.all.heldPct), 'held past the free time'),
    state.cfg.lastMile ? one(String(k.vans.out), 'vans sent out') : null,
    one(`${Math.round(k.laborHours)} h`, 'of staff time'),
    one(money(k.cost), 'cost, with your inputs'),
  );
}

/* ---------- advice ---------- */
let advised = { key: '' };
const fixKey = () => JSON.stringify(state.cfg) + (state.data?.name ?? '') + (state.data?.pick ?? '');
function advice() {
  if (advised.key !== fixKey()) {
    const r = nextMoves(days(5), state.cfg);
    advised = { key: fixKey(), ...r, met: r.now.miss < 0.002 };
  }
  return advised;
}

/* ---------- drawing ---------- */
const app = {
  select,
  apply,
  mode,
  advice,
  fixKey,
  verify,
  checked,
  days,
  volumes,
  refresh: f => refresh(f),
  step: s => setup.go(s),
  look: v => scene?.view(v),
  say: toast,
  dial: key => setup.dial(key),
  traffic: () => {
    mode('live');
    jump(18 * 60);
    flow(true);
    scene?.view('yard');
  },
  watch,
  answer: tab => {
    mode('improve');
    improve.show(tab);
  },
  config: () => ({ ...state.cfg }),
  name: () => mixName(),
  // the trucks in one line: how many come, and how many of them have no driver
  about: () => {
    const n = volumes().from;
    return `${n}${state.data ? '' : ' sample'} ${n === 1 ? 'truck' : 'trucks'} a day, ${state.cfg.share}% driverless`;
  },
  site: () => {
    mode('setup');
    setup.go('start');
  },
  source: () =>
    state.data
      ? `${state.data.name}|${state.data.site ?? ''}|${state.data.day.date}|${state.data.pick}|${state.data.day.trucks.length}`
      : '',
  picture,
  matched,
  madeUp: () => !!state.data?.madeUp,
  story: () => BUSINESSES[state.story] ?? null,
  openData,
  // several sites in one file, or null
  company: () => (state.data?.sites?.length > 1 ? state.data : null),
  // every day there is, with its date: the client's, or the sample days
  calendar: () => (state.data ? workdays(state.data.days) : null) ?? days(4).map(d => ({ date: null, trucks: d.base })),
  // the client's own working days, or null
  ownDays: () => (state.data && !state.data.madeUp ? workdays(state.data.days) : null),
  // the same, with the quiet days, to plan one of them
  agenda: () => state.data?.days ?? days(4).map(d => ({ date: null, trucks: d.base })),
  daysOf: site => {
    const day = typicalDay(site.days);
    return {
      from: usual(workdays(site.days)),
      days: (n, volume) => [{ base: resizeDay(day.trucks, volume, SEED), seed: SEED }],
    };
  },
  openSite,
  openCompany: () => {
    const table = sampleCompany(state.cfg),
      map = guessColumns(table.headers, table.rows);
    state.data = { ...companyIn(table, map), table, map, name: table.name, madeUp: true, basis: { ...state.cfg } };
    tell(null);
    worth.show('sites');
  },
  // the days in the file with the times trucks came and left, or null
  dated: () => (state.data && canMatch(state.data.days) ? state.data.days : null),
  openTrial: () => {
    useSample(sampleTrial(state.cfg));
    worth.tab = 'trial';
    reload();
  },
  openFacts: () => {
    useSample(sampleMonth(state.cfg));
    reload();
  },
  openMatch,
  openLink: linkDialog,
  checksInUse: () => SECURITY[state.cfg.security].checks,
  message: u => verify(u).then(r => messageDialog(u, r)),
};

const dash = new Dash({ app, store }),
  improve = new Improve({ app, store }),
  worth = new Case({ app, store, targets: () => improve.targets });
const setup = new Setup({
  cfg: () => state.cfg,
  change,
  hasData: () => state.data?.name ?? null,
  openData,
  // null when the file does not say when trucks left
  match: () => (state.data && canMatch(state.data.days) ? { on: !!matched(), open: openMatch } : null),
  livery: {
    get value() {
      return state.livery;
    },
    set(c) {
      state.livery = c;
      store.set('livery', c);
      scene?.colors({ av: c });
    },
  },
  worth: () => mode('case'),
  // the ready-made sites, with the people for the trucks there are
  made: {
    is: isSetup,
    of: key => setupFor(key, state.data ? volumes().from : state.story ? DEFAULTS.volume : state.cfg.volume),
  },
  story: {
    get value() {
      return state.story;
    },
    set: tell,
  },
  goal: {
    get value() {
      return state.goal;
    },
    set: aim,
  },
});

let shown = 0;
function feed() {
  // new alerts slide in over the dock and leave again
  const fresh = Math.max(0, sim.log.length - shown);
  if (shown > sim.log.length || fresh > 12) {
    shown = sim.log.length;
    return;
  }
  for (const e of sim.log.slice(0, fresh).reverse())
    if (e.kind === 'bad' || e.kind === 'warn' || (e.kind === 'av' && /eases off/.test(e.text))) {
      const el = h(`div.${e.kind}`, h('time', clock(e.t)), h('span', e.text));
      $('feed').append(el);
      setTimeout(() => el.remove(), 9000);
      while ($('feed').children.length > 4) $('feed').firstChild.remove();
    }
  shown = sim.log.length;
}

function refresh(force) {
  const now = performance.now();
  if (!force && now - drawn < 220) return;
  drawn = now;
  if (onPaper()) return;
  const k = sim.kpis(),
    t = state.t,
    wx = sim.weather(t);
  const kind = wx ? Object.values(WEATHER).find(w => w === wx) : WEATHER.clear,
    night = t % DAY < 6 * 60 || t % DAY > 20 * 60;
  put(
    $('time'),
    h('b', clock(t)),
    h(
      'span',
      icon(wx ? Object.keys(WEATHER).find(x => WEATHER[x] === wx) : night ? 'moon' : 'sun', 16),
      state.mode === 'setup' ? 'Live preview' : t >= DAY ? 'Next day' : kind.name,
    ),
  );
  if (state.mode !== 'live') return;
  drawFlow();
  dash.drawCards(k, sim, ahead.history, t);
  dash.drawPanel(k, sim, t);
  feed();
  drawTruck();
  const track = $('track');
  if (track && document.activeElement !== track) track.value = Math.round(t);
  if (track) track.style.setProperty('--p', `${(t / ahead.end) * 100}%`);
}

const draw = dt => {
  const wx = sim.weather(),
    o = { dt, speed: state.playing ? state.speed : 20, sky: wx && Object.keys(WEATHER).find(k => WEATHER[k] === wx) };
  scene.render(sim, state.t, {
    ...o,
    selected: scene.riding === 'ride' || scene.riding === 'sensors' ? null : state.selected,
    hover: state.hover,
  });
  versus.draw(state.t, o);
};

// How much detail the 3D view shows: [name, level, what to say]. Without a level it follows the speed of this computer.
const DETAIL = [
  ['auto', null, 'Automatic detail: full, unless this computer is too slow for it.'],
  ['full', 0, 'Full detail, always.'],
  ['light', 4, 'Light detail: the smoothest picture, a little less sharp.'],
];
let detail = Math.max(
  0,
  DETAIL.findIndex(([name]) => name === store.get('detail')),
);
const pace = new Pace(() => {
  // one whole picture, from start to finish
  scene.finish();
  const from = performance.now();
  draw(0);
  scene.finish();
  return performance.now() - from;
});
pace.hold(DETAIL[detail][1]);
// The page opens on the gate and rises to the whole site, once the first pictures are drawn.
let opening = 0;
function open() {
  if (--opening || state.mode !== 'setup' || walk || film || scene.riding) return;
  scene.view('overview', false, 5200);
}
let pictures = 0; // since the page opened
function loop(now) {
  requestAnimationFrame(loop);
  if (!pace.due()) return;
  const took = now - last,
    dt = Math.min(0.1, took / 1000 || 0.016);
  last = now;
  if (onPaper() || document.hidden) {
    pace.restart();
    return;
  }
  if (state.playing) {
    let t = film ? film.step(state.t, dt) : tour ? stepTour(tour, state.t, dt) : state.t + (dt * state.speed) / 60;
    if (film) state.speed = film.speed;
    if (t == null) {
      showStep(tour.i + 1);
      t = state.t;
    }
    if (state.mode === 'setup' && t > 20 * 60) {
      rebuild(PREVIEW);
      t = PREVIEW;
    }
    if (t >= ahead.end && !film) {
      t = ahead.end;
      state.playing = false;
      drawPlayer();
      const k = sim.kpis();
      toast(
        k.finished
          ? `The day is done: ${k.unloaded} trucks unloaded, ${minutes(k.all.turn)} on site on average.`
          : 'The day is over, and the site never caught up.',
        k.finished ? 'good' : 'bad',
      );
    }
    sim.advance(t);
    state.t = t;
  }
  if (scene) {
    draw(dt);
    const close = scene.riding === 'ride' || scene.riding === 'sensors',
      key = state.hover ?? (close ? null : state.selected),
      at = key && scene.screen(key),
      u = at && unitOf(key),
      tag = $('label');
    tag.hidden = !u;
    if (u) {
      tag.style.transform = `translate(${at.x}px,${at.y}px)`;
      const text = u.home ? `Yard tractor ${u.id.slice(1)}` : `${u.van ? 'Van ' : ''}${u.id} · ${stateOf(u)}`;
      if (tag.textContent !== text) tag.textContent = text;
    }
    // The first pictures are slow on every computer, because they set everything up.
    if (++pictures === 3 ? pace.begin() : pictures > 20 && pace.frame(took)) resize();
    if (opening) open();
  }
  drawRide();
  if (tour) {
    const since = state.t - tour.arrive,
      el = $('since');
    if (el) el.textContent = since < 0 ? `${tour.id} is almost there` : `${minutes(since)} since it came`;
  }
  refresh();
}

function resize() {
  // draws at once, because a canvas goes blank when its size changes
  const r = $('stage').getBoundingClientRect();
  if (scene && r.width && r.height) {
    const [w, h] = [Math.round(r.width), Math.round(r.height)],
      { scale, glow, shadows, samples } = pace.now,
      quality = density(w, h, devicePixelRatio) * scale,
      effort = [glow, versus.on ? Math.max(2, shadows) : shadows, samples]; // two sites at once: shadows in turn
    scene.effort(...effort);
    scene.resize(w, h, quality);
    versus.resize(w, h, quality, ...effort);
    aside();
    draw(0);
  }
  if (state.mode === 'live') dash.key = null;
}

/* ---------- start ---------- */
// everything a link or this browser gives back is checked before it is used
const saved =
  location.hash.length > 1 ? Object.fromEntries(new URLSearchParams(location.hash.slice(1))) : store.get('cfg');
if (saved) state.cfg = cleanConfig(saved);
if (typeof saved?.case === 'string') worth.load(unpackFigures(saved.case));
if (/^#[0-9a-f]{6}$/i.test(store.get('livery'))) state.livery = store.get('livery');
state.goal = Object.hasOwn(QUESTIONS, String(store.get('goal'))) ? store.get('goal') : null;
state.story =
  location.hash.length < 2 && Object.hasOwn(BUSINESSES, String(store.get('story'))) ? store.get('story') : null;
try {
  scene = createScene($('scene'));
  scene.colors({ av: state.livery });
  if (!still) {
    scene.orbit(0.25);
    scene.look([352, 6, 226], [404, 8, 286], 0);
    opening = 3;
  }
} catch (e) {
  console.warn(e);
  $('stage').classList.add('flat');
  $('stage').append(
    h(
      'p.nogl',
      'This browser cannot draw 3D here, so the dock itself is hidden. The numbers and panels below still work.',
    ),
  );
}
rebuild(PREVIEW);
drawModes();
drawTools();
drawPlayer();
setup.mount($('setup-tabs'), $('setup-body'));
dash.mount($('cards'), $('dash-tabs'), $('panel'));
improve.mount($('improve-tabs'), $('improve-about'), $('improve-body'));
worth.mount($('case-tabs'), $('case-body'));
expect();
$('dash').append(
  button('', () => dialog('Your dashboard', 'Choose what you want to see while the site runs.', dash.chooser()), {
    ico: 'tune',
    title: 'Choose the numbers',
    cls: 'ghost choose',
  }),
);
$('views').append(
  ...Object.entries(VIEWS).map(([k, v]) =>
    h(
      'button',
      {
        type: 'button',
        onclick: () => {
          scene?.orbit(0);
          scene?.view(k);
        },
      },
      v.name,
    ),
  ),
  ...(() => {
    let roof = false,
      lines = true;
    heatOn = button('Traffic', () => flow(!scene?.flow), {
      ico: 'heat',
      title: 'Where vehicles drive, stop and wait',
      pressed: false,
      cls: 'ghost heat',
    });
    bothOn = button('Compare', () => both(!versus.on), {
      ico: 'both',
      title: 'Your site next to another one, with the same trucks',
      pressed: false,
      cls: 'ghost heat',
    });
    const r = button(
        '',
        () => {
          roof = !roof;
          scene?.roof(roof);
          r.setAttribute('aria-pressed', String(roof));
        },
        { ico: 'roof', title: 'Roof', pressed: false, cls: 'ghost' },
      ),
      l = button(
        '',
        () => {
          lines = !lines;
          scene?.routes(lines);
          l.setAttribute('aria-pressed', String(lines));
        },
        { ico: 'route', title: 'Planned routes', pressed: true, cls: 'ghost' },
      );
    const d = button(
      '',
      () => {
        const [name, level, text] = DETAIL[(detail = (detail + 1) % DETAIL.length)];
        pace.hold(level);
        resize();
        store.set('detail', name);
        toast(
          `${text}${detail || !pace.rate ? '' : ` It shows about ${Math.round(pace.rate)} pictures a second now.`}`,
        );
      },
      { ico: 'detail', title: 'Picture detail: automatic, full or light', cls: 'ghost' },
    );
    const f = button('', present, {
      ico: 'full',
      title: 'Watch the film, full screen',
      cls: 'ghost',
    });
    return [heatOn, bothOn, r, l, d, f];
  })(),
);
const canvas = $('scene');
let down = null;
canvas.addEventListener('pointerdown', e => {
  down = [e.clientX, e.clientY];
});
canvas.addEventListener('pointerup', e => {
  if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) select(scene.pick(e.clientX, e.clientY));
  down = null;
});

let peek = 0;
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || e.buttons || performance.now() - peek < 60) return;
  peek = performance.now();
  state.hover = scene.pick(e.clientX, e.clientY);
  canvas.style.cursor = state.hover ? 'pointer' : 'grab';
});
canvas.addEventListener('pointerleave', () => {
  state.hover = null;
});
addEventListener('keydown', e => {
  if (film || hello || e.target.closest('input,select,textarea,button,dialog') || state.mode !== 'live') return;
  if (tour) {
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight') showStep(tour.i + 1);
    else if (e.key === 'ArrowLeft') showStep(tour.i - 1);
    return;
  }
  if (e.key === ' ') {
    e.preventDefault();
    state.playing = !state.playing;
    drawPlayer();
  } else if (e.key === 'ArrowRight') jump(state.t + 10);
  else if (e.key === 'ArrowLeft') jump(state.t - 10);
  else if (e.key === 'Escape') select(null);
});
new ResizeObserver(resize).observe($('stage'));
resize();
refresh(true);
requestAnimationFrame(loop);
$('brand').addEventListener('click', () => greet('Go back'));
// a link goes straight to what it shows
if (location.hash.length < 2) greet(store.get('cfg') ? 'Back to my set-up' : 'Skip the introduction');
if (typeof saved?.case === 'string') mode('case'); // a link to a business case opens there
function restore(old) {
  // puts a visitor back where they were, after the page was replaced by a newer version
  hello?.end();
  state.cfg = cleanConfig(old.cfg);
  state.data = old.data ?? null;
  expect();
  setup.draw();
  if (old.mode && old.mode !== state.mode) mode(old.mode);
  else reload();
  if (old.mode === 'live') jump(old.t);
}
window.dock = {
  state,
  get sim() {
    return sim;
  },
  get film() {
    return film;
  },
  scene,
  pace,
  jump,
  mode,
  present,
  restore,
  select,
};
